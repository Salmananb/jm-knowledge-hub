-- Jetro Hub agenda — recurring events, birthdays, and availability.
--
-- Every approved member may add an agenda entry and manage the entries they
-- created (for example their own birthday or an unavailable date). Editors
-- keep the ability to manage every entry. Existing rows remain single,
-- available events.
--
-- Run after migration 27.

alter table public.agenda_events
  add column if not exists recurrence text not null default 'none',
  add column if not exists recurrence_until date,
  add column if not exists availability text not null default 'available',
  add column if not exists unavailable_reason text not null default '';

alter table public.agenda_events
  drop constraint if exists agenda_events_recurrence_check;
alter table public.agenda_events
  add constraint agenda_events_recurrence_check
  check (recurrence in ('none', 'daily', 'weekly', 'monthly', 'yearly'));

alter table public.agenda_events
  drop constraint if exists agenda_events_availability_check;
alter table public.agenda_events
  add constraint agenda_events_availability_check
  check (availability in ('available', 'unavailable'));

alter table public.agenda_events
  drop constraint if exists agenda_events_unavailable_reason_check;
alter table public.agenda_events
  add constraint agenda_events_unavailable_reason_check
  check (char_length(unavailable_reason) <= 300);

alter table public.agenda_events
  drop constraint if exists agenda_events_recurrence_range_check;
alter table public.agenda_events
  add constraint agenda_events_recurrence_range_check
  check (recurrence_until is null or recurrence_until >= event_date);

-- Members can create entries; only editors or the creator can change them.
drop policy if exists "agenda_events_insert" on public.agenda_events;
create policy "agenda_events_insert"
  on public.agenda_events for insert
  to authenticated
  with check (public.can_access_hub());

drop policy if exists "agenda_events_update" on public.agenda_events;
create policy "agenda_events_update"
  on public.agenda_events for update
  to authenticated
  using (public.is_hub_editor() or created_by = auth.uid())
  with check (public.is_hub_editor() or created_by = auth.uid());

drop policy if exists "agenda_events_delete" on public.agenda_events;
create policy "agenda_events_delete"
  on public.agenda_events for delete
  to authenticated
  using (public.is_hub_editor() or created_by = auth.uid());
