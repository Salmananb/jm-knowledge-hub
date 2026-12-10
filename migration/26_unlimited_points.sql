-- Remove the 100,000-point cap and support very large point balances.
--
-- Point columns become bigint. Admin adjustments no longer reject values above
-- 100,000; the only requirement is a non-zero integer amount.
--
-- Run after migration 25.

alter table public.game_scores
  alter column points type bigint;

alter table public.game_point_adjustments
  alter column delta type bigint,
  alter column points_after type bigint;

-- Bingo award now returns/uses a bigint balance.
create or replace function public.bingo_award(
  p_correct integer default 0,
  p_elapsed_ms integer default 0,
  p_bingo boolean default false,
  p_finish boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_delta integer := case when coalesce(p_correct, 0) > 0 then 1 else 0 end;
  v_elapsed integer := greatest(0, least(60000, coalesce(p_elapsed_ms, 0)));
  v_speed integer;
  v_bingo boolean := coalesce(p_bingo, false);
  v_finish boolean := coalesce(p_finish, false);
  v_award integer;
  v_points bigint;
  v_correct integer;
  v_bingos integer;
  v_games integer;
begin
  perform public.assert_hub_member();
  if v_user is null then
    raise exception 'Login diperlukan untuk menyimpan poin Bingo.' using errcode = '42501';
  end if;

  v_speed := case
    when v_delta = 1 then greatest(0, 20 - floor(v_elapsed / 1000.0)::integer)
    else 0
  end;
  v_award := v_delta * (10 + v_speed) + case when v_bingo then 50 else 0 end;

  insert into public.game_scores as g (user_id, game_key, points, correct, bingos, games)
  values (
    v_user,
    'bingo_perkenalan',
    v_award,
    v_delta,
    case when v_bingo then 1 else 0 end,
    case when v_finish then 1 else 0 end
  )
  on conflict (user_id, game_key) do update set
    points = g.points + excluded.points,
    correct = g.correct + excluded.correct,
    bingos = g.bingos + excluded.bingos,
    games = g.games + excluded.games,
    updated_at = now()
  returning g.points, g.correct, g.bingos, g.games
  into v_points, v_correct, v_bingos, v_games;

  return jsonb_build_object(
    'awarded', v_award,
    'speed_bonus', v_speed,
    'points', v_points,
    'correct', v_correct,
    'bingos', v_bingos,
    'games', v_games
  );
end;
$$;

-- Return type changes from integer to bigint, so the function must be
-- recreated rather than replaced.
drop function if exists public.admin_list_game_scores(text);
create function public.admin_list_game_scores(p_game_key text default 'bingo_perkenalan')
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  status text,
  active boolean,
  points bigint,
  correct integer,
  bingos integer,
  games integer,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat poin game.' using errcode = '42501';
  end if;
  if p_game_key not in ('bingo_perkenalan') then
    raise exception 'Game tidak dikenal.' using errcode = '22023';
  end if;
  return query
    select
      p.id,
      coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.nickname), ''), split_part(p.email, '@', 1), 'Anggota'),
      p.email,
      p.role,
      p.status,
      p.active,
      coalesce(g.points, 0),
      coalesce(g.correct, 0),
      coalesce(g.bingos, 0),
      coalesce(g.games, 0),
      g.updated_at
    from public.profiles p
    left join public.game_scores g
      on g.user_id = p.id and g.game_key = p_game_key
    order by coalesce(g.points, 0) desc, lower(coalesce(p.display_name, p.email)) asc;
end;
$$;

-- Remove the old integer-argument overload and add the bigint version.
drop function if exists public.admin_adjust_game_points(uuid, text, integer, text);
create function public.admin_adjust_game_points(
  p_user_id uuid,
  p_game_key text default 'bingo_perkenalan',
  p_delta bigint default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before bigint := 0;
  v_after bigint := 0;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengubah poin game.' using errcode = '42501';
  end if;
  if p_game_key not in ('bingo_perkenalan') then
    raise exception 'Game tidak dikenal.' using errcode = '22023';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'Jumlah poin tidak boleh nol.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Pengguna tidak ditemukan.' using errcode = 'P0002';
  end if;

  select points into v_before
  from public.game_scores
  where user_id = p_user_id and game_key = p_game_key;

  insert into public.game_scores as g (user_id, game_key, points)
  values (p_user_id, p_game_key, greatest(0::bigint, p_delta))
  on conflict (user_id, game_key) do update set
    points = greatest(0::bigint, g.points + p_delta),
    updated_at = now()
  returning g.points into v_after;

  insert into public.game_point_adjustments (admin_id, user_id, game_key, delta, points_after, reason)
  values (
    auth.uid(),
    p_user_id,
    p_game_key,
    p_delta,
    v_after,
    left(coalesce(p_reason, ''), 200)
  );

  return jsonb_build_object('points', v_after, 'before', coalesce(v_before, 0), 'delta', p_delta);
end;
$$;

create or replace function public.admin_reset_game_points(
  p_user_id uuid,
  p_game_key text default 'bingo_perkenalan'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before bigint := 0;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mereset poin game.' using errcode = '42501';
  end if;
  if p_game_key not in ('bingo_perkenalan') then
    raise exception 'Game tidak dikenal.' using errcode = '22023';
  end if;

  select points into v_before
  from public.game_scores
  where user_id = p_user_id and game_key = p_game_key;

  insert into public.game_scores as g (user_id, game_key, points, correct, bingos, games)
  values (p_user_id, p_game_key, 0, 0, 0, 0)
  on conflict (user_id, game_key) do update set
    points = 0,
    correct = 0,
    bingos = 0,
    games = 0,
    updated_at = now();

  insert into public.game_point_adjustments (admin_id, user_id, game_key, delta, points_after, reason)
  values (auth.uid(), p_user_id, p_game_key, -coalesce(v_before, 0), 0, 'reset oleh admin');

  return jsonb_build_object('points', 0, 'before', coalesce(v_before, 0));
end;
$$;

revoke all on function public.admin_list_game_scores(text) from public, anon;
grant execute on function public.admin_list_game_scores(text) to authenticated;
revoke all on function public.admin_adjust_game_points(uuid, text, bigint, text) from public, anon;
grant execute on function public.admin_adjust_game_points(uuid, text, bigint, text) to authenticated;
revoke all on function public.admin_reset_game_points(uuid, text) from public, anon;
grant execute on function public.admin_reset_game_points(uuid, text) to authenticated;
