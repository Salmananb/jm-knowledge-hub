-- Generic game scores + admin point management.
--
-- Bingo Perkenalan was the first game, so its legacy bingo_scores rows are
-- copied into the new (user_id, game_key) table. Future games can use the same
-- table/RPC shape by adding their key to the allowed list.
--
-- Run after migration 24.

create table if not exists public.game_scores (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  points integer not null default 0,
  correct integer not null default 0,
  bingos integer not null default 0,
  games integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_key),
  constraint game_scores_nonnegative check (points >= 0 and correct >= 0 and bingos >= 0 and games >= 0)
);

alter table public.game_scores enable row level security;
revoke all on public.game_scores from public, anon, authenticated;

create table if not exists public.game_point_adjustments (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users(id) on delete set null,
  user_id uuid references public.profiles(id) on delete cascade,
  game_key text not null,
  delta integer not null,
  points_after integer not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

alter table public.game_point_adjustments enable row level security;
revoke all on public.game_point_adjustments from public, anon, authenticated;

-- Carry over Bingo points earned before the generic table existed.
insert into public.game_scores (user_id, game_key, points, correct, bingos, games, updated_at)
select user_id, 'bingo_perkenalan', points, correct, bingos, games, updated_at
from public.bingo_scores
on conflict (user_id, game_key) do update set
  points = excluded.points,
  correct = excluded.correct,
  bingos = excluded.bingos,
  games = excluded.games,
  updated_at = excluded.updated_at;

-- Bingo now writes to game_scores. The legacy table is kept untouched for
-- rollback/reference but is no longer used by the app.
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
  v_points integer;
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

create or replace function public.bingo_leaderboard(p_limit integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.assert_hub_member();

  with ranked as (
    select
      g.user_id,
      coalesce(
        nullif(btrim(p.display_name), ''),
        nullif(btrim(p.nickname), ''),
        split_part(p.email, '@', 1),
        'Anggota'
      ) as display_name,
      g.points,
      g.correct,
      g.bingos,
      g.games,
      row_number() over (order by g.points desc, g.updated_at asc) as rank
    from public.game_scores g
    join public.profiles p on p.id = g.user_id
    where g.game_key = 'bingo_perkenalan'
  ),
  top as (
    select * from ranked
    order by rank
    limit greatest(1, least(50, coalesce(p_limit, 10)))
  )
  select jsonb_build_object(
    'rows', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'rank', rank,
        'name', display_name,
        'points', points,
        'correct', correct,
        'bingos', bingos,
        'games', games
      ) order by rank) from top),
      '[]'::jsonb
    ),
    'me', coalesce(
      (select jsonb_build_object(
        'rank', rank,
        'name', display_name,
        'points', points,
        'correct', correct,
        'bingos', bingos,
        'games', games
      ) from ranked where user_id = auth.uid()),
      jsonb_build_object('rank', null, 'name', '', 'points', 0, 'correct', 0, 'bingos', 0, 'games', 0)
    ),
    'players', (select count(*) from ranked)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.bingo_award(integer, integer, boolean, boolean) from public, anon;
grant execute on function public.bingo_award(integer, integer, boolean, boolean) to authenticated;
revoke all on function public.bingo_leaderboard(integer) from public, anon;
grant execute on function public.bingo_leaderboard(integer) to authenticated;

-- Admin: list every profile with its score for one game.
create or replace function public.admin_list_game_scores(p_game_key text default 'bingo_perkenalan')
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  status text,
  active boolean,
  points integer,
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

-- Admin: add/subtract a custom number of points (never below zero).
create or replace function public.admin_adjust_game_points(
  p_user_id uuid,
  p_game_key text default 'bingo_perkenalan',
  p_delta integer default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before integer := 0;
  v_after integer := 0;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengubah poin game.' using errcode = '42501';
  end if;
  if p_game_key not in ('bingo_perkenalan') then
    raise exception 'Game tidak dikenal.' using errcode = '22023';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 100000 then
    raise exception 'Jumlah poin harus antara -100000 dan 100000 dan tidak nol.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Pengguna tidak ditemukan.' using errcode = 'P0002';
  end if;

  select points into v_before
  from public.game_scores
  where user_id = p_user_id and game_key = p_game_key;

  insert into public.game_scores as g (user_id, game_key, points)
  values (p_user_id, p_game_key, greatest(0, p_delta))
  on conflict (user_id, game_key) do update set
    points = greatest(0, g.points + p_delta),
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

-- Admin: reset one player's score for one game.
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
  v_before integer := 0;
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

-- Admin: reset every player's score for one game.
create or replace function public.admin_reset_all_game_points(p_game_key text default 'bingo_perkenalan')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mereset poin game.' using errcode = '42501';
  end if;
  if p_game_key not in ('bingo_perkenalan') then
    raise exception 'Game tidak dikenal.' using errcode = '22023';
  end if;

  insert into public.game_point_adjustments (admin_id, user_id, game_key, delta, points_after, reason)
  select auth.uid(), user_id, game_key, -points, 0, 'reset semua oleh admin'
  from public.game_scores
  where game_key = p_game_key and points <> 0;

  update public.game_scores
  set points = 0, correct = 0, bingos = 0, games = 0, updated_at = now()
  where game_key = p_game_key;
  get diagnostics v_count = row_count;

  return jsonb_build_object('reset', v_count);
end;
$$;

revoke all on function public.admin_list_game_scores(text) from public, anon;
revoke all on function public.admin_adjust_game_points(uuid, text, integer, text) from public, anon;
revoke all on function public.admin_reset_game_points(uuid, text) from public, anon;
revoke all on function public.admin_reset_all_game_points(text) from public, anon;
grant execute on function public.admin_list_game_scores(text) to authenticated;
grant execute on function public.admin_adjust_game_points(uuid, text, integer, text) to authenticated;
grant execute on function public.admin_reset_game_points(uuid, text) to authenticated;
grant execute on function public.admin_reset_all_game_points(text) to authenticated;
