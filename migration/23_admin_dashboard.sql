-- Admin dashboard aggregates.
--
-- One admin-only RPC returns everything the Ringkasan dashboard needs:
-- user/role/status counts, traffic totals, 14-day visit and signup series,
-- device breakdown, and top pages. Keeping it in one function avoids several
-- round-trips from the static admin app.
--
-- Run after migration 22.

create or replace function public.admin_get_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_users jsonb;
  v_roles jsonb;
  v_traffic jsonb;
  v_daily jsonb;
  v_signups jsonb;
  v_devices jsonb;
  v_pages jsonb;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat dashboard.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total', count(*),
    'approved', count(*) filter (where status = 'approved'),
    'pending', count(*) filter (where status = 'pending'),
    'rejected', count(*) filter (where status = 'rejected'),
    'active', count(*) filter (where active),
    'inactive', count(*) filter (where not active),
    'new_7d', count(*) filter (where created_at > now() - interval '7 days'),
    'new_30d', count(*) filter (where created_at > now() - interval '30 days')
  )
  into v_users
  from public.profiles;

  select coalesce(jsonb_object_agg(role, total), '{}'::jsonb)
  into v_roles
  from (
    select role, count(*)::int as total
    from public.profiles
    group by role
  ) r;

  select jsonb_build_object(
    'total_visits', (select count(*) from public.hub_visits),
    'unique_visitors', (select count(distinct visitor_id) from public.hub_visits),
    'unique_ips', (select count(distinct ip) from public.hub_visits where ip is not null),
    'visits_24h', (select count(*) from public.hub_visits where created_at > now() - interval '24 hours'),
    'visits_7d', (select count(*) from public.hub_visits where created_at > now() - interval '7 days'),
    'visits_30d', (select count(*) from public.hub_visits where created_at > now() - interval '30 days'),
    'active_now', (select count(*) from public.hub_presence where last_seen > now() - interval '2 minutes')
  )
  into v_traffic;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.day, 'YYYY-MM-DD'),
        'visits', d.visits,
        'visitors', d.visitors
      ) order by d.day
    ),
    '[]'::jsonb
  )
  into v_daily
  from (
    select day,
      (select count(*) from public.hub_visits v
       where (v.created_at at time zone 'Asia/Jakarta')::date = day) as visits,
      (select count(distinct v.visitor_id) from public.hub_visits v
       where (v.created_at at time zone 'Asia/Jakarta')::date = day) as visitors
    from generate_series(0, 13) as g(n)
    cross join lateral (
      select ((now() at time zone 'Asia/Jakarta')::date - g.n) as day
    ) days
  ) d;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('date', to_char(d.day, 'YYYY-MM-DD'), 'count', d.total)
      order by d.day
    ),
    '[]'::jsonb
  )
  into v_signups
  from (
    select day,
      (select count(*) from public.profiles p
       where (p.created_at at time zone 'Asia/Jakarta')::date = day) as total
    from generate_series(0, 13) as g(n)
    cross join lateral (
      select ((now() at time zone 'Asia/Jakarta')::date - g.n) as day
    ) days
  ) d;

  select coalesce(
    jsonb_agg(jsonb_build_object('label', label, 'count', total) order by total desc),
    '[]'::jsonb
  )
  into v_devices
  from (
    select
      (case
        when ua ilike '%Edg/%' then 'Edge'
        when ua ilike '%Chrome/%' then 'Chrome'
        when ua ilike '%Firefox/%' then 'Firefox'
        when ua ilike '%Safari/%' then 'Safari'
        else 'Lainnya'
      end) || ' · ' ||
      (case
        when ua ilike '%Windows%' then 'Windows'
        when ua ilike '%Android%' then 'Android'
        when ua ilike '%iPhone%' or ua ilike '%iPad%' then 'iOS'
        when ua ilike '%Mac OS X%' then 'macOS'
        when ua ilike '%Linux%' then 'Linux'
        else '?'
      end) as label,
      count(*) as total
    from public.hub_visits
    group by 1
    order by total desc
    limit 6
  ) x;

  select coalesce(
    jsonb_agg(jsonb_build_object('label', path, 'count', total) order by total desc),
    '[]'::jsonb
  )
  into v_pages
  from (
    select coalesce(nullif(path, ''), '(tidak diketahui)') as path, count(*) as total
    from public.hub_visits
    group by 1
    order by total desc
    limit 6
  ) y;

  return jsonb_build_object(
    'users', v_users,
    'roles', v_roles,
    'traffic', v_traffic,
    'daily', v_daily,
    'signups', v_signups,
    'devices', v_devices,
    'pages', v_pages
  );
end;
$$;

revoke all on function public.admin_get_dashboard() from public, anon;
grant execute on function public.admin_get_dashboard() to authenticated;
