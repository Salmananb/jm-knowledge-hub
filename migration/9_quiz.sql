-- Quiz bank for JM Knowledge Hub.
-- Run in Supabase SQL Editor after creating the project.
-- The overall quiz selects one random question per learning session (25 total).
-- A session quiz selects 10 random questions from that session's question bank.
--
-- Question and session seeds live only in Supabase. SECURITY: if you edit this
-- file, re-apply migration/13_roles_signup.sql (or a newer security migration)
-- afterwards so anon grants and ungated RPCs do not come back.

create table if not exists public.quiz_sessions (
  id text primary key,
  title text not null,
  day smallint not null check (day between 1 and 5),
  session_number smallint not null check (session_number > 0)
);

create table if not exists public.quiz_questions (
  id text primary key,
  session_id text not null references public.quiz_sessions(id) on delete cascade,
  question text not null,
  correct_answer text not null,
  explanation text not null,
  source_ref text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists quiz_questions_session_active_idx
  on public.quiz_questions (session_id)
  where active;

alter table public.quiz_sessions enable row level security;
alter table public.quiz_questions enable row level security;

revoke all on public.quiz_sessions from public, anon, authenticated;
revoke all on public.quiz_questions from public, anon, authenticated;

-- Quiz session titles were moved to Supabase only.

-- Each answer is stored separately from distractors. The RPC builds four
-- randomized choices from distinct answers in the same session's bank.
-- Question seeds were moved to Supabase only. This migration keeps the schema,
-- functions, and grants; no question text or answer keys live in the repo.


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
    where q.active
      and (p_session_id is null or q.session_id = p_session_id)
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
      select jsonb_agg(shuffled.choice order by random())
      from (
        select choice
        from (
          select p.correct_answer as choice
          union
          select d.answer as choice
          from (
            select distinct_answers.answer
            from (
              select distinct q.correct_answer as answer
              from public.quiz_questions q
              where q.active
                and q.session_id = p.session_id
                and q.id <> p.id
                and q.correct_answer <> p.correct_answer
            ) distinct_answers
            order by random()
            limit 3
          ) d
        ) choices
      ) shuffled
    ) as options,
    p.source_ref
  from picked p
  join public.quiz_sessions s on s.id = p.session_id;
end;
$$;

create or replace function public.check_quiz_answers(p_answers jsonb)
returns table (
  question_id text,
  is_correct boolean,
  correct_answer text,
  explanation text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Jawaban harus dikirim sebagai array JSON.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where jsonb_typeof(a.item) <> 'object'
       or a.item ->> 'question_id' is null
       or a.item ->> 'selected_answer' is null
  ) then
    raise exception 'Setiap jawaban harus memiliki question_id dan selected_answer.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where not exists (
      select 1 from public.quiz_questions q
      where q.id = a.item ->> 'question_id' and q.active
    )
  ) then
    raise exception 'Jawaban berisi question_id yang tidak dikenal atau tidak aktif.';
  end if;

  return query
  select q.id,
    lower(btrim(a.item ->> 'selected_answer')) = lower(btrim(q.correct_answer)),
    q.correct_answer,
    q.explanation
  from jsonb_array_elements(p_answers) as a(item)
  join public.quiz_questions q
    on q.id = a.item ->> 'question_id'
   and q.active;
end;
$$;

revoke all on function public.get_quiz_questions(text) from public;
revoke all on function public.check_quiz_answers(jsonb) from public, anon, authenticated;
grant execute on function public.get_quiz_questions(text) to anon, authenticated;

comment on table public.quiz_questions is
  'Question bank for the 25 Jasa Marga Knowledge Hub learning sessions; options are assembled by get_quiz_questions.';

-- Attempt records use a separate password from the JET number. Passwords are
-- stored as bcrypt hashes and all access is through scoped security-definer RPCs.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.quiz_credentials (
  jet_number text primary key,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  jet_number text not null references public.quiz_credentials(jet_number) on delete cascade,
  session_id text references public.quiz_sessions(id) on delete set null,
  session_title text not null,
  correct_count integer not null check (correct_count >= 0),
  total_count integer not null check (total_count > 0),
  score_percent integer not null check (score_percent between 0 and 100),
  details jsonb not null check (jsonb_typeof(details) = 'array'),
  created_at timestamptz not null default now()
);

create index if not exists quiz_attempts_jet_created_idx
  on public.quiz_attempts (jet_number, created_at desc);

alter table public.quiz_credentials enable row level security;
alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_credentials, public.quiz_attempts from public, anon, authenticated;

create or replace function public.save_quiz_attempt(
  p_jet_number text,
  p_password text,
  p_session_id text,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
  v_expected integer;
  v_count integer;
  v_distinct integer;
  v_correct integer;
  v_title text;
  v_details jsonb;
  v_attempt_id uuid;
begin
  v_jet := upper(btrim(coalesce(p_jet_number, '')));
  if v_jet !~ '^[A-Z0-9-]{3,32}$' then
    raise exception 'Nomor JET harus 3–32 karakter (huruf, angka, atau tanda hubung).';
  end if;
  if p_password is null or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    raise exception 'Password riwayat harus 10–72 karakter.';
  end if;
  if p_session_id is not null and not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Sesi quiz tidak ditemukan.';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Jawaban harus dikirim sebagai array JSON.';
  end if;

  v_expected := case when p_session_id is null then 25 else 10 end;
  if jsonb_array_length(p_answers) <> v_expected or exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    where jsonb_typeof(a.item) <> 'object'
       or a.item ->> 'question_id' is null
       or a.item ->> 'selected_answer' is null
  ) then
    raise exception 'Jumlah atau format jawaban quiz tidak valid.';
  end if;

  select count(*), count(distinct a.item ->> 'question_id')
    into v_count, v_distinct
  from jsonb_array_elements(p_answers) as a(item);
  if v_count <> v_expected or v_distinct <> v_expected then
    raise exception 'Setiap soal quiz harus dijawab tepat satu kali.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_answers) as a(item)
    left join public.quiz_questions q
      on q.id = a.item ->> 'question_id'
    where q.id is null
       or not q.active
       or (p_session_id is not null and q.session_id <> p_session_id)
  ) then
    raise exception 'Jawaban berisi soal yang tidak aktif atau bukan bagian sesi ini.';
  end if;
  if p_session_id is null and (
    select count(distinct q.session_id)
    from jsonb_array_elements(p_answers) as a(item)
    join public.quiz_questions q on q.id = a.item ->> 'question_id'
  ) <> 25 then
    raise exception 'Quiz keseluruhan harus berisi satu soal dari setiap sesi.';
  end if;

  insert into public.quiz_credentials (jet_number, password_hash)
  values (v_jet, crypt(p_password, gen_salt('bf', 12)))
  on conflict (jet_number) do nothing;

  select c.password_hash into v_hash
  from public.quiz_credentials c
  where c.jet_number = v_jet
  for update;
  if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;

  v_title := case
    when p_session_id is null then 'Semua sesi'
    else (select s.title from public.quiz_sessions s where s.id = p_session_id)
  end;
  with submitted as (
    select a.item ->> 'question_id' as question_id,
           a.item ->> 'selected_answer' as selected_answer
    from jsonb_array_elements(p_answers) as a(item)
  ),
  graded as (
    select q.id, q.question, q.correct_answer, q.explanation,
           submitted.selected_answer,
           lower(btrim(submitted.selected_answer)) = lower(btrim(q.correct_answer)) as is_correct
    from submitted
    join public.quiz_questions q on q.id = submitted.question_id
  )
  select (count(*) filter (where g.is_correct))::integer,
         jsonb_agg(jsonb_build_object(
           'question_id', g.id,
           'question', g.question,
           'selected_answer', g.selected_answer,
           'correct_answer', g.correct_answer,
           'is_correct', g.is_correct,
           'explanation', g.explanation
         ) order by g.id)
    into v_correct, v_details
  from graded g;

  insert into public.quiz_attempts (
    jet_number, session_id, session_title, correct_count, total_count,
    score_percent, details
  )
  values (
    v_jet, p_session_id, v_title, v_correct, v_expected,
    round(v_correct * 100.0 / v_expected)::integer, v_details
  )
  returning id into v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'session_title', v_title,
    'correct_count', v_correct,
    'total_count', v_expected,
    'score_percent', round(v_correct * 100.0 / v_expected)::integer,
    'details', v_details
  );
end;
$$;

create or replace function public.get_quiz_results(
  p_jet_number text,
  p_password text
)
returns table (
  id uuid,
  session_title text,
  correct_count integer,
  total_count integer,
  score_percent integer,
  details jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
begin
  v_jet := upper(btrim(coalesce(p_jet_number, '')));
  if v_jet !~ '^[A-Z0-9-]{3,32}$' or p_password is null
     or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;
  select c.password_hash into v_hash
  from public.quiz_credentials c
  where c.jet_number = v_jet;
  if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;

  return query
  select a.id, a.session_title, a.correct_count, a.total_count,
         a.score_percent, a.details, a.created_at
  from public.quiz_attempts a
  where a.jet_number = v_jet
  order by a.created_at desc, a.id desc;
end;
$$;

create or replace function public.list_quiz_editor_questions(p_session_id text)
returns table (
  id text,
  session_id text,
  question text,
  correct_answer text,
  explanation text,
  source_ref text,
  active boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id is null or not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Pilih sesi quiz yang valid.';
  end if;
  return query
  select q.id, q.session_id, q.question, q.correct_answer,
         q.explanation, q.source_ref, q.active
  from public.quiz_questions q
  where q.session_id = p_session_id
  order by q.created_at, q.id;
end;
$$;

create or replace function public.save_quiz_question(
  p_id text,
  p_session_id text,
  p_question text,
  p_correct_answer text,
  p_explanation text,
  p_source_ref text,
  p_active boolean
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_session text := btrim(coalesce(p_session_id, ''));
  v_old_session text;
  v_old_active boolean;
  v_active_count integer;
  v_answer_count integer;
begin
  -- Serialize edits so concurrent writes cannot bypass the per-session minimums.
  perform pg_advisory_xact_lock(73510428);
  if not exists (select 1 from public.quiz_sessions s where s.id = v_session) then
    raise exception 'Pilih sesi quiz yang valid.';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 10 and 600
     or p_correct_answer is null or char_length(btrim(p_correct_answer)) not between 1 and 500
     or p_explanation is null or char_length(btrim(p_explanation)) not between 1 and 2000
     or p_source_ref is null or char_length(btrim(p_source_ref)) not between 1 and 300 then
    raise exception 'Pertanyaan, jawaban, penjelasan, atau referensi tidak valid.';
  end if;

  if p_id is null or btrim(p_id) = '' then
    v_id := v_session || '-q-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    insert into public.quiz_questions (
      id, session_id, question, correct_answer, explanation, source_ref, active
    ) values (
      v_id, v_session, btrim(p_question), btrim(p_correct_answer),
      btrim(p_explanation), btrim(p_source_ref), coalesce(p_active, true)
    );
    return v_id;
  end if;

  select q.session_id, q.active into v_old_session, v_old_active
  from public.quiz_questions q
  where q.id = p_id
  for update;
  if not found then
    raise exception 'Soal tidak ditemukan.';
  end if;
  update public.quiz_questions
  set session_id = v_session,
      question = btrim(p_question),
      correct_answer = btrim(p_correct_answer),
      explanation = btrim(p_explanation),
      source_ref = btrim(p_source_ref),
      active = coalesce(p_active, true)
  where id = p_id;
  v_id := p_id;

  if v_old_active then
    select count(*), count(distinct q.correct_answer)
      into v_active_count, v_answer_count
    from public.quiz_questions q
    where q.session_id = v_old_session and q.active;
    if v_active_count < 10 or v_answer_count < 4 then
      raise exception 'Setiap sesi harus menyisakan 10 soal aktif dan 4 jawaban benar yang berbeda.';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_quiz_question(p_id text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session text;
  v_active boolean;
  v_active_count integer;
  v_answer_count integer;
begin
  -- Use the same lock as save_quiz_question to preserve the question minimums.
  perform pg_advisory_xact_lock(73510428);
  select q.session_id, q.active into v_session, v_active
  from public.quiz_questions q
  where q.id = p_id
  for update;
  if not found then
    raise exception 'Soal tidak ditemukan.';
  end if;
  delete from public.quiz_questions where id = p_id;
  if v_active then
    select count(*), count(distinct q.correct_answer)
      into v_active_count, v_answer_count
    from public.quiz_questions q
    where q.session_id = v_session and q.active;
    if v_active_count < 10 or v_answer_count < 4 then
      raise exception 'Setiap sesi harus menyisakan 10 soal aktif dan 4 jawaban benar yang berbeda.';
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.save_quiz_attempt(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.get_quiz_results(text, text) from public, anon, authenticated;
revoke all on function public.list_quiz_editor_questions(text) from public, anon, authenticated;
revoke all on function public.save_quiz_question(text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.delete_quiz_question(text) from public, anon, authenticated;
grant execute on function public.save_quiz_attempt(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.get_quiz_results(text, text) to anon, authenticated;
grant execute on function public.list_quiz_editor_questions(text) to anon, authenticated;
grant execute on function public.save_quiz_question(text, text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.delete_quiz_question(text) to anon, authenticated;
