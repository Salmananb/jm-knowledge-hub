-- Jetro Hub agenda — separate meeting point and meeting time.
--
-- An event has its own venue (location). Members may also gather first at a
-- different meeting point with its own time before going to the venue.
-- Run after migration 33.

alter table public.agenda_events
  add column if not exists meeting_point text not null default '',
  add column if not exists meeting_time time;

alter table public.agenda_events
  drop constraint if exists agenda_events_meeting_point_len;
alter table public.agenda_events
  add constraint agenda_events_meeting_point_len
  check (char_length(meeting_point) <= 160);
