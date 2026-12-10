-- Bingo Perkenalan points.
--
-- Points are attached to the logged-in profile, not to a browser. The table is
-- intentionally not readable/writable directly: the app only uses the two
-- security-definer RPCs below, so a player cannot edit someone else's score.
--
-- Run after migration 23.

create table if not exists public.bingo_scores (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  points integer not null default 0,
  correct integer not null default 0,
  bingos integer not null default 0,
  games integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint bingo_scores_nonnegative check (points >= 0 and correct >= 0 and bingos >= 0 and games >= 0)
);

alter table public.bingo_scores enable row level security;

-- RPC-only table: no direct PostgREST access for any client role.
revoke all on public.bingo_scores from public, anon, authenticated;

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

  insert into public.bingo_scores as s (user_id, points, correct, bingos, games)
  values (
    v_user,
    v_award,
    v_delta,
    case when v_bingo then 1 else 0 end,
    case when v_finish then 1 else 0 end
  )
  on conflict (user_id) do update set
    points = s.points + excluded.points,
    correct = s.correct + excluded.correct,
    bingos = s.bingos + excluded.bingos,
    games = s.games + excluded.games,
    updated_at = now()
  returning s.points, s.correct, s.bingos, s.games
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
      b.user_id,
      coalesce(
        nullif(btrim(p.display_name), ''),
        nullif(btrim(p.nickname), ''),
        split_part(p.email, '@', 1),
        'Anggota'
      ) as display_name,
      b.points,
      b.correct,
      b.bingos,
      b.games,
      row_number() over (order by b.points desc, b.updated_at asc) as rank
    from public.bingo_scores b
    join public.profiles p on p.id = b.user_id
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
revoke all on function public.bingo_leaderboard(integer) from public, anon;
grant execute on function public.bingo_award(integer, integer, boolean, boolean) to authenticated;
grant execute on function public.bingo_leaderboard(integer) to authenticated;
