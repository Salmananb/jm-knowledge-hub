-- Jetro Runner — Strava-style share cards + public replay links.
--
-- A public link is explicit and tokenized. The token unlocks ONE activity for
-- anonymous viewing/replay through a security-definer RPC; runner tables stay
-- RLS-protected and anon gets no direct table access.
--
-- Run after migration/35_runner.sql.

alter table public.runner_activities
  add column if not exists public_token text;

alter table public.runner_activities
  add column if not exists public_shared_at timestamptz;

create unique index if not exists runner_activities_public_token_uidx
  on public.runner_activities (public_token)
  where public_token is not null;

comment on column public.runner_activities.public_token is
  'Opaque token for runner-share.html; null means the public link is disabled.';
comment on column public.runner_activities.public_shared_at is
  'When the current public link was created.';

-- ---------------------------------------------------------------------------
-- Owner-only toggle: status / enable / disable
-- ---------------------------------------------------------------------------

create or replace function public.runner_activity_share(
  p_action text default 'status',
  p_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_action text := lower(coalesce(p_action, 'status'));
  v_activity public.runner_activities%rowtype;
  v_token text;
  v_shared timestamptz;
begin
  perform public.assert_hub_member();
  if v_user is null then
    raise exception 'Login diperlukan.' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'id aktivitas wajib diisi.';
  end if;

  select * into v_activity
  from public.runner_activities
  where id = p_id and user_id = v_user;

  if not found then
    raise exception 'Aktivitas tidak ditemukan atau bukan milikmu.' using errcode = '42501';
  end if;

  if v_action not in ('status','enable','disable') then
    raise exception 'Aksi berbagi tidak dikenal.';
  end if;

  if v_action = 'enable' then
    if v_activity.public_token is null then
      v_token := replace(gen_random_uuid()::text, '-', '') ||
                 replace(gen_random_uuid()::text, '-', '');
      v_shared := now();
      update public.runner_activities
         set public_token = v_token,
             public_shared_at = v_shared,
             updated_at = now()
       where id = p_id;
    else
      v_token := v_activity.public_token;
      v_shared := v_activity.public_shared_at;
    end if;
  elsif v_action = 'disable' then
    update public.runner_activities
       set public_token = null,
           public_shared_at = null,
           updated_at = now()
     where id = p_id;
    v_token := null;
    v_shared := null;
  else
    v_token := v_activity.public_token;
    v_shared := v_activity.public_shared_at;
  end if;

  return jsonb_build_object(
    'enabled', v_token is not null,
    'token', v_token,
    'shared_at', v_shared,
    'path', case when v_token is not null
      then 'runner-share.html?t=' || v_token
      else null end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Anonymous public reader: token is the capability.
-- Returns a deliberately small, PII-free payload plus replay points.
-- ---------------------------------------------------------------------------

create or replace function public.runner_public_activity(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_activity public.runner_activities%rowtype;
  v_author text;
  v_replay jsonb := '[]'::jsonb;
  v_point_count integer := 0;
  v_step integer := 1;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{32,80}$' then
    return jsonb_build_object('found', false);
  end if;

  select * into v_activity
  from public.runner_activities
  where public_token = p_token;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(
    nullif(btrim(p.display_name), ''),
    nullif(btrim(p.nickname), ''),
    split_part(p.email, '@', 1),
    'Anggota Jetro'
  )
  into v_author
  from public.profiles p
  where p.id = v_activity.user_id;

  select count(*) into v_point_count
  from public.runner_activity_points
  where activity_id = v_activity.id;

  if v_point_count > 0 then
    v_step := greatest(1, ceil(v_point_count::numeric / 800.0)::integer);
    select coalesce(jsonb_agg(jsonb_build_object(
      'lat', p.lat,
      'lng', p.lng,
      't', p.t_ms
    ) order by p.seq), '[]'::jsonb)
    into v_replay
    from (
      select
        lat, lng, t_ms, seq,
        row_number() over (order by seq) as rn
      from public.runner_activity_points
      where activity_id = v_activity.id
    ) p
    where ((p.rn - 1) % v_step) = 0;
  elsif v_activity.route_geojson is not null
    and jsonb_typeof(v_activity.route_geojson->'coordinates') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'lat', (c.value->>1)::double precision,
      'lng', (c.value->>0)::double precision,
      't', case
        when c.n > 1 then round(
          (c.ordinality - 1)::numeric *
          greatest(1, v_activity.duration_s) * 1000 /
          (c.n - 1)
        )::integer
        else 0
      end
    ) order by c.ordinality), '[]'::jsonb)
    into v_replay
    from (
      select
        value,
        ordinality,
        jsonb_array_length(v_activity.route_geojson->'coordinates') as n
      from jsonb_array_elements(v_activity.route_geojson->'coordinates') with ordinality
    ) c;
  end if;

  return jsonb_build_object(
    'found', true,
    'activity', jsonb_build_object(
      'title', v_activity.title,
      'caption', v_activity.caption,
      'activity_type', v_activity.activity_type,
      'started_at', v_activity.started_at,
      'distance_m', v_activity.distance_m,
      'duration_s', v_activity.duration_s,
      'elapsed_s', v_activity.elapsed_s,
      'avg_pace_s_per_km', v_activity.avg_pace_s_per_km,
      'best_pace_s_per_km', v_activity.best_pace_s_per_km,
      'elevation_gain_m', v_activity.elevation_gain_m,
      'calories', v_activity.calories,
      'gps_point_count', v_activity.gps_point_count,
      'route_geojson', v_activity.route_geojson,
      'splits', coalesce(v_activity.splits, '[]'::jsonb),
      'author', jsonb_build_object('name', v_author),
      'shared_at', v_activity.public_shared_at
    ),
    'replay', v_replay
  );
end;
$$;

revoke all on function public.runner_activity_share(text, uuid) from public, anon;
grant execute on function public.runner_activity_share(text, uuid) to authenticated;

revoke all on function public.runner_public_activity(text) from public;
grant execute on function public.runner_public_activity(text) to anon, authenticated;

comment on function public.runner_activity_share(text, uuid) is
  'Owner-only public link enable/disable/status.';
comment on function public.runner_public_activity(text) is
  'Anonymous token-gated public activity + replay points. No PII, no raw GPS accuracy.';
