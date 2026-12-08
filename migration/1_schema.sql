-- JM Knowledge Hub — shared state table
-- Run this in Supabase → SQL Editor.
-- Security model:
--   * anyone may read the public learning content
--   * insert/update require an authenticated Supabase session
--   * the service_role / secret key is never used by the browser

create table if not exists public.hub_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.hub_state enable row level security;

drop policy if exists "hub_state_read" on public.hub_state;
create policy "hub_state_read"
  on public.hub_state for select
  to anon, authenticated
  using (true);

drop policy if exists "hub_state_insert" on public.hub_state;
create policy "hub_state_insert"
  on public.hub_state for insert
  to authenticated
  with check (true);

drop policy if exists "hub_state_update" on public.hub_state;
create policy "hub_state_update"
  on public.hub_state for update
  to authenticated
  using (true)
  with check (true);

grant select on public.hub_state to anon, authenticated;
grant insert, update on public.hub_state to authenticated;

-- Optional: keep updated_at fresh on every update.
create or replace function public.touch_hub_state()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_touch_hub_state on public.hub_state;
create trigger trg_touch_hub_state
  before update on public.hub_state
  for each row execute function public.touch_hub_state();
