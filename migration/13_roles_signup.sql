-- JM Knowledge Hub - public signup with admin approval, roles, and RLS.
--
-- Roles:
--   owner      : full control, can appoint admins, cannot be modified by admins
--   admin      : approve/reject signups, manage maintainer/viewer roles,
--                analytics, and all content
--   maintainer : read + edit content and quiz
--   viewer     : read + take quizzes; no edits
--
-- Status:
--   pending    : signed up, waiting for approval; no hub data access
--   approved   : access according to role
--   rejected   : no access
--
-- Public signup is enabled in Supabase Auth. The database creates a pending
-- profile. RLS and RPC guards block every data path until an admin approves.
--
-- Run this after migrations 1-12.

-- 1. Profile columns and roles ----------------------------------------------
alter table public.profiles
  add column if not exists status text not null default 'pending',
  add column if not exists active boolean not null default true;

alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check check (status in ('pending','approved','rejected'));

alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'maintainer' where role = 'editor';
alter table public.profiles
  add constraint profiles_role_check check (role in ('owner','admin','maintainer','viewer'));

-- Existing accounts were already using the hub before approval existed. Backfill
-- them exactly once; a re-run must never auto-approve newly signed-up users.
create table if not exists public.jm_flags (
  name text primary key,
  created_at timestamptz not null default now()
);
revoke all on public.jm_flags from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from public.jm_flags where name = 'roles_signup_backfill') then
    update public.profiles
       set status = 'approved',
           active = true
     where status = 'pending';
    insert into public.jm_flags(name) values ('roles_signup_backfill');
  end if;
end;
$$;

update public.profiles
   set role = 'owner', status = 'approved', active = true
 where lower(coalesce(email, '')) = 'pepsimanps4@gmail.com';

-- Remove the old passphrase-era allowlist trigger if a previous attempt
-- created it. New signups are allowed but start as pending.
drop trigger if exists enforce_allowed_signup on auth.users;
drop function if exists public.enforce_allowed_signup();
drop table if exists public.allowed_emails;

-- 2. New signup trigger ------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles(id, email, role, status, display_name)
  values (
    new.id,
    new.email,
    case when lower(new.email) = 'pepsimanps4@gmail.com' then 'owner' else 'viewer' end,
    case when lower(new.email) = 'pepsimanps4@gmail.com' then 'approved' else 'pending' end,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(profiles.display_name, excluded.display_name);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Access predicates -------------------------------------------------------
create or replace function public.can_access_hub()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.active
  );
$$;

create or replace function public.is_hub_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.active
      and p.role in ('owner','admin','maintainer')
  );
$$;

create or replace function public.is_hub_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.active
      and p.role in ('owner','admin')
  );
$$;

create or replace function public.is_hub_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.active
      and p.role = 'owner'
  );
$$;

create or replace function public.assert_hub_member()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_access_hub() then
    raise exception 'Akun belum disetujui admin.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.assert_hub_editor()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_editor() then
    raise exception 'Akun ini tidak punya izin edit.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.can_access_hub() from public, anon;
revoke all on function public.is_hub_editor() from public, anon;
revoke all on function public.is_hub_admin() from public, anon;
revoke all on function public.is_hub_owner() from public, anon;
revoke all on function public.assert_hub_member() from public, anon, authenticated;
revoke all on function public.assert_hub_editor() from public, anon, authenticated;

grant execute on function public.can_access_hub() to authenticated;
grant execute on function public.is_hub_editor() to authenticated;
grant execute on function public.is_hub_admin() to authenticated;
grant execute on function public.is_hub_owner() to authenticated;

-- 4. Profiles RLS ------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- 5. Knowledge content RLS ---------------------------------------------------
alter table public.hub_state enable row level security;

drop policy if exists "hub_state_read" on public.hub_state;
drop policy if exists "hub_state_insert" on public.hub_state;
drop policy if exists "hub_state_update" on public.hub_state;

create policy "hub_state_read"
  on public.hub_state for select
  to authenticated
  using (public.can_access_hub());

create policy "hub_state_insert"
  on public.hub_state for insert
  to authenticated
  with check (public.is_hub_editor());

create policy "hub_state_update"
  on public.hub_state for update
  to authenticated
  using (public.is_hub_editor())
  with check (public.is_hub_editor());

revoke all on public.hub_state from anon;
grant select, insert, update on public.hub_state to authenticated;

-- 6. Admin user-management RPCs ---------------------------------------------
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  display_name text,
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
    select p.id, p.email, p.display_name, p.role, p.status, p.active, p.created_at
    from public.profiles p
    order by
      case p.status when 'pending' then 0 when 'approved' then 1 else 2 end,
      p.created_at desc;
end;
$$;

create or replace function public.admin_update_user(
  p_user_id uuid,
  p_status text default null,
  p_role text default null,
  p_active boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller public.profiles%rowtype;
  v_target public.profiles%rowtype;
begin
  select * into v_caller from public.profiles where id = auth.uid();
  if not found or v_caller.status <> 'approved' or not v_caller.active
     or v_caller.role not in ('owner','admin') then
    raise exception 'Hanya admin yang dapat mengubah pengguna.' using errcode = '42501';
  end if;

  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Pengguna tidak ditemukan.';
  end if;

  if p_user_id = auth.uid() and (p_role is not null or p_status is not null or p_active is not null) then
    raise exception 'Tidak dapat mengubah role/status akun sendiri.' using errcode = '42501';
  end if;

  if v_target.role = 'owner' and v_caller.role <> 'owner' then
    raise exception 'Admin tidak dapat mengubah akun owner.' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('pending','approved','rejected') then
    raise exception 'Status tidak valid.';
  end if;
  if p_role is not null and p_role not in ('owner','admin','maintainer','viewer') then
    raise exception 'Role tidak valid.';
  end if;

  if v_caller.role = 'admin' then
    if v_target.role in ('owner','admin') then
      raise exception 'Admin tidak dapat mengubah admin lain atau owner.' using errcode = '42501';
    end if;
    if p_role in ('owner','admin') then
      raise exception 'Hanya owner yang dapat memberikan role admin/owner.' using errcode = '42501';
    end if;
  end if;

  update public.profiles
     set status = coalesce(p_status, status),
         role = coalesce(p_role, role),
         active = coalesce(p_active, active)
   where id = p_user_id
   returning * into v_target;

  return jsonb_build_object(
    'id', v_target.id,
    'email', v_target.email,
    'role', v_target.role,
    'status', v_target.status,
    'active', v_target.active
  );
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_update_user(uuid, text, text, boolean) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_update_user(uuid, text, text, boolean) to authenticated;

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
  perform public.assert_hub_member();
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
  perform public.assert_hub_member();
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
  perform public.assert_hub_member();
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
  perform public.assert_hub_editor();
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
  perform public.assert_hub_editor();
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
  perform public.assert_hub_member();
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
  perform public.assert_hub_editor();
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

create or replace function public.issue_quiz_certificate(
  p_jet_number text,
  p_password text,
  p_session_id text,
  p_full_name text,
  p_employee_number text,
  p_bidang text,
  p_exam_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
  v_name text;
  v_nk text;
  v_bidang text;
  v_score integer;
  v_predicate text;
  v_title text;
  v_exam text;
  v_cert_no text;
  v_code text;
  v_issued timestamptz;
  v_status text;
begin
  perform public.assert_hub_member();
  v_jet := upper(btrim(coalesce(p_jet_number, '')));
  if v_jet !~ '^[A-Z0-9-]{3,32}$' then
    raise exception 'Nomor JET harus 3–32 karakter (huruf, angka, atau tanda hubung).';
  end if;
  if p_password is null or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;
  if p_session_id is not null and not exists (
    select 1 from public.quiz_sessions s where s.id = p_session_id
  ) then
    raise exception 'Sesi ujian tidak ditemukan.';
  end if;

  v_name := btrim(coalesce(p_full_name, ''));
  v_nk := upper(btrim(coalesce(p_employee_number, '')));
  v_bidang := btrim(coalesce(p_bidang, ''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Nama lengkap untuk sertifikat harus 2–120 karakter.';
  end if;
  if v_nk !~ '^[A-Z0-9./-]{2,32}$' then
    raise exception 'NK harus 2–32 karakter (huruf, angka, titik, garis miring, atau tanda hubung).';
  end if;
  if char_length(v_bidang) < 2 or char_length(v_bidang) > 100 then
    raise exception 'Bidang harus 2–100 karakter.';
  end if;

  select c.password_hash into v_hash
  from public.quiz_credentials c
  where c.jet_number = v_jet
  for update;
  if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
    raise exception 'Nomor JET atau password riwayat tidak cocok.';
  end if;

  select max(a.score_percent) into v_score
  from public.quiz_attempts a
  where a.jet_number = v_jet
    and a.session_id is not distinct from p_session_id;
  if v_score is null then
    raise exception 'Belum ada hasil ujian untuk sertifikat ini. Kerjakan ujian terlebih dahulu.';
  end if;
  if v_score < 75 then
    raise exception 'Nilai minimal untuk sertifikat adalah 75. Nilai terbaik saat ini %', v_score;
  end if;

  if p_session_id is null then
    v_title := 'Ujian Komprehensif JET Roadster 2026';
  else
    select coalesce(nullif(btrim(s.exam_name), ''), s.title)
      into v_title
    from public.quiz_sessions s
    where s.id = p_session_id;
  end if;
  if v_title is null then
    raise exception 'Nama ujian tidak ditemukan.';
  end if;
  v_exam := coalesce(nullif(btrim(p_exam_name), ''),
    case when v_title not ilike 'Ujian%' then 'Ujian ' || v_title else v_title end);
  v_predicate := case
    when v_score >= 90 then 'Sangat Baik'
    when v_score >= 80 then 'Baik'
    else 'Cukup'
  end;

  update public.quiz_credentials
  set full_name = v_name,
      employee_number = v_nk,
      bidang = v_bidang
  where jet_number = v_jet;

  v_cert_no := 'JM-KH/' || to_char(current_date, 'YYYY') || '/' ||
                upper(coalesce(p_session_id, 'ALL')) || '/' ||
                lpad(nextval('public.quiz_certificate_seq')::text, 4, '0');
  v_code := upper(encode(gen_random_bytes(8), 'hex'));

  insert into public.quiz_certificates (
    certificate_no, verify_code, jet_number, exam_key, session_id,
    exam_name, participant_name, employee_number, bidang,
    score_percent, predicate
  )
  values (
    v_cert_no, v_code, v_jet, coalesce(p_session_id, 'ALL'), p_session_id,
    v_exam, v_name, v_nk, v_bidang,
    v_score, v_predicate
  )
  on conflict (jet_number, exam_key) do update set
    exam_name = excluded.exam_name,
    participant_name = excluded.participant_name,
    employee_number = excluded.employee_number,
    bidang = excluded.bidang,
    score_percent = greatest(quiz_certificates.score_percent, excluded.score_percent),
    predicate = case
      when excluded.score_percent > quiz_certificates.score_percent
        then excluded.predicate
      else quiz_certificates.predicate
    end,
    issued_at = case
      when excluded.score_percent > quiz_certificates.score_percent
        then now()
      else quiz_certificates.issued_at
    end,
    status = 'valid',
    revoked_at = null,
    revoked_reason = null
  returning certificate_no, verify_code, exam_name, participant_name,
            employee_number, bidang, score_percent, predicate, issued_at, status
  into v_cert_no, v_code, v_exam, v_name, v_nk, v_bidang, v_score, v_predicate, v_issued, v_status;

  return jsonb_build_object(
    'certificate_no', v_cert_no,
    'verify_code', v_code,
    'exam_name', v_exam,
    'participant_name', v_name,
    'employee_number', v_nk,
    'bidang', v_bidang,
    'score_percent', v_score,
    'predicate', v_predicate,
    'issued_at', v_issued,
    'status', v_status
  );
end;
$$;

create or replace function public.get_quiz_certificates(
  p_jet_number text,
  p_password text
)
returns table (
  certificate_no text,
  verify_code text,
  exam_name text,
  session_id text,
  participant_name text,
  employee_number text,
  bidang text,
  score_percent integer,
  predicate text,
  issued_at timestamptz,
  status text
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
begin
  perform public.assert_hub_member();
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
  select c.certificate_no, c.verify_code, c.exam_name, c.session_id,
         c.participant_name, c.employee_number, c.bidang,
         c.score_percent, c.predicate, c.issued_at, c.status
  from public.quiz_certificates c
  where c.jet_number = v_jet
  order by c.issued_at desc;
end;
$$;

create or replace function public.get_quiz_certificate_candidates(
  p_jet_number text,
  p_password text
)
returns table (
  exam_key text,
  session_id text,
  exam_name text,
  score_percent integer,
  predicate text
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jet text;
  v_hash text;
begin
  perform public.assert_hub_member();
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
  with best as (
    select coalesce(a.session_id, 'ALL') as exam_key,
           a.session_id,
           max(a.score_percent)::integer as score_percent
    from public.quiz_attempts a
    where a.jet_number = v_jet
    group by coalesce(a.session_id, 'ALL'), a.session_id
  ),
  eligible as (
    select b.exam_key, b.session_id, b.score_percent,
           case
             when b.session_id is null then 'Ujian Komprehensif JET Roadster 2026'
             else coalesce(nullif(btrim(s.exam_name), ''), s.title)
           end as exam_name
    from best b
    left join public.quiz_sessions s on s.id = b.session_id
    where b.score_percent >= 75
      and not exists (
        select 1 from public.quiz_certificates c
        where c.jet_number = v_jet and c.exam_key = b.exam_key
      )
  )
  select e.exam_key, e.session_id,
         case when e.exam_name not ilike 'Ujian%' then 'Ujian ' || e.exam_name else e.exam_name end,
         e.score_percent,
         case
           when e.score_percent >= 90 then 'Sangat Baik'
           when e.score_percent >= 80 then 'Baik'
           else 'Cukup'
         end
  from eligible e
  order by e.score_percent desc, e.exam_name;
end;
$$;

create or replace function public.list_quiz_distractors(p_session_id text)
returns table (id text, distractors text[])
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_hub_editor();
  return query
    select q.id, q.distractors
    from public.quiz_questions q
    where q.session_id = p_session_id
    order by q.created_at, q.id;
end;
$$;


-- 7. Quiz RPC guards ---------------------------------------------------------
-- Drop the old ungated 7-argument editor RPC; the app uses the 8-argument
-- version with curated distractors.
drop function if exists public.save_quiz_question(text, text, text, text, text, text, boolean);

-- The function bodies above now call assert_hub_member() or assert_hub_editor().
-- Revoke anonymous access; only signed-in accounts can even reach the guard.
revoke execute on function public.get_quiz_questions(text) from anon;
revoke execute on function public.check_quiz_answer(text, text) from anon;
revoke execute on function public.save_quiz_attempt(text, text, text, jsonb) from anon;
revoke execute on function public.get_quiz_results(text, text) from anon;
revoke execute on function public.list_quiz_editor_questions(text) from anon;
revoke execute on function public.save_quiz_question(text, text, text, text, text, text, boolean, text[]) from anon;
revoke execute on function public.delete_quiz_question(text) from anon;
revoke execute on function public.list_quiz_distractors(text) from anon;
revoke execute on function public.issue_quiz_certificate(text, text, text, text, text, text, text) from anon;
revoke execute on function public.get_quiz_certificates(text, text) from anon;
revoke execute on function public.get_quiz_certificate_candidates(text, text) from anon;
revoke all on function public.check_quiz_answers(jsonb) from public, anon, authenticated;

grant execute on function public.get_quiz_questions(text) to authenticated;
grant execute on function public.check_quiz_answer(text, text) to authenticated;
grant execute on function public.save_quiz_attempt(text, text, text, jsonb) to authenticated;
grant execute on function public.get_quiz_results(text, text) to authenticated;
grant execute on function public.list_quiz_editor_questions(text) to authenticated;
grant execute on function public.save_quiz_question(text, text, text, text, text, text, boolean, text[]) to authenticated;
grant execute on function public.delete_quiz_question(text) to authenticated;
grant execute on function public.list_quiz_distractors(text) to authenticated;
grant execute on function public.issue_quiz_certificate(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.get_quiz_certificates(text, text) to authenticated;
grant execute on function public.get_quiz_certificate_candidates(text, text) to authenticated;

-- Public certificate verification stays available for QR checks.
grant execute on function public.verify_quiz_certificate(text) to anon, authenticated;

-- 8. Analytics ---------------------------------------------------------------
revoke all on public.hub_visits from public, anon, authenticated;
revoke all on public.hub_presence from public, anon, authenticated;
revoke select on public.hub_stats from anon, authenticated;
revoke select on public.hub_recent from anon, authenticated;

drop function if exists public.log_visit(text, text, text, text, text, text, text, text, text);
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
  insert into public.hub_visits(visitor_id, session_id, ip, ua, path, referrer, lang, tz, screen)
  values (p_visitor_id, p_session_id, p_ip, p_ua, p_path, p_referrer, p_lang, p_tz, p_screen);
end;
$$;

drop function if exists public.touch_presence(text, text, text, text, text, text, text, text);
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
  insert into public.hub_presence(visitor_id, session_id, ip, ua, path, lang, tz, screen, last_seen)
  values (p_visitor_id, p_session_id, p_ip, p_ua, p_path, p_lang, p_tz, p_screen, now())
  on conflict (visitor_id) do update
    set session_id = excluded.session_id,
        ip = excluded.ip,
        ua = excluded.ua,
        path = excluded.path,
        lang = excluded.lang,
        tz = excluded.tz,
        screen = excluded.screen,
        last_seen = now();
end;
$$;

create or replace function public.get_hub_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat analitik.' using errcode = '42501';
  end if;
  return (select to_jsonb(s) from public.hub_stats s limit 1);
end;
$$;

create or replace function public.get_hub_recent()
returns setof public.hub_recent
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat melihat analitik.' using errcode = '42501';
  end if;
  return query select * from public.hub_recent;
end;
$$;

revoke all on function public.log_visit(text, text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.touch_presence(text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.get_hub_stats() from public, anon;
revoke all on function public.get_hub_recent() from public, anon;
grant execute on function public.log_visit(text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.touch_presence(text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.get_hub_stats() to authenticated;
grant execute on function public.get_hub_recent() to authenticated;
