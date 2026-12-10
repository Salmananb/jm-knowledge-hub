-- Jetro Hub agenda events.
--
-- Events are shared across all approved users instead of being kept in each
-- browser's localStorage. Agenda editors (owner/admin/maintainer) can add,
-- edit, and delete events; every approved member can read them. The table is
-- added to the supabase_realtime publication so connected clients receive
-- inserts/updates/deletes instantly.
--
-- Run after migration 21.

create table if not exists public.agenda_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  event_date date not null,
  event_time text not null default '',
  category text not null default 'Kegiatan',
  location text not null default '',
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agenda_events_date_idx
  on public.agenda_events (event_date, event_time);

alter table public.agenda_events enable row level security;

drop policy if exists "agenda_events_read" on public.agenda_events;
create policy "agenda_events_read"
  on public.agenda_events for select
  to authenticated
  using (public.can_access_hub());

drop policy if exists "agenda_events_insert" on public.agenda_events;
create policy "agenda_events_insert"
  on public.agenda_events for insert
  to authenticated
  with check (public.is_hub_editor());

drop policy if exists "agenda_events_update" on public.agenda_events;
create policy "agenda_events_update"
  on public.agenda_events for update
  to authenticated
  using (public.is_hub_editor())
  with check (public.is_hub_editor());

drop policy if exists "agenda_events_delete" on public.agenda_events;
create policy "agenda_events_delete"
  on public.agenda_events for delete
  to authenticated
  using (public.is_hub_editor());

grant select, insert, update, delete on public.agenda_events to authenticated;

create or replace function public.touch_agenda_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by = auth.uid();
    new.updated_by = auth.uid();
  else
    new.updated_by = auth.uid();
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_touch_agenda_event on public.agenda_events;
create trigger trg_touch_agenda_event
  before insert or update on public.agenda_events
  for each row execute function public.touch_agenda_event();

-- Realtime: deliver agenda changes to connected clients. The DO block keeps
-- the migration idempotent if the table was published manually.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'agenda_events'
     ) then
    execute 'alter publication supabase_realtime add table public.agenda_events';
  end if;
end;
$$;
