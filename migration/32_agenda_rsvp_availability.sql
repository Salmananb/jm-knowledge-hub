-- Jetro Hub agenda — event RSVP and member availability.
--
-- Events remain in agenda_events. This migration adds structured event times,
-- organizer/status fields, a per-event RSVP table, and a separate personal
-- availability table. The old "unavailable event" rows are migrated into
-- member_availability and removed from the event list.
--
-- Run after migration 31.

alter table public.agenda_events
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists organizer text not null default '',
  add column if not exists status text not null default 'upcoming';

-- Best-effort backfill from the legacy free-text event_time values.
update public.agenda_events
   set start_time = substring(event_time from '^([0-2][0-9]:[0-5][0-9])')::time
 where start_time is null
   and event_time ~ '^[0-2][0-9]:[0-5][0-9]';

update public.agenda_events
   set end_time = substring(event_time from '[-–]\s*([0-2][0-9]:[0-5][0-9])')::time
 where end_time is null
   and event_time ~ '[-–]\s*[0-2][0-9]:[0-5][0-9]';

alter table public.agenda_events
  drop constraint if exists agenda_events_status_check;
alter table public.agenda_events
  add constraint agenda_events_status_check
  check (status in ('upcoming', 'ongoing', 'completed', 'cancelled'));

alter table public.agenda_events
  drop constraint if exists agenda_events_time_range_check;
alter table public.agenda_events
  add constraint agenda_events_time_range_check
  check (start_time is null or end_time is null or end_time > start_time);

create table if not exists public.event_attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.agenda_events(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  response text not null check (response in ('attending', 'not_attending')),
  responded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_attendance_unique unique (event_id, member_id)
);

create index if not exists event_attendance_event_idx
  on public.event_attendance (event_id, response);
create index if not exists event_attendance_member_idx
  on public.event_attendance (member_id);

create table if not exists public.member_availability (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  availability_date date not null,
  availability_type text not null default 'all_day',
  start_time time,
  end_time time,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_availability_type_check
    check (availability_type in ('all_day', 'time_range')),
  constraint member_availability_shape_check
    check (
      (availability_type = 'all_day' and start_time is null and end_time is null)
      or
      (availability_type = 'time_range' and start_time is not null and end_time is not null and end_time > start_time)
    ),
  constraint member_availability_note_len check (char_length(note) <= 300)
);

create index if not exists member_availability_date_idx
  on public.member_availability (availability_date, member_id);
create index if not exists member_availability_member_idx
  on public.member_availability (member_id, availability_date);

alter table public.event_attendance enable row level security;
alter table public.member_availability enable row level security;

-- No direct PostgREST access: everything goes through the security-definer
-- RPCs below. This keeps names/summaries consistent and prevents spoofed
-- member ids even if a client crafts its own request.
revoke all on public.event_attendance from public, anon, authenticated;
revoke all on public.member_availability from public, anon, authenticated;

create or replace function public.touch_event_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.responded_at = now();
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_touch_event_attendance on public.event_attendance;
create trigger trg_touch_event_attendance
  before insert or update on public.event_attendance
  for each row execute function public.touch_event_attendance();

create or replace function public.touch_member_availability()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_touch_member_availability on public.member_availability;
create trigger trg_touch_member_availability
  before insert or update on public.member_availability
  for each row execute function public.touch_member_availability();

-- Move legacy unavailable-date events into the dedicated availability table,
-- then remove those pseudo-events from the event calendar.
insert into public.member_availability (
  member_id, availability_date, availability_type, note
)
select
  ae.created_by,
  ae.event_date,
  'all_day',
  left(trim(concat_ws(' · ',
    nullif(ae.title, ''),
    nullif(ae.event_time, ''),
    nullif(ae.unavailable_reason, '')
  )), 300)
from public.agenda_events ae
where ae.availability = 'unavailable'
  and ae.created_by is not null
  and not exists (
    select 1
    from public.member_availability ma
    where ma.member_id = ae.created_by
      and ma.availability_date = ae.event_date
      and ma.note = left(trim(concat_ws(' · ',
        nullif(ae.title, ''),
        nullif(ae.event_time, ''),
        nullif(ae.unavailable_reason, '')
      )), 300)
  );

delete from public.agenda_events where availability = 'unavailable';

-- ---------------------------------------------------------------------------
-- RSVP RPCs
-- ---------------------------------------------------------------------------

create or replace function public.get_agenda_attendance()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
  v_events jsonb := '{}'::jsonb;
begin
  perform public.assert_hub_member();

  select count(*)::int into v_total
  from public.profiles
  where status = 'approved' and active;

  select coalesce(jsonb_object_agg(g.event_id::text, jsonb_build_object(
    'attending', g.attending,
    'not_attending', g.not_attending,
    'mine', g.mine
  )), '{}'::jsonb)
  into v_events
  from (
    select
      a.event_id,
      count(*) filter (where a.response = 'attending')::int as attending,
      count(*) filter (where a.response = 'not_attending')::int as not_attending,
      max(case when a.member_id = auth.uid() then a.response end) as mine
    from public.event_attendance a
    join public.profiles p
      on p.id = a.member_id
     and p.status = 'approved'
     and p.active
    group by a.event_id
  ) g;

  return jsonb_build_object('total_members', v_total, 'events', v_events);
end;
$$;

create or replace function public.set_agenda_attendance(p_event_id uuid, p_response text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.agenda_events;
  v_row public.event_attendance;
begin
  perform public.assert_hub_member();
  if p_response not in ('attending', 'not_attending') then
    raise exception 'Respons kehadiran tidak valid.' using errcode = '22023';
  end if;

  select * into v_event from public.agenda_events where id = p_event_id;
  if v_event.id is null then
    raise exception 'Kegiatan tidak ditemukan.' using errcode = '22023';
  end if;
  if v_event.status = 'cancelled' then
    raise exception 'Kegiatan ini sudah dibatalkan.' using errcode = '22023';
  end if;

  insert into public.event_attendance as ea (event_id, member_id, response)
  values (p_event_id, auth.uid(), p_response)
  on conflict (event_id, member_id) do update
    set response = excluded.response,
        responded_at = now(),
        updated_at = now()
  returning ea.* into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.get_event_attendance_details(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event public.agenda_events;
  v_rows jsonb;
begin
  perform public.assert_hub_member();
  select * into v_event from public.agenda_events where id = p_event_id;
  if v_event.id is null then
    raise exception 'Kegiatan tidak ditemukan.' using errcode = '22023';
  end if;
  if not public.is_hub_editor() and v_event.created_by is distinct from auth.uid() then
    raise exception 'Hanya penyelenggara atau editor yang dapat melihat daftar kehadiran.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', p.id,
    'name', coalesce(nullif(p.display_name, ''), nullif(p.nickname, ''), p.email),
    'response', a.response
  ) order by coalesce(nullif(p.display_name, ''), p.nickname, p.email)), '[]'::jsonb)
  into v_rows
  from public.profiles p
  left join public.event_attendance a
    on a.event_id = p_event_id and a.member_id = p.id
  where p.status = 'approved' and p.active;

  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------
-- Availability RPCs
-- ---------------------------------------------------------------------------

create or replace function public.get_member_availability()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  perform public.assert_hub_member();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ma.id,
    'member_id', ma.member_id,
    'name', coalesce(nullif(p.display_name, ''), nullif(p.nickname, ''), p.email),
    'availability_date', ma.availability_date,
    'availability_type', ma.availability_type,
    'start_time', ma.start_time,
    'end_time', ma.end_time,
    'note', ma.note,
    'mine', ma.member_id = auth.uid()
  ) order by ma.availability_date, ma.start_time nulls first, p.display_name), '[]'::jsonb)
  into v_rows
  from public.member_availability ma
  join public.profiles p on p.id = ma.member_id
  where p.status = 'approved' and p.active;

  return v_rows;
end;
$$;

create or replace function public.set_member_availability(
  p_id uuid default null,
  p_date date default null,
  p_type text default 'all_day',
  p_start time default null,
  p_end time default null,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := coalesce(nullif(btrim(p_type), ''), 'all_day');
  v_note text := btrim(coalesce(p_note, ''));
  v_row public.member_availability;
begin
  perform public.assert_hub_member();
  if p_date is null then
    raise exception 'Tanggal wajib diisi.' using errcode = '22023';
  end if;
  if v_type not in ('all_day', 'time_range') then
    raise exception 'Tipe ketersediaan tidak valid.' using errcode = '22023';
  end if;
  if v_type = 'time_range' then
    if p_start is null or p_end is null or p_end <= p_start then
      raise exception 'Jam selesai harus setelah jam mulai.' using errcode = '22023';
    end if;
  else
    p_start := null;
    p_end := null;
  end if;
  if char_length(v_note) > 300 then
    raise exception 'Catatan maksimal 300 karakter.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.member_availability as ma (
      member_id, availability_date, availability_type, start_time, end_time, note
    )
    values (auth.uid(), p_date, v_type, p_start, p_end, v_note)
    returning ma.* into v_row;
  else
    update public.member_availability as ma
       set availability_date = p_date,
           availability_type = v_type,
           start_time = p_start,
           end_time = p_end,
           note = v_note,
           updated_at = now()
     where ma.id = p_id
       and ma.member_id = auth.uid()
     returning ma.* into v_row;
    if v_row.id is null then
      raise exception 'Entri ketersediaan tidak ditemukan atau bukan milikmu.' using errcode = '42501';
    end if;
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_member_availability(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_hub_member();
  delete from public.member_availability
   where id = p_id
     and member_id = auth.uid();
  if not found then
    raise exception 'Entri ketersediaan tidak ditemukan atau bukan milikmu.' using errcode = '42501';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_agenda_attendance() from public, anon;
revoke all on function public.set_agenda_attendance(uuid, text) from public, anon;
revoke all on function public.get_event_attendance_details(uuid) from public, anon;
revoke all on function public.get_member_availability() from public, anon;
revoke all on function public.set_member_availability(uuid, date, text, time, time, text) from public, anon;
revoke all on function public.delete_member_availability(uuid) from public, anon;

grant execute on function public.get_agenda_attendance() to authenticated;
grant execute on function public.set_agenda_attendance(uuid, text) to authenticated;
grant execute on function public.get_event_attendance_details(uuid) to authenticated;
grant execute on function public.get_member_availability() to authenticated;
grant execute on function public.set_member_availability(uuid, date, text, time, time, text) to authenticated;
grant execute on function public.delete_member_availability(uuid) to authenticated;
