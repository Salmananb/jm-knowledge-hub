-- Quiz upgrade: curated distractors, the Office session, per-question practice checks,
-- and editor support for distractors. Additive and safe to run again.
-- Depends on 9_quiz.sql.
-- Question/session seeds live only in Supabase.
-- SECURITY: if you edit this file, re-apply migration/13_roles_signup.sql (or a
-- newer security migration) afterwards so anon grants and ungated RPCs do not
-- come back.

-- 1. Office session (day 6). It has its own quiz and stays out of the 25-question one.
alter table public.quiz_sessions drop constraint if exists quiz_sessions_day_check;
alter table public.quiz_sessions add constraint quiz_sessions_day_check check (day between 1 and 6);

-- Session and question seeds were moved to Supabase only.

-- 2. Curated wrong answers.
alter table public.quiz_questions add column if not exists distractors text[];

-- Distractors were written for one correct answer. Changing it without new distractors
-- (the seven-argument editor RPC) clears them, and the quiz falls back for that question.
create or replace function public.quiz_clear_stale_distractors()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if lower(btrim(new.correct_answer)) <> lower(btrim(old.correct_answer))
     and new.distractors is not distinct from old.distractors then
    new.distractors := null;
  end if;
  return new;
end;
$$;
revoke all on function public.quiz_clear_stale_distractors() from public, anon, authenticated;
drop trigger if exists quiz_clear_stale_distractors on public.quiz_questions;
create trigger quiz_clear_stale_distractors
  before update of correct_answer on public.quiz_questions
  for each row execute function public.quiz_clear_stale_distractors();

-- 3. Same signature as before. Uses three curated distractors and falls back to other
--    correct answers of the session when a question has fewer.
create or replace function public.get_quiz_questions(p_session_id text default null)
returns table (
  question_id text,
  session_id text,
  session_title text,
  question text,
  options jsonb,
  source_ref text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id is not null and not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Sesi kuis tidak ditemukan: %', p_session_id;
  end if;

  return query
  with ranked as (
    select q.*,
      row_number() over (partition by q.session_id order by random()) as session_rank
    from public.quiz_questions q
    join public.quiz_sessions s on s.id = q.session_id
    where q.active
      and (case when p_session_id is null then s.day <= 5 else q.session_id = p_session_id end)
  ),
  picked as (
    select r.*
    from ranked r
    where (p_session_id is null and r.session_rank = 1)
       or (p_session_id is not null and r.session_rank <= 10)
    order by random()
    limit case when p_session_id is null then 25 else 10 end
  )
  select p.id, p.session_id, s.title, p.question,
    (
      select jsonb_agg(o.choice order by random())
      from (
        select p.correct_answer as choice
        union all
        (
          select w.choice
          from (
            select distinct on (lower(btrim(c.choice))) c.choice, c.priority
            from (
              select btrim(d.value) as choice, 0 as priority
              from unnest(p.distractors) as d(value)
              union all
              select other.correct_answer, 1
              from public.quiz_questions other
              where other.active and other.session_id = p.session_id and other.id <> p.id
            ) c
            where btrim(c.choice) <> ''
              and lower(btrim(c.choice)) <> lower(btrim(p.correct_answer))
            order by lower(btrim(c.choice)), c.priority
          ) w
          order by w.priority, random()
          limit 3
        )
      ) o
    ) as options,
    p.source_ref
  from picked p
  join public.quiz_sessions s on s.id = p.session_id;
end;
$$;

-- 4. Practice mode: grade one answer and store nothing. The public editor RPC already
--    exposes answer keys, so this reveals nothing new.
create or replace function public.check_quiz_answer(p_question_id text, p_answer text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_question public.quiz_questions%rowtype;
begin
  if p_answer is null then
    raise exception 'Pilih jawaban lebih dulu.';
  end if;
  select * into v_question
  from public.quiz_questions q
  where q.id = p_question_id and q.active;
  if not found then
    raise exception 'Soal tidak ditemukan atau tidak aktif.';
  end if;
  return jsonb_build_object(
    'question_id', v_question.id,
    'is_correct', lower(btrim(p_answer)) = lower(btrim(v_question.correct_answer)),
    'correct_answer', v_question.correct_answer,
    'explanation', v_question.explanation,
    'source_ref', v_question.source_ref
  );
end;
$$;

-- 5. Editor. A second signature with distractors; the seven-argument one is unchanged.
--    p_distractors has no default, so PostgREST can tell the two apart.
create or replace function public.save_quiz_question(
  p_id text,
  p_session_id text,
  p_question text,
  p_correct_answer text,
  p_explanation text,
  p_source_ref text,
  p_active boolean,
  p_distractors text[]
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_list text[];
begin
  select array_agg(btrim(u.value) order by u.position) into v_list
  from unnest(p_distractors) with ordinality as u(value, position)
  where btrim(coalesce(u.value, '')) <> '';

  if v_list is not null and (
    cardinality(v_list) not between 3 and 6
    or exists (
      select 1 from unnest(v_list) as d(value)
      where char_length(d.value) > 500
         or lower(d.value) = lower(btrim(coalesce(p_correct_answer, '')))
    )
    or (select count(distinct lower(d.value)) from unnest(v_list) as d(value)) <> cardinality(v_list)
  ) then
    raise exception 'Isi 3–6 pengecoh yang berbeda satu sama lain dan dari jawaban benar, atau kosongkan semua.';
  end if;

  v_id := public.save_quiz_question(
    p_id, p_session_id, p_question, p_correct_answer, p_explanation, p_source_ref, p_active
  );
  update public.quiz_questions q set distractors = v_list where q.id = v_id;
  return v_id;
end;
$$;

create or replace function public.list_quiz_distractors(p_session_id text)
returns table (id text, distractors text[])
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.id, q.distractors
  from public.quiz_questions q
  where q.session_id = p_session_id
  order by q.created_at, q.id;
$$;

revoke all on function public.get_quiz_questions(text) from public;
revoke all on function public.check_quiz_answer(text, text) from public, anon, authenticated;
revoke all on function public.save_quiz_question(text, text, text, text, text, text, boolean, text[]) from public, anon, authenticated;
revoke all on function public.list_quiz_distractors(text) from public, anon, authenticated;
grant execute on function public.get_quiz_questions(text) to anon, authenticated;
grant execute on function public.check_quiz_answer(text, text) to anon, authenticated;
grant execute on function public.save_quiz_question(text, text, text, text, text, text, boolean, text[]) to anon, authenticated;
grant execute on function public.list_quiz_distractors(text) to anon, authenticated;

-- New scenario questions (module chapters) and the Office session. Existing ids are left
-- untouched so edits made through the public editor survive a rerun.
-- Question/distractor seeds were moved to Supabase only.
