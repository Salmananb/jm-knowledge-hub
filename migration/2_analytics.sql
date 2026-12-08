-- JM Knowledge Hub — visitor analytics
-- Run in Supabase SQL Editor after migration/1_schema.sql.
-- Raw tables are not readable by anon; only aggregate/masked views are exposed.

create table if not exists public.hub_visits (
  id bigserial primary key,
  visitor_id text not null,
  session_id text,
  ip text,
  ua text,
  path text,
  referrer text,
  lang text,
  tz text,
  screen text,
  created_at timestamptz not null default now()
);

create table if not exists public.hub_presence (
  visitor_id text primary key,
  session_id text,
  ip text,
  ua text,
  path text,
  lang text,
  tz text,
  screen text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

alter table public.hub_visits enable row level security;
alter table public.hub_presence enable row level security;

drop policy if exists "hub_visits_insert" on public.hub_visits;
create policy "hub_visits_insert"
  on public.hub_visits for insert
  to anon, authenticated
  with check (true);

drop policy if exists "hub_presence_insert" on public.hub_presence;
create policy "hub_presence_insert"
  on public.hub_presence for insert
  to anon, authenticated
  with check (true);

drop policy if exists "hub_presence_update" on public.hub_presence;
create policy "hub_presence_update"
  on public.hub_presence for update
  to anon, authenticated
  using (true)
  with check (true);

-- Aggregate view. Runs with owner rights, so anon can read stats without
-- being able to select raw rows.
create or replace view public.hub_stats as
select
  (select count(*) from public.hub_visits) as total_visits,
  (select count(distinct visitor_id) from public.hub_visits) as unique_visitors,
  (select count(distinct ip) from public.hub_visits where ip is not null) as unique_ips,
  (select count(*) from public.hub_visits where created_at > now() - interval '24 hours') as visits_24h,
  (select count(*) from public.hub_presence where last_seen > now() - interval '2 minutes') as active_now;

-- Recent visits with masked IPs.
create or replace view public.hub_recent as
select
  id,
  created_at,
  case
    when ip is null then null
    when ip like '%.%' then regexp_replace(ip, '(\d+\.\d+)\.\d+\.\d+', '\1.x.x')
    else left(ip, 10) || '…'
  end as ip_masked,
  ua,
  path,
  lang,
  tz,
  screen,
  visitor_id
from public.hub_visits
order by created_at desc
limit 100;

grant select on public.hub_stats to anon, authenticated;
grant select on public.hub_recent to anon, authenticated;
revoke select on public.hub_visits from anon, authenticated;
revoke select on public.hub_presence from anon, authenticated;
