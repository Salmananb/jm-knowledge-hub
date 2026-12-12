-- Jetro Runner — running activities, GPS, routes, community, events, challenges.
--
-- Security model:
--   * every table has RLS enabled;
--   * an approved, active profile is required;
--   * all writes go through security-definer RPCs that use auth.uid();
--   * direct table writes are revoked; select is granted only through RLS;
--   * mock activities are rejected here (local simulation lives elsewhere).
--
-- Run after migration/34_agenda_meeting_point.sql.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.runner_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  bio text not null default '',
  city text not null default '',
  weekly_goal_km numeric(6,2) not null default 20
    check (weekly_goal_km >= 0 and weekly_goal_km <= 500),
  preferred_unit text not null default 'km'
    check (preferred_unit in ('km','mi')),
  visibility text not null default 'members'
    check (visibility in ('members','private')),
  updated_at timestamptz not null default now()
);

create table if not exists public.runner_routes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  waypoints jsonb not null default '[]'::jsonb
    check (jsonb_typeof(waypoints) = 'array'),
  path_geojson jsonb,
  distance_m double precision not null default 0
    check (distance_m >= 0 and distance_m <= 10000000),
  elevation_gain_m double precision not null default 0
    check (elevation_gain_m >= 0 and elevation_gain_m <= 1000000),
  visibility text not null default 'public'
    check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runner_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_id text not null unique check (char_length(client_id) between 8 and 120),
  source text not null default 'browser'
    check (source in ('browser','native','mock')),
  provider_version text not null default '',
  activity_type text not null default 'run'
    check (activity_type in ('run','walk','ride')),
  title text not null default '',
  caption text not null default '',
  started_at timestamptz not null,
  finished_at timestamptz,
  duration_s integer not null default 0 check (duration_s >= 0),
  elapsed_s integer not null default 0 check (elapsed_s >= 0),
  distance_m double precision not null default 0
    check (distance_m >= 0 and distance_m <= 10000000),
  avg_pace_s_per_km double precision,
  best_pace_s_per_km double precision,
  calories integer,
  elevation_gain_m double precision not null default 0
    check (elevation_gain_m >= 0 and elevation_gain_m <= 1000000),
  start_lat double precision,
  start_lng double precision,
  end_lat double precision,
  end_lng double precision,
  route_geojson jsonb,
  splits jsonb not null default '[]'::jsonb
    check (jsonb_typeof(splits) = 'array'),
  gps_point_count integer not null default 0 check (gps_point_count >= 0),
  visibility text not null default 'public'
    check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runner_activity_points (
  activity_id uuid not null references public.runner_activities(id) on delete cascade,
  seq integer not null check (seq >= 0),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  altitude_m double precision,
  accuracy_m double precision,
  speed_mps double precision,
  heading double precision,
  recorded_at timestamptz not null,
  t_ms integer not null default 0 check (t_ms >= 0),
  primary key (activity_id, seq)
);

create table if not exists public.runner_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_id uuid references public.runner_activities(id) on delete cascade,
  route_id uuid references public.runner_routes(id) on delete set null,
  kind text not null default 'text'
    check (kind in ('activity','route','text')),
  title text not null default '',
  body text not null default '',
  visibility text not null default 'public'
    check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint runner_posts_has_content check (
    activity_id is not null or route_id is not null or char_length(btrim(body)) > 0
  )
);

create table if not exists public.runner_post_likes (
  post_id uuid not null references public.runner_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.runner_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.runner_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 800),
  created_at timestamptz not null default now()
);

create table if not exists public.runner_events (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  description text not null default '',
  event_type text not null default 'group_run'
    check (event_type in ('group_run','race','meetup','training')),
  meet_lat double precision,
  meet_lng double precision,
  meet_label text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  distance_m double precision not null default 0
    check (distance_m >= 0 and distance_m <= 1000000),
  route_id uuid references public.runner_routes(id) on delete set null,
  capacity integer not null default 0 check (capacity >= 0 and capacity <= 10000),
  visibility text not null default 'public'
    check (visibility in ('public','private')),
  status text not null default 'scheduled'
    check (status in ('scheduled','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runner_event_participants (
  event_id uuid not null references public.runner_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'going'
    check (status in ('going','interested','cancelled')),
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.runner_challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  description text not null default '',
  metric text not null default 'distance'
    check (metric in ('distance','duration','activities','elevation')),
  target numeric(12,2) not null check (target > 0 and target <= 1000000),
  starts_on date not null,
  ends_on date not null,
  visibility text not null default 'public'
    check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint runner_challenges_dates check (ends_on >= starts_on)
);

create table if not exists public.runner_challenge_participants (
  challenge_id uuid not null references public.runner_challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 2. Indexes and updated_at triggers
-- ---------------------------------------------------------------------------

create index if not exists runner_activities_user_started_idx
  on public.runner_activities (user_id, started_at desc);
create index if not exists runner_activities_public_started_idx
  on public.runner_activities (started_at desc)
  where visibility = 'public';
create index if not exists runner_activities_client_idx
  on public.runner_activities (client_id);
create index if not exists runner_activity_points_activity_idx
  on public.runner_activity_points (activity_id, seq);
create index if not exists runner_routes_owner_idx
  on public.runner_routes (owner_id, created_at desc);
create index if not exists runner_posts_created_idx
  on public.runner_posts (created_at desc);
create unique index if not exists runner_posts_activity_uidx
  on public.runner_posts (activity_id)
  where activity_id is not null;
create index if not exists runner_post_comments_post_idx
  on public.runner_post_comments (post_id, created_at desc);
create index if not exists runner_events_starts_idx
  on public.runner_events (starts_at);
create index if not exists runner_events_host_idx
  on public.runner_events (host_id, starts_at desc);
create index if not exists runner_challenges_dates_idx
  on public.runner_challenges (starts_on, ends_on);

create or replace function public.runner_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_runner_profiles_touch on public.runner_profiles;
create trigger trg_runner_profiles_touch
  before update on public.runner_profiles
  for each row execute function public.runner_touch_updated_at();

drop trigger if exists trg_runner_routes_touch on public.runner_routes;
create trigger trg_runner_routes_touch
  before update on public.runner_routes
  for each row execute function public.runner_touch_updated_at();

drop trigger if exists trg_runner_activities_touch on public.runner_activities;
create trigger trg_runner_activities_touch
  before update on public.runner_activities
  for each row execute function public.runner_touch_updated_at();

drop trigger if exists trg_runner_posts_touch on public.runner_posts;
create trigger trg_runner_posts_touch
  before update on public.runner_posts
  for each row execute function public.runner_touch_updated_at();

drop trigger if exists trg_runner_events_touch on public.runner_events;
create trigger trg_runner_events_touch
  before update on public.runner_events
  for each row execute function public.runner_touch_updated_at();

drop trigger if exists trg_runner_challenges_touch on public.runner_challenges;
create trigger trg_runner_challenges_touch
  before update on public.runner_challenges
  for each row execute function public.runner_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Row Level Security
-- ---------------------------------------------------------------------------

alter table public.runner_profiles enable row level security;
alter table public.runner_routes enable row level security;
alter table public.runner_activities enable row level security;
alter table public.runner_activity_points enable row level security;
alter table public.runner_posts enable row level security;
alter table public.runner_post_likes enable row level security;
alter table public.runner_post_comments enable row level security;
alter table public.runner_events enable row level security;
alter table public.runner_event_participants enable row level security;
alter table public.runner_challenges enable row level security;
alter table public.runner_challenge_participants enable row level security;

-- Profiles -------------------------------------------------------------------
drop policy if exists "runner_profiles_select" on public.runner_profiles;
create policy "runner_profiles_select"
  on public.runner_profiles for select
  to authenticated
  using (public.can_access_hub());

drop policy if exists "runner_profiles_insert_own" on public.runner_profiles;
create policy "runner_profiles_insert_own"
  on public.runner_profiles for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_profiles_update_own" on public.runner_profiles;
create policy "runner_profiles_update_own"
  on public.runner_profiles for update
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub())
  with check (user_id = auth.uid() and public.can_access_hub());

-- Routes ---------------------------------------------------------------------
drop policy if exists "runner_routes_select" on public.runner_routes;
create policy "runner_routes_select"
  on public.runner_routes for select
  to authenticated
  using (public.can_access_hub() and (owner_id = auth.uid() or visibility = 'public'));

drop policy if exists "runner_routes_insert_own" on public.runner_routes;
create policy "runner_routes_insert_own"
  on public.runner_routes for insert
  to authenticated
  with check (owner_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_routes_update_own" on public.runner_routes;
create policy "runner_routes_update_own"
  on public.runner_routes for update
  to authenticated
  using (owner_id = auth.uid() and public.can_access_hub())
  with check (owner_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_routes_delete_own" on public.runner_routes;
create policy "runner_routes_delete_own"
  on public.runner_routes for delete
  to authenticated
  using (owner_id = auth.uid() and public.can_access_hub());

-- Activities -----------------------------------------------------------------
drop policy if exists "runner_activities_select" on public.runner_activities;
create policy "runner_activities_select"
  on public.runner_activities for select
  to authenticated
  using (public.can_access_hub() and (user_id = auth.uid() or visibility = 'public'));

drop policy if exists "runner_activities_insert_own" on public.runner_activities;
create policy "runner_activities_insert_own"
  on public.runner_activities for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_activities_update_own" on public.runner_activities;
create policy "runner_activities_update_own"
  on public.runner_activities for update
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub())
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_activities_delete_own" on public.runner_activities;
create policy "runner_activities_delete_own"
  on public.runner_activities for delete
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub());

-- GPS points are owner-only. Other members use route_geojson.
drop policy if exists "runner_activity_points_select_own" on public.runner_activity_points;
create policy "runner_activity_points_select_own"
  on public.runner_activity_points for select
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_activities a
      where a.id = activity_id and a.user_id = auth.uid()
    )
  );

drop policy if exists "runner_activity_points_insert_own" on public.runner_activity_points;
create policy "runner_activity_points_insert_own"
  on public.runner_activity_points for insert
  to authenticated
  with check (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_activities a
      where a.id = activity_id and a.user_id = auth.uid()
    )
  );

drop policy if exists "runner_activity_points_delete_own" on public.runner_activity_points;
create policy "runner_activity_points_delete_own"
  on public.runner_activity_points for delete
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_activities a
      where a.id = activity_id and a.user_id = auth.uid()
    )
  );

-- Posts ----------------------------------------------------------------------
drop policy if exists "runner_posts_select" on public.runner_posts;
create policy "runner_posts_select"
  on public.runner_posts for select
  to authenticated
  using (public.can_access_hub() and (user_id = auth.uid() or visibility = 'public'));

drop policy if exists "runner_posts_insert_own" on public.runner_posts;
create policy "runner_posts_insert_own"
  on public.runner_posts for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_posts_update_own" on public.runner_posts;
create policy "runner_posts_update_own"
  on public.runner_posts for update
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub())
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_posts_delete_own" on public.runner_posts;
create policy "runner_posts_delete_own"
  on public.runner_posts for delete
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub());

-- Likes and comments ---------------------------------------------------------
drop policy if exists "runner_post_likes_select" on public.runner_post_likes;
create policy "runner_post_likes_select"
  on public.runner_post_likes for select
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_posts p
      where p.id = post_id and (p.user_id = auth.uid() or p.visibility = 'public')
    )
  );

drop policy if exists "runner_post_likes_insert_own" on public.runner_post_likes;
create policy "runner_post_likes_insert_own"
  on public.runner_post_likes for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_post_likes_delete_own" on public.runner_post_likes;
create policy "runner_post_likes_delete_own"
  on public.runner_post_likes for delete
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_post_comments_select" on public.runner_post_comments;
create policy "runner_post_comments_select"
  on public.runner_post_comments for select
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_posts p
      where p.id = post_id and (p.user_id = auth.uid() or p.visibility = 'public')
    )
  );

drop policy if exists "runner_post_comments_insert_own" on public.runner_post_comments;
create policy "runner_post_comments_insert_own"
  on public.runner_post_comments for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_post_comments_delete_own" on public.runner_post_comments;
create policy "runner_post_comments_delete_own"
  on public.runner_post_comments for delete
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub());

-- Events ---------------------------------------------------------------------
drop policy if exists "runner_events_select" on public.runner_events;
create policy "runner_events_select"
  on public.runner_events for select
  to authenticated
  using (public.can_access_hub() and (host_id = auth.uid() or visibility = 'public'));

drop policy if exists "runner_events_insert_own" on public.runner_events;
create policy "runner_events_insert_own"
  on public.runner_events for insert
  to authenticated
  with check (host_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_events_update_own" on public.runner_events;
create policy "runner_events_update_own"
  on public.runner_events for update
  to authenticated
  using (host_id = auth.uid() and public.can_access_hub())
  with check (host_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_events_delete_own" on public.runner_events;
create policy "runner_events_delete_own"
  on public.runner_events for delete
  to authenticated
  using (host_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_event_participants_select" on public.runner_event_participants;
create policy "runner_event_participants_select"
  on public.runner_event_participants for select
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_events e
      where e.id = event_id and (e.host_id = auth.uid() or e.visibility = 'public')
    )
  );

drop policy if exists "runner_event_participants_write_own" on public.runner_event_participants;
create policy "runner_event_participants_write_own"
  on public.runner_event_participants for all
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub())
  with check (user_id = auth.uid() and public.can_access_hub());

-- Challenges -----------------------------------------------------------------
drop policy if exists "runner_challenges_select" on public.runner_challenges;
create policy "runner_challenges_select"
  on public.runner_challenges for select
  to authenticated
  using (public.can_access_hub() and (owner_id = auth.uid() or visibility = 'public'));

drop policy if exists "runner_challenges_insert_own" on public.runner_challenges;
create policy "runner_challenges_insert_own"
  on public.runner_challenges for insert
  to authenticated
  with check (owner_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_challenges_update_own" on public.runner_challenges;
create policy "runner_challenges_update_own"
  on public.runner_challenges for update
  to authenticated
  using (owner_id = auth.uid() and public.can_access_hub())
  with check (owner_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_challenges_delete_own" on public.runner_challenges;
create policy "runner_challenges_delete_own"
  on public.runner_challenges for delete
  to authenticated
  using (owner_id = auth.uid() and public.can_access_hub());

drop policy if exists "runner_challenge_participants_select" on public.runner_challenge_participants;
create policy "runner_challenge_participants_select"
  on public.runner_challenge_participants for select
  to authenticated
  using (
    public.can_access_hub()
    and exists (
      select 1 from public.runner_challenges c
      where c.id = challenge_id and (c.owner_id = auth.uid() or c.visibility = 'public')
    )
  );

drop policy if exists "runner_challenge_participants_write_own" on public.runner_challenge_participants;
create policy "runner_challenge_participants_write_own"
  on public.runner_challenge_participants for all
  to authenticated
  using (user_id = auth.uid() and public.can_access_hub())
  with check (user_id = auth.uid() and public.can_access_hub());

-- ---------------------------------------------------------------------------
-- 4. Grants: RLS-protected reads only; all writes are RPC-only.
-- ---------------------------------------------------------------------------

revoke all on public.runner_profiles from public, anon, authenticated;
revoke all on public.runner_routes from public, anon, authenticated;
revoke all on public.runner_activities from public, anon, authenticated;
revoke all on public.runner_activity_points from public, anon, authenticated;
revoke all on public.runner_posts from public, anon, authenticated;
revoke all on public.runner_post_likes from public, anon, authenticated;
revoke all on public.runner_post_comments from public, anon, authenticated;
revoke all on public.runner_events from public, anon, authenticated;
revoke all on public.runner_event_participants from public, anon, authenticated;
revoke all on public.runner_challenges from public, anon, authenticated;
revoke all on public.runner_challenge_participants from public, anon, authenticated;

grant select on public.runner_profiles to authenticated;
grant select on public.runner_routes to authenticated;
grant select on public.runner_activities to authenticated;
grant select on public.runner_activity_points to authenticated;
grant select on public.runner_posts to authenticated;
grant select on public.runner_post_likes to authenticated;
grant select on public.runner_post_comments to authenticated;
grant select on public.runner_events to authenticated;
grant select on public.runner_event_participants to authenticated;
grant select on public.runner_challenges to authenticated;
grant select on public.runner_challenge_participants to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Internal JSON helpers (not exposed through PostgREST)
-- ---------------------------------------------------------------------------

create or replace function public.runner_activity_summary(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id,
    'client_id', a.client_id,
    'user_id', a.user_id,
    'name', coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.nickname), ''),
      split_part(p.email, '@', 1),
      'Anggota'
    ),
    'source', a.source,
    'activity_type', a.activity_type,
    'title', a.title,
    'started_at', a.started_at,
    'finished_at', a.finished_at,
    'distance_m', a.distance_m,
    'duration_s', a.duration_s,
    'elapsed_s', a.elapsed_s,
    'avg_pace_s_per_km', a.avg_pace_s_per_km,
    'best_pace_s_per_km', a.best_pace_s_per_km,
    'elevation_gain_m', a.elevation_gain_m,
    'calories', a.calories,
    'visibility', a.visibility,
    'route_geojson', a.route_geojson,
    'splits', coalesce(a.splits, '[]'::jsonb),
    'gps_point_count', a.gps_point_count,
    'post_id', (
      select lp.id from public.runner_posts lp
      where lp.activity_id = a.id
      limit 1
    )
  )
  from public.runner_activities a
  join public.profiles p on p.id = a.user_id
  where a.id = p_id;
$$;

create or replace function public.runner_route_summary(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id,
    'owner_id', r.owner_id,
    'owner_name', coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.nickname), ''),
      split_part(p.email, '@', 1),
      'Anggota'
    ),
    'name', r.name,
    'description', r.description,
    'distance_m', r.distance_m,
    'elevation_gain_m', r.elevation_gain_m,
    'waypoints_count', jsonb_array_length(coalesce(r.waypoints, '[]'::jsonb)),
    'visibility', r.visibility,
    'created_at', r.created_at,
    'path_geojson', r.path_geojson
  )
  from public.runner_routes r
  join public.profiles p on p.id = r.owner_id
  where r.id = p_id;
$$;

create or replace function public.runner_post_summary(p_id uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', lp.id,
    'user_id', lp.user_id,
    'name', coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.nickname), ''),
      split_part(p.email, '@', 1),
      'Anggota'
    ),
    'kind', lp.kind,
    'title', lp.title,
    'body', lp.body,
    'created_at', lp.created_at,
    'activity', case
      when lp.activity_id is not null then public.runner_activity_summary(lp.activity_id)
      else null
    end,
    'route', case
      when lp.route_id is not null then public.runner_route_summary(lp.route_id)
      else null
    end,
    'likes', (select count(*) from public.runner_post_likes l where l.post_id = lp.id),
    'liked', exists (
      select 1 from public.runner_post_likes l
      where l.post_id = lp.id and l.user_id = p_viewer
    ),
    'comments', (select count(*) from public.runner_post_comments c where c.post_id = lp.id),
    'comments_preview', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'user_id', c.user_id,
        'name', coalesce(
          nullif(btrim(cp.display_name), ''),
          nullif(btrim(cp.nickname), ''),
          split_part(cp.email, '@', 1),
          'Anggota'
        ),
        'body', c.body,
        'created_at', c.created_at
      ) order by c.created_at desc)
      from (
        select * from public.runner_post_comments c0
        where c0.post_id = lp.id
        order by c0.created_at desc
        limit 3
      ) c
      join public.profiles cp on cp.id = c.user_id
    ), '[]'::jsonb),
    'can_delete', lp.user_id = p_viewer
  )
  from public.runner_posts lp
  join public.profiles p on p.id = lp.user_id
  where lp.id = p_id;
$$;

create or replace function public.runner_event_summary(p_id uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', e.id,
    'host_id', e.host_id,
    'host_name', coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.nickname), ''),
      split_part(p.email, '@', 1),
      'Anggota'
    ),
    'title', e.title,
    'description', e.description,
    'event_type', e.event_type,
    'meet_lat', e.meet_lat,
    'meet_lng', e.meet_lng,
    'meet_label', e.meet_label,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'distance_m', e.distance_m,
    'route_id', e.route_id,
    'capacity', e.capacity,
    'visibility', e.visibility,
    'status', e.status,
    'participants', (
      select count(*) from public.runner_event_participants ep
      where ep.event_id = e.id and ep.status <> 'cancelled'
    ),
    'going', (
      select count(*) from public.runner_event_participants ep
      where ep.event_id = e.id and ep.status = 'going'
    ),
    'joined', exists (
      select 1 from public.runner_event_participants ep
      where ep.event_id = e.id and ep.user_id = p_viewer and ep.status <> 'cancelled'
    ),
    'my_status', coalesce((
      select ep.status from public.runner_event_participants ep
      where ep.event_id = e.id and ep.user_id = p_viewer
    ), 'none'),
    'is_host', e.host_id = p_viewer
  )
  from public.runner_events e
  join public.profiles p on p.id = e.host_id
  where e.id = p_id;
$$;

create or replace function public.runner_challenge_progress(
  p_user uuid,
  p_metric text,
  p_start date,
  p_end date
)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case p_metric
    when 'distance' then coalesce(sum(distance_m), 0) / 1000.0
    when 'duration' then coalesce(sum(duration_s), 0) / 3600.0
    when 'activities' then count(*)::numeric
    when 'elevation' then coalesce(sum(elevation_gain_m), 0)
    else 0
  end
  from public.runner_activities
  where user_id = p_user
    and (started_at at time zone 'Asia/Jakarta')::date between p_start and p_end;
$$;

create or replace function public.runner_challenge_summary(p_id uuid, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'owner_id', c.owner_id,
    'owner_name', coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.nickname), ''),
      split_part(p.email, '@', 1),
      'Anggota'
    ),
    'title', c.title,
    'description', c.description,
    'metric', c.metric,
    'target', c.target,
    'starts_on', c.starts_on,
    'ends_on', c.ends_on,
    'visibility', c.visibility,
    'participants', (
      select count(*) from public.runner_challenge_participants cp
      where cp.challenge_id = c.id
    ),
    'joined', exists (
      select 1 from public.runner_challenge_participants cp
      where cp.challenge_id = c.id and cp.user_id = p_viewer
    ),
    'my_progress', public.runner_challenge_progress(p_viewer, c.metric, c.starts_on, c.ends_on),
    'days_left', greatest(0, c.ends_on - (now() at time zone 'Asia/Jakarta')::date),
    'is_owner', c.owner_id = p_viewer
  )
  from public.runner_challenges c
  join public.profiles p on p.id = c.owner_id
  where c.id = p_id;
$$;

revoke all on function public.runner_activity_summary(uuid) from public, anon, authenticated;
revoke all on function public.runner_route_summary(uuid) from public, anon, authenticated;
revoke all on function public.runner_post_summary(uuid, uuid) from public, anon, authenticated;
revoke all on function public.runner_event_summary(uuid, uuid) from public, anon, authenticated;
revoke all on function public.runner_challenge_progress(uuid, text, date, date) from public, anon, authenticated;
revoke all on function public.runner_challenge_summary(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC: profile
-- ---------------------------------------------------------------------------

create or replace function public.runner_profile(
  p_action text default 'get',
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_target uuid;
  v_is_me boolean;
  v_visibility text;
  v_profile jsonb;
  v_stats jsonb;
  v_weekly jsonb;
  v_recent jsonb;
  v_streak integer := 0;
  v_goal numeric;
  v_unit text;
  v_vis text;
begin
  perform public.assert_hub_member();
  if v_user is null then
    raise exception 'Login diperlukan.' using errcode = '42501';
  end if;

  if lower(coalesce(p_action, 'get')) = 'save' then
    v_goal := case
      when coalesce(p_payload->>'weekly_goal_km', '') ~ '^[0-9]+(\.[0-9]+)?$'
        then least(500, greatest(0, (p_payload->>'weekly_goal_km')::numeric))
      else 20
    end;
    v_unit := case when p_payload->>'preferred_unit' = 'mi' then 'mi' else 'km' end;
    v_vis := case when p_payload->>'visibility' = 'private' then 'private' else 'members' end;

    insert into public.runner_profiles as rp (user_id, bio, city, weekly_goal_km, preferred_unit, visibility)
    values (
      v_user,
      left(btrim(coalesce(p_payload->>'bio', '')), 300),
      left(btrim(coalesce(p_payload->>'city', '')), 80),
      v_goal,
      v_unit,
      v_vis
    )
    on conflict (user_id) do update set
      bio = excluded.bio,
      city = excluded.city,
      weekly_goal_km = excluded.weekly_goal_km,
      preferred_unit = excluded.preferred_unit,
      visibility = excluded.visibility,
      updated_at = now();

    return public.runner_profile('get', jsonb_build_object('user_id', v_user));
  end if;

  if lower(coalesce(p_action, 'get')) <> 'get' then
    raise exception 'Aksi profil tidak dikenal.';
  end if;

  v_target := case
    when coalesce(p_payload->>'user_id', '') ~ '^[0-9a-fA-F-]{36}$'
      then (p_payload->>'user_id')::uuid
    else v_user
  end;
  v_is_me := (v_target = v_user);

  select coalesce(rp.visibility, 'members')
    into v_visibility
    from public.profiles p
    left join public.runner_profiles rp on rp.user_id = p.id
   where p.id = v_target and p.status = 'approved' and p.active;

  if v_visibility is null then
    raise exception 'Profil tidak ditemukan.';
  end if;

  select jsonb_build_object(
    'user_id', p.id,
    'display_name', coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.nickname), ''), split_part(p.email, '@', 1), 'Anggota'),
    'nickname', coalesce(p.nickname, ''),
    'role', p.role,
    'bidang', coalesce(p.bidang, ''),
    'bio', coalesce(rp.bio, ''),
    'city', coalesce(rp.city, ''),
    'weekly_goal_km', coalesce(rp.weekly_goal_km, 20),
    'preferred_unit', coalesce(rp.preferred_unit, 'km'),
    'visibility', coalesce(rp.visibility, 'members'),
    'is_me', v_is_me
  )
  into v_profile
  from public.profiles p
  left join public.runner_profiles rp on rp.user_id = p.id
  where p.id = v_target;

  if not v_is_me and v_visibility = 'private' then
    return jsonb_build_object(
      'profile', v_profile,
      'stats', jsonb_build_object(
        'week_distance_m', 0, 'week_duration_s', 0, 'week_activities', 0,
        'month_distance_m', 0, 'total_activities', 0, 'total_distance_m', 0,
        'streak_days', 0, 'best_pace_s_per_km', null
      ),
      'weekly', '[]'::jsonb,
      'recent', '[]'::jsonb
    );
  end if;

  select jsonb_build_object(
    'week_distance_m', coalesce(sum(distance_m) filter (
      where started_at >= date_trunc('week', now())
    ), 0),
    'week_duration_s', coalesce(sum(duration_s) filter (
      where started_at >= date_trunc('week', now())
    ), 0),
    'week_activities', count(*) filter (
      where started_at >= date_trunc('week', now())
    ),
    'month_distance_m', coalesce(sum(distance_m) filter (
      where started_at >= date_trunc('month', now())
    ), 0),
    'total_activities', count(*),
    'total_distance_m', coalesce(sum(distance_m), 0),
    'streak_days', 0,
    'best_pace_s_per_km', min(avg_pace_s_per_km) filter (
      where avg_pace_s_per_km is not null and distance_m >= 1000
    )
  )
  into v_stats
  from public.runner_activities
  where user_id = v_target
    and (v_is_me or visibility = 'public');

  with days as (
    select distinct (started_at at time zone 'Asia/Jakarta')::date as d
    from public.runner_activities
    where user_id = v_target
      and (v_is_me or visibility = 'public')
      and started_at >= now() - interval '400 days'
  ),
  ranked as (
    select d, d - (row_number() over (order by d))::integer as grp
    from days
  ),
  anchor as (
    select grp from ranked
    where d in (
      (now() at time zone 'Asia/Jakarta')::date,
      (now() at time zone 'Asia/Jakarta')::date - 1
    )
    order by d desc
    limit 1
  )
  select coalesce((
    select count(*) from ranked r join anchor a on a.grp = r.grp
  ), 0)
  into v_streak;

  v_stats := v_stats || jsonb_build_object('streak_days', v_streak);

  select jsonb_agg(jsonb_build_object(
    'date', to_char(d::date, 'YYYY-MM-DD'),
    'distance_m', round(coalesce(x.distance_m, 0)::numeric, 1),
    'duration_s', coalesce(x.duration_s, 0)
  ) order by d)
  into v_weekly
  from generate_series(
    (now() at time zone 'Asia/Jakarta')::date - 6,
    (now() at time zone 'Asia/Jakarta')::date,
    interval '1 day'
  ) d
  left join (
    select
      (started_at at time zone 'Asia/Jakarta')::date as day,
      sum(distance_m) as distance_m,
      sum(duration_s) as duration_s
    from public.runner_activities
    where user_id = v_target
      and (v_is_me or visibility = 'public')
      and started_at >= now() - interval '8 days'
    group by 1
  ) x on x.day = d::date;

  select coalesce(jsonb_agg(public.runner_activity_summary(a.id) order by a.started_at desc), '[]'::jsonb)
  into v_recent
  from (
    select id, started_at
    from public.runner_activities
    where user_id = v_target
      and (v_is_me or visibility = 'public')
    order by started_at desc
    limit 6
  ) a;

  return jsonb_build_object(
    'profile', v_profile,
    'stats', v_stats,
    'weekly', coalesce(v_weekly, '[]'::jsonb),
    'recent', v_recent
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. RPC: save a finalized activity (idempotent)
-- ---------------------------------------------------------------------------

create or replace function public.runner_activity_save(
  p_activity jsonb,
  p_points jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_client text;
  v_source text;
  v_type text;
  v_visibility text;
  v_existing uuid;
  v_owner uuid;
  v_id uuid;
  v_points jsonb := coalesce(p_points, '[]'::jsonb);
  v_saved integer := 0;
  v_distance double precision;
  v_duration integer;
  v_elapsed integer;
  v_elevation double precision;
  v_avg_pace double precision;
  v_best_pace double precision;
  v_calories integer;
  v_started timestamptz;
  v_finished timestamptz;
  v_start_lat double precision;
  v_start_lng double precision;
  v_end_lat double precision;
  v_end_lng double precision;
  v_route jsonb;
  v_splits jsonb;
  v_created boolean := false;
begin
  perform public.assert_hub_member();
  if v_user is null then
    raise exception 'Login diperlukan.' using errcode = '42501';
  end if;

  v_client := left(btrim(coalesce(p_activity->>'client_id', '')), 120);
  if char_length(v_client) < 8 then
    raise exception 'client_id tidak valid.';
  end if;

  v_source := lower(coalesce(p_activity->>'source', 'browser'));
  if v_source not in ('browser','native','mock') then
    raise exception 'Sumber aktivitas tidak valid.';
  end if;
  if v_source = 'mock' then
    raise exception 'Mock tracking hanya tersedia di lingkungan lokal.';
  end if;

  v_type := case when p_activity->>'activity_type' in ('run','walk','ride')
    then p_activity->>'activity_type' else 'run' end;
  v_visibility := case when p_activity->>'visibility' = 'private' then 'private' else 'public' end;

  if jsonb_typeof(v_points) <> 'array' then
    raise exception 'Data GPS harus berupa array.';
  end if;
  if jsonb_array_length(v_points) > 30000 then
    raise exception 'Payload GPS terlalu besar.';
  end if;

  v_distance := case
    when coalesce(p_activity->>'distance_m', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then least(10000000, greatest(0, (p_activity->>'distance_m')::double precision))
    else 0 end;
  v_duration := case
    when coalesce(p_activity->>'duration_s', '') ~ '^[0-9]+$'
      then least(604800, (p_activity->>'duration_s')::integer) else 0 end;
  v_elapsed := case
    when coalesce(p_activity->>'elapsed_s', '') ~ '^[0-9]+$'
      then least(1209600, (p_activity->>'elapsed_s')::integer) else v_duration end;
  v_elevation := case
    when coalesce(p_activity->>'elevation_gain_m', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then least(1000000, greatest(0, (p_activity->>'elevation_gain_m')::double precision))
    else 0 end;
  v_avg_pace := case
    when coalesce(p_activity->>'avg_pace_s_per_km', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then least(86400, greatest(0, (p_activity->>'avg_pace_s_per_km')::double precision))
    else null end;
  v_best_pace := case
    when coalesce(p_activity->>'best_pace_s_per_km', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then least(86400, greatest(0, (p_activity->>'best_pace_s_per_km')::double precision))
    else null end;
  v_calories := case
    when coalesce(p_activity->>'calories', '') ~ '^[0-9]+$'
      then least(20000, (p_activity->>'calories')::integer) else null end;
  v_started := case
    when coalesce(p_activity->>'started_at', '') ~ '^\d{4}-\d{2}-\d{2}'
      then (p_activity->>'started_at')::timestamptz else now() end;
  v_finished := case
    when coalesce(p_activity->>'finished_at', '') ~ '^\d{4}-\d{2}-\d{2}'
      then (p_activity->>'finished_at')::timestamptz else null end;
  v_start_lat := case
    when coalesce(p_activity->>'start_lat', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (p_activity->>'start_lat')::double precision between -90 and 90
      then (p_activity->>'start_lat')::double precision else null end;
  v_start_lng := case
    when coalesce(p_activity->>'start_lng', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (p_activity->>'start_lng')::double precision between -180 and 180
      then (p_activity->>'start_lng')::double precision else null end;
  v_end_lat := case
    when coalesce(p_activity->>'end_lat', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (p_activity->>'end_lat')::double precision between -90 and 90
      then (p_activity->>'end_lat')::double precision else null end;
  v_end_lng := case
    when coalesce(p_activity->>'end_lng', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (p_activity->>'end_lng')::double precision between -180 and 180
      then (p_activity->>'end_lng')::double precision else null end;
  v_route := case
    when jsonb_typeof(p_activity->'route_geojson') = 'object' then p_activity->'route_geojson'
    else null end;
  v_splits := case
    when jsonb_typeof(p_activity->'splits') = 'array' then p_activity->'splits'
    else '[]'::jsonb end;
  if jsonb_array_length(v_splits) > 200 then
    v_splits := '[]'::jsonb;
  end if;

  select id, user_id into v_existing, v_owner
  from public.runner_activities
  where client_id = v_client;

  if v_existing is not null then
    if v_owner <> v_user then
      raise exception 'client_id sudah dipakai pengguna lain.';
    end if;
    update public.runner_activities set
      source = v_source,
      provider_version = left(coalesce(p_activity->>'provider_version', ''), 40),
      activity_type = v_type,
      title = left(coalesce(nullif(btrim(p_activity->>'title'), ''), 'Aktivitas lari'), 120),
      caption = left(coalesce(p_activity->>'caption', ''), 500),
      started_at = v_started,
      finished_at = v_finished,
      duration_s = v_duration,
      elapsed_s = greatest(v_duration, v_elapsed),
      distance_m = v_distance,
      avg_pace_s_per_km = v_avg_pace,
      best_pace_s_per_km = v_best_pace,
      calories = v_calories,
      elevation_gain_m = v_elevation,
      start_lat = v_start_lat,
      start_lng = v_start_lng,
      end_lat = v_end_lat,
      end_lng = v_end_lng,
      route_geojson = v_route,
      splits = v_splits,
      visibility = v_visibility,
      updated_at = now()
    where id = v_existing and user_id = v_user;
    v_id := v_existing;
  else
    insert into public.runner_activities (
      user_id, client_id, source, provider_version, activity_type, title, caption,
      started_at, finished_at, duration_s, elapsed_s, distance_m,
      avg_pace_s_per_km, best_pace_s_per_km, calories, elevation_gain_m,
      start_lat, start_lng, end_lat, end_lng, route_geojson, splits,
      gps_point_count, visibility
    ) values (
      v_user, v_client, v_source, left(coalesce(p_activity->>'provider_version', ''), 40),
      v_type, left(coalesce(nullif(btrim(p_activity->>'title'), ''), 'Aktivitas lari'), 120),
      left(coalesce(p_activity->>'caption', ''), 500),
      v_started, v_finished, v_duration, greatest(v_duration, v_elapsed), v_distance,
      v_avg_pace, v_best_pace, v_calories, v_elevation,
      v_start_lat, v_start_lng, v_end_lat, v_end_lng, v_route, v_splits,
      jsonb_array_length(v_points), v_visibility
    )
    returning id into v_id;
    v_created := true;
  end if;

  delete from public.runner_activity_points where activity_id = v_id;

  insert into public.runner_activity_points (
    activity_id, seq, lat, lng, altitude_m, accuracy_m, speed_mps, heading, recorded_at, t_ms
  )
  select
    v_id,
    case when jsonb_typeof(e.value->'seq') = 'number'
      then greatest(0, (e.value->>'seq')::integer)
      else (e.ordinality - 1)::integer end,
    (e.value->>'lat')::double precision,
    (e.value->>'lng')::double precision,
    case when jsonb_typeof(e.value->'altitude_m') = 'number'
      then (e.value->>'altitude_m')::double precision else null end,
    case when jsonb_typeof(e.value->'accuracy_m') = 'number'
      then (e.value->>'accuracy_m')::double precision else null end,
    case when jsonb_typeof(e.value->'speed_mps') = 'number'
      then (e.value->>'speed_mps')::double precision else null end,
    case when jsonb_typeof(e.value->'heading') = 'number'
      then (e.value->>'heading')::double precision else null end,
    case when coalesce(e.value->>'recorded_at', '') ~ '^\d{4}-\d{2}-\d{2}'
      then (e.value->>'recorded_at')::timestamptz else now() end,
    case when jsonb_typeof(e.value->'t_ms') = 'number'
      then greatest(0, (e.value->>'t_ms')::integer) else 0 end
  from jsonb_array_elements(v_points) with ordinality as e(value, ordinality)
  where jsonb_typeof(e.value->'lat') = 'number'
    and jsonb_typeof(e.value->'lng') = 'number'
    and (e.value->>'lat')::double precision between -90 and 90
    and (e.value->>'lng')::double precision between -180 and 180;

  get diagnostics v_saved = row_count;
  update public.runner_activities
     set gps_point_count = v_saved
   where id = v_id;

  return jsonb_build_object(
    'activity_id', v_id,
    'client_id', v_client,
    'points_saved', v_saved,
    'created', v_created
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. RPC: activity list / detail / delete
-- ---------------------------------------------------------------------------

create or replace function public.runner_activity_list(
  p_limit integer default 30,
  p_before timestamptz default null,
  p_type text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 30)));
  v_rows jsonb;
  v_oldest timestamptz;
  v_count integer;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  with base as (
    select id, started_at
    from public.runner_activities
    where user_id = v_user
      and (p_before is null or started_at < p_before)
      and (p_type is null or activity_type = p_type)
    order by started_at desc
    limit v_limit
  )
  select
    coalesce(jsonb_agg(public.runner_activity_summary(b.id) order by b.started_at desc), '[]'::jsonb),
    min(b.started_at),
    count(*)::integer
  into v_rows, v_oldest, v_count
  from base b;

  return jsonb_build_object(
    'rows', v_rows,
    'next_before', case when v_count >= v_limit then v_oldest else null end
  );
end;
$$;

create or replace function public.runner_activity_detail(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_activity public.runner_activities%rowtype;
  v_points jsonb := '[]'::jsonb;
  v_summary jsonb;
  v_post uuid;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  select * into v_activity from public.runner_activities where id = p_id;
  if not found then
    raise exception 'Aktivitas tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_activity.user_id <> v_user and v_activity.visibility <> 'public' then
    raise exception 'Aktivitas ini privat.' using errcode = '42501';
  end if;

  v_summary := public.runner_activity_summary(p_id) || jsonb_build_object(
    'caption', v_activity.caption,
    'start_lat', v_activity.start_lat,
    'start_lng', v_activity.start_lng,
    'end_lat', v_activity.end_lat,
    'end_lng', v_activity.end_lng
  );

  if v_activity.user_id = v_user then
    select coalesce(jsonb_agg(jsonb_build_object(
      'seq', pt.seq,
      'lat', pt.lat,
      'lng', pt.lng,
      'altitude_m', pt.altitude_m,
      'accuracy_m', pt.accuracy_m,
      'speed_mps', pt.speed_mps,
      'heading', pt.heading,
      'recorded_at', pt.recorded_at,
      't_ms', pt.t_ms
    ) order by pt.seq), '[]'::jsonb)
    into v_points
    from public.runner_activity_points pt
    where pt.activity_id = p_id;
  end if;

  select id into v_post from public.runner_posts where activity_id = p_id limit 1;

  return jsonb_build_object(
    'activity', v_summary,
    'points', v_points,
    'post_id', v_post,
    'is_owner', v_activity.user_id = v_user
  );
end;
$$;

create or replace function public.runner_activity_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;
  delete from public.runner_activities where id = p_id and user_id = v_user;
  if not found then
    raise exception 'Aktivitas tidak ditemukan atau bukan milikmu.' using errcode = '42501';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. RPC: community feed
-- ---------------------------------------------------------------------------

create or replace function public.runner_feed(
  p_limit integer default 20,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := greatest(1, least(50, coalesce(p_limit, 20)));
  v_rows jsonb;
  v_oldest timestamptz;
  v_count integer;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  with base as (
    select p.id, p.created_at
    from public.runner_posts p
    where (p.visibility = 'public' or p.user_id = v_user)
      and (p_before is null or p.created_at < p_before)
    order by p.created_at desc
    limit v_limit
  )
  select
    coalesce(jsonb_agg(public.runner_post_summary(b.id, v_user) order by b.created_at desc), '[]'::jsonb),
    min(b.created_at),
    count(*)::integer
  into v_rows, v_oldest, v_count
  from base b;

  return jsonb_build_object(
    'rows', v_rows,
    'next_before', case when v_count >= v_limit then v_oldest else null end
  );
end;
$$;

create or replace function public.runner_feed_action(
  p_action text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_action text := lower(coalesce(p_action, ''));
  v_post uuid;
  v_activity uuid;
  v_route uuid;
  v_activity_row public.runner_activities%rowtype;
  v_route_row public.runner_routes%rowtype;
  v_post_row public.runner_posts%rowtype;
  v_body text;
  v_title text;
  v_kind text;
  v_visibility text;
  v_comment_id uuid;
  v_comment_at timestamptz;
  v_liked boolean;
  v_likes integer;
  v_comments integer;
  v_name text;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  if v_action = 'post' then
    v_activity := case
      when coalesce(p_payload->>'activity_id', '') ~ '^[0-9a-fA-F-]{36}$'
        then (p_payload->>'activity_id')::uuid else null end;
    v_route := case
      when coalesce(p_payload->>'route_id', '') ~ '^[0-9a-fA-F-]{36}$'
        then (p_payload->>'route_id')::uuid else null end;
    v_body := left(btrim(coalesce(p_payload->>'body', '')), 800);
    v_title := left(btrim(coalesce(p_payload->>'title', '')), 120);
    v_visibility := case when p_payload->>'visibility' = 'private' then 'private' else 'public' end;

    if v_activity is null and v_route is null and v_body = '' then
      raise exception 'Postingan tidak boleh kosong.';
    end if;

    if v_activity is not null then
      select * into v_activity_row from public.runner_activities where id = v_activity;
      if not found or v_activity_row.user_id <> v_user then
        raise exception 'Aktivitas bukan milikmu.' using errcode = '42501';
      end if;
      if v_activity_row.visibility <> 'public' then
        raise exception 'Aktivitas privat tidak bisa dibagikan ke komunitas.';
      end if;
      if exists (select 1 from public.runner_posts where activity_id = v_activity) then
        raise exception 'Aktivitas ini sudah dibagikan.';
      end if;
      v_kind := 'activity';
    elsif v_route is not null then
      select * into v_route_row from public.runner_routes where id = v_route;
      if not found or (v_route_row.owner_id <> v_user and v_route_row.visibility <> 'public') then
        raise exception 'Rute tidak ditemukan.' using errcode = 'P0002';
      end if;
      v_kind := 'route';
    else
      v_kind := 'text';
    end if;

    insert into public.runner_posts (user_id, activity_id, route_id, kind, title, body, visibility)
    values (v_user, v_activity, v_route, v_kind, v_title, v_body, v_visibility)
    returning id into v_post;

    return jsonb_build_object('post_id', v_post);
  end if;

  v_post := case
    when coalesce(p_payload->>'post_id', '') ~ '^[0-9a-fA-F-]{36}$'
      then (p_payload->>'post_id')::uuid else null end;
  if v_post is null then
    raise exception 'post_id tidak valid.';
  end if;
  select * into v_post_row from public.runner_posts where id = v_post;
  if not found or (v_post_row.visibility = 'private' and v_post_row.user_id <> v_user) then
    raise exception 'Post tidak ditemukan.' using errcode = 'P0002';
  end if;

  if v_action = 'like' then
    delete from public.runner_post_likes where post_id = v_post and user_id = v_user;
    if found then
      v_liked := false;
    else
      insert into public.runner_post_likes (post_id, user_id) values (v_post, v_user);
      v_liked := true;
    end if;
    select count(*) into v_likes from public.runner_post_likes where post_id = v_post;
    return jsonb_build_object('liked', v_liked, 'likes', v_likes);
  end if;

  if v_action = 'comment' then
    v_body := left(btrim(coalesce(p_payload->>'body', '')), 800);
    if char_length(v_body) = 0 then
      raise exception 'Komentar tidak boleh kosong.';
    end if;
    insert into public.runner_post_comments (post_id, user_id, body)
    values (v_post, v_user, v_body)
    returning id, created_at into v_comment_id, v_comment_at;
    select count(*) into v_comments from public.runner_post_comments where post_id = v_post;
    select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.nickname), ''), split_part(p.email, '@', 1), 'Anggota')
      into v_name
      from public.profiles p where p.id = v_user;
    return jsonb_build_object(
      'comment', jsonb_build_object(
        'id', v_comment_id,
        'user_id', v_user,
        'name', v_name,
        'body', v_body,
        'created_at', v_comment_at
      ),
      'comments', v_comments
    );
  end if;

  if v_action = 'delete_post' then
    if v_post_row.user_id <> v_user then
      raise exception 'Hanya pembuat post yang dapat menghapus.' using errcode = '42501';
    end if;
    delete from public.runner_posts where id = v_post and user_id = v_user;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'Aksi feed tidak dikenal.';
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. RPC: routes
-- ---------------------------------------------------------------------------

create or replace function public.runner_routes(
  p_action text default 'list',
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_action text := lower(coalesce(p_action, 'list'));
  v_id uuid;
  v_row public.runner_routes%rowtype;
  v_name text;
  v_description text;
  v_waypoints jsonb;
  v_path jsonb;
  v_distance double precision;
  v_elevation double precision;
  v_visibility text;
  v_q text;
  v_rows jsonb;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  if v_action = 'list' then
    v_q := left(btrim(coalesce(p_payload->>'q', '')), 60);
    select coalesce(jsonb_agg(public.runner_route_summary(r.id) order by r.created_at desc), '[]'::jsonb)
    into v_rows
    from (
      select id, created_at
      from public.runner_routes
      where (owner_id = v_user or visibility = 'public')
        and (
          v_q = ''
          or name ilike '%' || v_q || '%'
          or description ilike '%' || v_q || '%'
        )
      order by created_at desc
      limit case
        when coalesce(p_payload->>'limit', '') ~ '^[0-9]+$'
          then greatest(1, least(60, (p_payload->>'limit')::integer))
        else 30
      end
    ) r;
    return jsonb_build_object('rows', v_rows);
  end if;

  v_id := case
    when coalesce(p_payload->>'id', '') ~ '^[0-9a-fA-F-]{36}$'
      then (p_payload->>'id')::uuid else null end;

  if v_action = 'detail' then
    if v_id is null then raise exception 'id rute tidak valid.'; end if;
    select * into v_row from public.runner_routes where id = v_id;
    if not found or (v_row.owner_id <> v_user and v_row.visibility <> 'public') then
      raise exception 'Rute tidak ditemukan.' using errcode = 'P0002';
    end if;
    return jsonb_build_object(
      'route', public.runner_route_summary(v_id) || jsonb_build_object('waypoints', v_row.waypoints)
    );
  end if;

  if v_action = 'save' then
    v_name := left(btrim(coalesce(p_payload->>'name', '')), 120);
    if char_length(v_name) < 1 then
      raise exception 'Nama rute wajib diisi.';
    end if;
    v_description := left(btrim(coalesce(p_payload->>'description', '')), 800);
    v_waypoints := case
      when jsonb_typeof(p_payload->'waypoints') = 'array' then p_payload->'waypoints'
      else '[]'::jsonb end;
    if jsonb_array_length(v_waypoints) > 200 then
      raise exception 'Maksimal 200 waypoint.';
    end if;
    v_path := case
      when jsonb_typeof(p_payload->'path_geojson') = 'object' then p_payload->'path_geojson'
      else null end;
    v_distance := case
      when coalesce(p_payload->>'distance_m', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then least(10000000, greatest(0, (p_payload->>'distance_m')::double precision))
      else 0 end;
    v_elevation := case
      when coalesce(p_payload->>'elevation_gain_m', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then least(1000000, greatest(0, (p_payload->>'elevation_gain_m')::double precision))
      else 0 end;
    v_visibility := case when p_payload->>'visibility' = 'private' then 'private' else 'public' end;

    if v_id is not null then
      update public.runner_routes set
        name = v_name,
        description = v_description,
        waypoints = v_waypoints,
        path_geojson = v_path,
        distance_m = v_distance,
        elevation_gain_m = v_elevation,
        visibility = v_visibility,
        updated_at = now()
      where id = v_id and owner_id = v_user;
      if not found then
        raise exception 'Rute tidak ditemukan atau bukan milikmu.' using errcode = '42501';
      end if;
    else
      insert into public.runner_routes (
        owner_id, name, description, waypoints, path_geojson,
        distance_m, elevation_gain_m, visibility
      ) values (
        v_user, v_name, v_description, v_waypoints, v_path,
        v_distance, v_elevation, v_visibility
      )
      returning id into v_id;
    end if;

    return jsonb_build_object('route', public.runner_route_summary(v_id));
  end if;

  if v_action = 'delete' then
    if v_id is null then raise exception 'id rute tidak valid.'; end if;
    delete from public.runner_routes where id = v_id and owner_id = v_user;
    if not found then
      raise exception 'Rute tidak ditemukan atau bukan milikmu.' using errcode = '42501';
    end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'Aksi rute tidak dikenal.';
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. RPC: events
-- ---------------------------------------------------------------------------

create or replace function public.runner_events(
  p_action text default 'list',
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_action text := lower(coalesce(p_action, 'list'));
  v_scope text := lower(coalesce(p_payload->>'scope', 'upcoming'));
  v_id uuid;
  v_row public.runner_events%rowtype;
  v_starts timestamptz;
  v_ends timestamptz;
  v_status text;
  v_going integer;
  v_participants integer;
  v_rows jsonb;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  if v_action = 'list' then
    select coalesce(jsonb_agg(public.runner_event_summary(e.id, v_user) order by e.starts_at asc), '[]'::jsonb)
    into v_rows
    from (
      select e.id, e.starts_at
      from public.runner_events e
      where (e.host_id = v_user or e.visibility = 'public')
        and (
          (v_scope = 'past' and e.starts_at < now() - interval '1 day')
          or (v_scope = 'mine' and e.starts_at >= now() - interval '1 day' and (
            e.host_id = v_user
            or exists (
              select 1 from public.runner_event_participants ep
              where ep.event_id = e.id and ep.user_id = v_user and ep.status <> 'cancelled'
            )
          ))
          or (v_scope not in ('past','mine') and e.starts_at >= now() - interval '1 day')
        )
      order by e.starts_at asc
      limit 60
    ) e;
    return jsonb_build_object('rows', v_rows);
  end if;

  v_id := case
    when coalesce(p_payload->>'id', '') ~ '^[0-9a-fA-F-]{36}$'
      then (p_payload->>'id')::uuid else null end;

  if v_action = 'save' then
    v_starts := case
      when coalesce(p_payload->>'starts_at', '') ~ '^\d{4}-\d{2}-\d{2}'
        then (p_payload->>'starts_at')::timestamptz else null end;
    if v_starts is null then
      raise exception 'Waktu mulai wajib diisi.';
    end if;
    v_ends := case
      when coalesce(p_payload->>'ends_at', '') ~ '^\d{4}-\d{2}-\d{2}'
        then (p_payload->>'ends_at')::timestamptz else v_starts + interval '2 hours' end;
    if v_ends < v_starts then
      raise exception 'Waktu selesai harus setelah waktu mulai.';
    end if;

    if v_id is not null then
      update public.runner_events set
        title = left(btrim(coalesce(p_payload->>'title', '')), 140),
        description = left(coalesce(p_payload->>'description', ''), 1200),
        event_type = case when p_payload->>'event_type' in ('group_run','race','meetup','training')
          then p_payload->>'event_type' else 'group_run' end,
        meet_lat = case when coalesce(p_payload->>'meet_lat', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
          and (p_payload->>'meet_lat')::double precision between -90 and 90
          then (p_payload->>'meet_lat')::double precision else null end,
        meet_lng = case when coalesce(p_payload->>'meet_lng', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
          and (p_payload->>'meet_lng')::double precision between -180 and 180
          then (p_payload->>'meet_lng')::double precision else null end,
        meet_label = left(coalesce(p_payload->>'meet_label', ''), 200),
        starts_at = v_starts,
        ends_at = v_ends,
        distance_m = case when coalesce(p_payload->>'distance_m', '') ~ '^[0-9]+(\.[0-9]+)?$'
          then least(1000000, (p_payload->>'distance_m')::double precision) else 0 end,
        route_id = case when coalesce(p_payload->>'route_id', '') ~ '^[0-9a-fA-F-]{36}$'
          then (p_payload->>'route_id')::uuid else null end,
        capacity = case when coalesce(p_payload->>'capacity', '') ~ '^[0-9]+$'
          then least(10000, (p_payload->>'capacity')::integer) else 0 end,
        visibility = case when p_payload->>'visibility' = 'private' then 'private' else 'public' end,
        updated_at = now()
      where id = v_id and host_id = v_user;
      if not found then
        raise exception 'Event tidak ditemukan atau bukan milikmu.' using errcode = '42501';
      end if;
      return jsonb_build_object('event', public.runner_event_summary(v_id, v_user));
    end if;

    insert into public.runner_events (
      host_id, title, description, event_type, meet_lat, meet_lng, meet_label,
      starts_at, ends_at, distance_m, route_id, capacity, visibility
    ) values (
      v_user,
      left(btrim(coalesce(p_payload->>'title', '')), 140),
      left(coalesce(p_payload->>'description', ''), 1200),
      case when p_payload->>'event_type' in ('group_run','race','meetup','training')
        then p_payload->>'event_type' else 'group_run' end,
      case when coalesce(p_payload->>'meet_lat', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        and (p_payload->>'meet_lat')::double precision between -90 and 90
        then (p_payload->>'meet_lat')::double precision else null end,
      case when coalesce(p_payload->>'meet_lng', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        and (p_payload->>'meet_lng')::double precision between -180 and 180
        then (p_payload->>'meet_lng')::double precision else null end,
      left(coalesce(p_payload->>'meet_label', ''), 200),
      v_starts, v_ends,
      case when coalesce(p_payload->>'distance_m', '') ~ '^[0-9]+(\.[0-9]+)?$'
        then least(1000000, (p_payload->>'distance_m')::double precision) else 0 end,
      case when coalesce(p_payload->>'route_id', '') ~ '^[0-9a-fA-F-]{36}$'
        then (p_payload->>'route_id')::uuid else null end,
      case when coalesce(p_payload->>'capacity', '') ~ '^[0-9]+$'
        then least(10000, (p_payload->>'capacity')::integer) else 0 end,
      case when p_payload->>'visibility' = 'private' then 'private' else 'public' end
    )
    returning id into v_id;

    return jsonb_build_object('event', public.runner_event_summary(v_id, v_user));
  end if;

  if v_action = 'join' then
    if v_id is null then raise exception 'id event tidak valid.'; end if;
    select * into v_row from public.runner_events where id = v_id;
    if not found or (v_row.host_id <> v_user and v_row.visibility <> 'public') then
      raise exception 'Event tidak ditemukan.' using errcode = 'P0002';
    end if;
    v_status := case
      when p_payload->>'status' in ('going','interested','cancelled') then p_payload->>'status'
      else 'going' end;

    if v_status = 'going' and v_row.capacity > 0 then
      select count(*) into v_going
      from public.runner_event_participants
      where event_id = v_id and status = 'going' and user_id <> v_user;
      if v_going >= v_row.capacity then
        raise exception 'Kuota peserta sudah penuh.';
      end if;
    end if;

    insert into public.runner_event_participants (event_id, user_id, status)
    values (v_id, v_user, v_status)
    on conflict (event_id, user_id) do update
      set status = excluded.status, joined_at = now();

    select count(*) into v_participants
    from public.runner_event_participants
    where event_id = v_id and status <> 'cancelled';
    select count(*) into v_going
    from public.runner_event_participants
    where event_id = v_id and status = 'going';

    return jsonb_build_object(
      'event_id', v_id,
      'my_status', v_status,
      'participants', v_participants,
      'going', v_going
    );
  end if;

  raise exception 'Aksi event tidak dikenal.';
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. RPC: challenges
-- ---------------------------------------------------------------------------

create or replace function public.runner_challenges(
  p_action text default 'list',
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_action text := lower(coalesce(p_action, 'list'));
  v_scope text := lower(coalesce(p_payload->>'scope', 'active'));
  v_id uuid;
  v_row public.runner_challenges%rowtype;
  v_metric text;
  v_target numeric;
  v_start date;
  v_end date;
  v_visibility text;
  v_rows jsonb;
  v_participants integer;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  if v_action = 'list' then
    select coalesce(jsonb_agg(public.runner_challenge_summary(c.id, v_user) order by c.ends_on asc, c.created_at desc), '[]'::jsonb)
    into v_rows
    from (
      select c.id, c.ends_on, c.created_at
      from public.runner_challenges c
      where (c.owner_id = v_user or c.visibility = 'public')
        and (
          v_scope = 'all'
          or (v_scope = 'mine' and (
            c.owner_id = v_user
            or exists (
              select 1 from public.runner_challenge_participants cp
              where cp.challenge_id = c.id and cp.user_id = v_user
            )
          ))
          or (v_scope not in ('all','mine') and c.ends_on >= (now() at time zone 'Asia/Jakarta')::date - 1)
        )
      order by c.ends_on asc, c.created_at desc
      limit 60
    ) c;
    return jsonb_build_object('rows', v_rows);
  end if;

  v_id := case
    when coalesce(p_payload->>'id', '') ~ '^[0-9a-fA-F-]{36}$'
      then (p_payload->>'id')::uuid else null end;

  if v_action = 'save' then
    v_metric := case when p_payload->>'metric' in ('distance','duration','activities','elevation')
      then p_payload->>'metric' else 'distance' end;
    v_target := case
      when coalesce(p_payload->>'target', '') ~ '^[0-9]+(\.[0-9]+)?$'
        then least(1000000, greatest(0.01, (p_payload->>'target')::numeric))
      else null end;
    if v_target is null then raise exception 'Target tantangan wajib diisi.'; end if;
    v_start := case when coalesce(p_payload->>'starts_on', '') ~ '^\d{4}-\d{2}-\d{2}$'
      then (p_payload->>'starts_on')::date else (now() at time zone 'Asia/Jakarta')::date end;
    v_end := case when coalesce(p_payload->>'ends_on', '') ~ '^\d{4}-\d{2}-\d{2}$'
      then (p_payload->>'ends_on')::date else v_start + 30 end;
    if v_end < v_start then
      raise exception 'Tanggal selesai harus setelah tanggal mulai.';
    end if;
    v_visibility := case when p_payload->>'visibility' = 'private' then 'private' else 'public' end;

    if v_id is not null then
      update public.runner_challenges set
        title = left(btrim(coalesce(p_payload->>'title', '')), 140),
        description = left(coalesce(p_payload->>'description', ''), 1000),
        metric = v_metric,
        target = v_target,
        starts_on = v_start,
        ends_on = v_end,
        visibility = v_visibility,
        updated_at = now()
      where id = v_id and owner_id = v_user;
      if not found then
        raise exception 'Tantangan tidak ditemukan atau bukan milikmu.' using errcode = '42501';
      end if;
      return jsonb_build_object('challenge', public.runner_challenge_summary(v_id, v_user));
    end if;

    insert into public.runner_challenges (
      owner_id, title, description, metric, target, starts_on, ends_on, visibility
    ) values (
      v_user,
      left(btrim(coalesce(p_payload->>'title', '')), 140),
      left(coalesce(p_payload->>'description', ''), 1000),
      v_metric, v_target, v_start, v_end, v_visibility
    )
    returning id into v_id;

    return jsonb_build_object('challenge', public.runner_challenge_summary(v_id, v_user));
  end if;

  if v_action in ('join','leave') then
    if v_id is null then raise exception 'id tantangan tidak valid.'; end if;
    select * into v_row from public.runner_challenges where id = v_id;
    if not found or (v_row.owner_id <> v_user and v_row.visibility <> 'public') then
      raise exception 'Tantangan tidak ditemukan.' using errcode = 'P0002';
    end if;
    if v_action = 'join' then
      insert into public.runner_challenge_participants (challenge_id, user_id)
      values (v_id, v_user)
      on conflict (challenge_id, user_id) do nothing;
    else
      delete from public.runner_challenge_participants
      where challenge_id = v_id and user_id = v_user;
    end if;
    select count(*) into v_participants
    from public.runner_challenge_participants where challenge_id = v_id;
    return jsonb_build_object(
      'joined', (v_action = 'join'),
      'participants', v_participants
    );
  end if;

  raise exception 'Aksi tantangan tidak dikenal.';
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. RPC: leaderboard
-- ---------------------------------------------------------------------------

create or replace function public.runner_leaderboard(
  p_metric text default 'distance',
  p_period text default 'week',
  p_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_metric text := case when p_metric in ('distance','duration','activities','elevation')
    then p_metric else 'distance' end;
  v_period text := case when p_period in ('week','month','all')
    then p_period else 'week' end;
  v_limit integer := greatest(1, least(50, coalesce(p_limit, 20)));
  v_from timestamptz;
  v_rows jsonb;
  v_me jsonb;
begin
  perform public.assert_hub_member();
  if v_user is null then raise exception 'Login diperlukan.' using errcode = '42501'; end if;

  v_from := case
    when v_period = 'week' then date_trunc('week', now())
    when v_period = 'month' then date_trunc('month', now())
    else timestamptz '1970-01-01 00:00:00+00'
  end;

  with agg as (
    select a.user_id,
      case v_metric
        when 'duration' then coalesce(sum(a.duration_s), 0) / 3600.0
        when 'activities' then count(*)::numeric
        when 'elevation' then coalesce(sum(a.elevation_gain_m), 0)::numeric
        else coalesce(sum(a.distance_m), 0) / 1000.0
      end as value
    from public.runner_activities a
    where a.visibility = 'public'
      and a.started_at >= v_from
    group by a.user_id
  ),
  ranked as (
    select
      a.user_id,
      a.value,
      row_number() over (order by a.value desc, a.user_id) as rank,
      coalesce(
        nullif(btrim(p.display_name), ''),
        nullif(btrim(p.nickname), ''),
        split_part(p.email, '@', 1),
        'Anggota'
      ) as name
    from agg a
    join public.profiles p on p.id = a.user_id
    where p.status = 'approved' and p.active
  ),
  top as (
    select * from ranked order by rank limit v_limit
  )
  select
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'rank', t.rank,
        'user_id', t.user_id,
        'name', t.name,
        'value', t.value
      ) order by t.rank)
      from top t
    ), '[]'::jsonb),
    coalesce((
      select jsonb_build_object('rank', r.rank, 'value', r.value)
      from ranked r where r.user_id = v_user
    ), jsonb_build_object('rank', null, 'value', 0))
  into v_rows, v_me;

  return jsonb_build_object(
    'metric', v_metric,
    'period', v_period,
    'from', v_from,
    'to', now(),
    'rows', v_rows,
    'me', v_me
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 14. App flag: Jetro Runner
-- ---------------------------------------------------------------------------

insert into public.app_flags(key, value)
values (
  'jetro_runner',
  '{"enabled": true, "wip": false, "roles": ["owner","admin","maintainer","viewer"]}'::jsonb
)
on conflict (key) do nothing;

create or replace function public.set_app_flag(p_key text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengubah pengaturan aplikasi.' using errcode = '42501';
  end if;
  if p_key not in ('knowledge_hub','jetro_hub','whistle_app','jetro_runner','admin_app') then
    raise exception 'Flag tidak dikenal.';
  end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    raise exception 'Nilai flag tidak valid.';
  end if;
  if jsonb_typeof(p_value->'enabled') <> 'boolean' then
    raise exception 'Status enabled harus boolean.';
  end if;
  if jsonb_typeof(p_value->'wip') <> 'boolean' then
    raise exception 'Status WIP harus boolean.';
  end if;
  if jsonb_typeof(p_value->'roles') <> 'array' then
    raise exception 'Daftar role harus array.';
  end if;
  for v_role in select jsonb_array_elements_text(p_value->'roles') loop
    if v_role not in ('owner','admin','maintainer','viewer') then
      raise exception 'Role tidak valid: %', v_role;
    end if;
  end loop;
  if jsonb_array_length(p_value->'roles') = 0 then
    raise exception 'Minimal satu role harus dipilih.';
  end if;

  if p_key = 'admin_app' and (p_value->>'enabled')::boolean is false then
    p_value := jsonb_set(p_value, '{enabled}', 'true'::jsonb, true);
  end if;
  if p_key in ('admin_app','whistle_app') and not (p_value->'roles' ? 'owner') then
    p_value := jsonb_set(p_value, '{roles}', (p_value->'roles') || '["owner"]'::jsonb, true);
  end if;

  insert into public.app_flags(key, value, updated_at, updated_by)
  values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = now(),
        updated_by = excluded.updated_by;

  return p_value;
end;
$$;

revoke all on function public.set_app_flag(text, jsonb) from public, anon;
grant execute on function public.set_app_flag(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 15. RPC grants
-- ---------------------------------------------------------------------------

revoke all on function public.runner_profile(text, jsonb) from public, anon;
revoke all on function public.runner_activity_save(jsonb, jsonb) from public, anon;
revoke all on function public.runner_activity_list(integer, timestamptz, text) from public, anon;
revoke all on function public.runner_activity_detail(uuid) from public, anon;
revoke all on function public.runner_activity_delete(uuid) from public, anon;
revoke all on function public.runner_feed(integer, timestamptz) from public, anon;
revoke all on function public.runner_feed_action(text, jsonb) from public, anon;
revoke all on function public.runner_routes(text, jsonb) from public, anon;
revoke all on function public.runner_events(text, jsonb) from public, anon;
revoke all on function public.runner_challenges(text, jsonb) from public, anon;
revoke all on function public.runner_leaderboard(text, text, integer) from public, anon;

grant execute on function public.runner_profile(text, jsonb) to authenticated;
grant execute on function public.runner_activity_save(jsonb, jsonb) to authenticated;
grant execute on function public.runner_activity_list(integer, timestamptz, text) to authenticated;
grant execute on function public.runner_activity_detail(uuid) to authenticated;
grant execute on function public.runner_activity_delete(uuid) to authenticated;
grant execute on function public.runner_feed(integer, timestamptz) to authenticated;
grant execute on function public.runner_feed_action(text, jsonb) to authenticated;
grant execute on function public.runner_routes(text, jsonb) to authenticated;
grant execute on function public.runner_events(text, jsonb) to authenticated;
grant execute on function public.runner_challenges(text, jsonb) to authenticated;
grant execute on function public.runner_leaderboard(text, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 16. Documentation comments
-- ---------------------------------------------------------------------------

comment on table public.runner_activities is
  'Finalized running activities. client_id is globally unique for idempotent web/native sync.';
comment on table public.runner_activity_points is
  'Accepted GPS points. Owner-only through RLS; other members read route_geojson.';
comment on table public.runner_routes is
  'Discovered/built routes with waypoints and optional GeoJSON path.';
comment on table public.runner_posts is
  'Community posts. One post per activity via runner_posts_activity_uidx.';
comment on function public.runner_activity_save(jsonb, jsonb) is
  'Idempotent activity save keyed by client_id. Replaces the point set.';
