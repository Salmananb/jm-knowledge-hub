-- Profile display fields and admin live-user analytics.
-- Run after migration/15_owner_by_auth_email.sql.

-- 1. Editable profile fields ------------------------------------------------
alter table public.profiles
  add column if not exists nickname text,
  add column if not exists bidang text;

-- Users may edit only these columns on their own row (RLS already limits the
-- row to auth.uid()). Role/status/active stay server-side only.
grant update (display_name, nickname, bidang) on public.profiles to authenticated;

-- 2. Tie visits/presence to the logged-in account ---------------------------
alter table public.hub_visits
  add column if not exists user_id uuid;
alter table public.hub_presence
  add column if not exists user_id uuid;

create index if not exists hub_visits_user_idx on public.hub_visits(user_id);
create index if not exists hub_presence_user_idx on public.hub_presence(user_id);

create or replace function public.log_visit(
  p_visitor_id text, p_session_id text, p_ip text, p_ua text, p_path text,
  p_referrer text, p_lang text, p_tz text, p_screen text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_hub_member();
  insert into public.hub_visits(
    visitor_id, session_id, ip, ua, path, referrer, lang, tz, screen, user_id
  )
  values (
    p_visitor_id, p_session_id, p_ip, p_ua, p_path, p_referrer, p_lang, p_tz, p_screen, auth.uid()
  );
end;
$$;

create or replace function public.touch_presence(
  p_visitor_id text, p_session_id text, p_ip text, p_ua text, p_path text,
  p_lang text, p_tz text, p_screen text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_hub_member();
  insert into public.hub_presence(
    visitor_id, session_id, ip, ua, path, lang, tz, screen, user_id, last_seen
  )
  values (
    p_visitor_id, p_session_id, p_ip, p_ua, p_path, p_lang, p_tz, p_screen, auth.uid(), now()
  )
  on conflict (visitor_id) do update
    set session_id = excluded.session_id,
        ip = excluded.ip,
        ua = excluded.ua,
        path = excluded.path,
        lang = excluded.lang,
        tz = excluded.tz,
        screen = excluded.screen,
        user_id = excluded.user_id,
        last_seen = now();
end;
$$;

-- 3. Admin-only live and recent lists with names/accounts -------------------
drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  display_name text,
  nickname text,
  bidang text,
  role text,
  status text,
  active boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat daftar pengguna.' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.display_name, p.nickname, p.bidang,
           p.role, p.status, p.active, p.created_at
    from public.profiles p
    order by
      case p.status when 'pending' then 0 when 'approved' then 1 else 2 end,
      p.created_at desc;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.get_hub_live_users()
returns table (
  user_id uuid,
  display_name text,
  nickname text,
  email text,
  role text,
  path text,
  ua text,
  last_seen timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat pengguna aktif.' using errcode = '42501';
  end if;
  return query
    select p.user_id, pr.display_name, pr.nickname, pr.email, pr.role,
           p.path, p.ua, p.last_seen
    from public.hub_presence p
    left join public.profiles pr on pr.id = p.user_id
    where p.last_seen > now() - interval '2 minutes'
    order by p.last_seen desc;
end;
$$;

create or replace function public.get_hub_recent_users()
returns table (
  created_at timestamptz,
  display_name text,
  nickname text,
  email text,
  role text,
  path text,
  ua text,
  ip_masked text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat riwayat pengguna.' using errcode = '42501';
  end if;
  return query
    select v.created_at, pr.display_name, pr.nickname, pr.email, pr.role,
           v.path, v.ua,
           case
             when v.ip is null then null
             when v.ip like '%.%' then regexp_replace(v.ip, '(\d+\.\d+)\.\d+\.\d+', '\1.x.x')
             else left(v.ip, 10) || '…'
           end as ip_masked
    from public.hub_visits v
    left join public.profiles pr on pr.id = v.user_id
    order by v.created_at desc
    limit 50;
end;
$$;

revoke all on function public.get_hub_live_users() from public, anon;
revoke all on function public.get_hub_recent_users() from public, anon;
grant execute on function public.get_hub_live_users() to authenticated;
grant execute on function public.get_hub_recent_users() to authenticated;

-- Keep the visitor tracking RPCs authenticated-only.
revoke all on function public.log_visit(text, text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.touch_presence(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.log_visit(text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.touch_presence(text, text, text, text, text, text, text, text) to authenticated;
