-- Jetro Hub — editable Angkatan state.
--
-- The archive is data-driven: the public JS file is only the seed/fallback.
-- Once an owner/admin/maintainer edits or adds an Angkatan, the full cohort
-- document is stored in this single JSON row. Member photos stay in the
-- private Storage bucket created by migration 20, never as base64 here.
--
-- Run after migration 20.

create table if not exists public.angkatan_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.angkatan_state enable row level security;

drop policy if exists "angkatan_state_read" on public.angkatan_state;
create policy "angkatan_state_read"
  on public.angkatan_state for select
  to authenticated
  using (public.can_access_hub());

drop policy if exists "angkatan_state_insert" on public.angkatan_state;
create policy "angkatan_state_insert"
  on public.angkatan_state for insert
  to authenticated
  with check (public.is_hub_editor());

drop policy if exists "angkatan_state_update" on public.angkatan_state;
create policy "angkatan_state_update"
  on public.angkatan_state for update
  to authenticated
  using (public.is_hub_editor())
  with check (public.is_hub_editor());

grant select on public.angkatan_state to authenticated;
grant insert, update on public.angkatan_state to authenticated;

drop trigger if exists trg_touch_angkatan_state on public.angkatan_state;
create trigger trg_touch_angkatan_state
  before update on public.angkatan_state
  for each row execute function public.touch_hub_state();
