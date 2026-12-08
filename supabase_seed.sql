-- JM Knowledge Hub — auth profiles, remembered devices, and write lock
-- Run after supabase_schema.sql and supabase_analytics.sql.
-- Owner account: pepsimanps4@gmail.com
--
-- Quiz is intentionally NOT part of this app. Contributors will create
-- quizzes elsewhere, for other people, not for the owner.

-- 1. Profiles ---------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  role text not null default 'contributor' check (role in ('owner','contributor')),
  display_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

grant select, update on public.profiles to authenticated;

-- Auto-create a profile on signup. Owner email is fixed.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,email,role,display_name)
  values (
    new.id,
    new.email,
    case when lower(new.email) = 'pepsimanps4@gmail.com' then 'owner' else 'contributor' end,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1))
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Devices (remember this browser) ---------------------------------------
create table if not exists public.devices (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ip text,
  ua text,
  label text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

alter table public.devices enable row level security;

drop policy if exists "devices_own" on public.devices;
create policy "devices_own"
  on public.devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.devices to authenticated;

-- 3. Lock knowledge-base writes to authenticated users ---------------------
drop policy if exists "hub_state_insert" on public.hub_state;
create policy "hub_state_insert"
  on public.hub_state for insert to authenticated with check (true);

drop policy if exists "hub_state_update" on public.hub_state;
create policy "hub_state_update"
  on public.hub_state for update to authenticated using (true) with check (true);

revoke insert, update on public.hub_state from anon;

-- 4. Seed owner profile if the auth user already exists --------------------
insert into public.profiles(id,email,role,display_name)
select id,email,'owner',coalesce(raw_user_meta_data->>'full_name',split_part(email,'@',1))
from auth.users
where lower(email) = 'pepsimanps4@gmail.com'
on conflict (id) do update set role='owner', email=excluded.email;
