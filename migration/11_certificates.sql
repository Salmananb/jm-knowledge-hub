-- Certificates for per-exam quiz results.
-- Requires migration/9_quiz.sql and migration/10_quiz_upgrade.sql.
--
-- A certificate is issued once per JET number and exam (session or the
-- comprehensive 25-question exam). A better retake updates the score; a lower
-- retake never lowers the certificate score.
--
-- Public verification is a security-definer RPC that exposes only the fields
-- needed to validate a certificate. NK is masked on the public page.

-- 1. Exam display name and participant identity -----------------------------
alter table public.quiz_sessions
  add column if not exists exam_name text;

update public.quiz_sessions
set exam_name = title
where exam_name is null or btrim(exam_name) = '';

alter table public.quiz_credentials
  add column if not exists full_name text,
  add column if not exists employee_number text,
  add column if not exists bidang text;

-- 2. Certificate table -------------------------------------------------------
create sequence if not exists public.quiz_certificate_seq start 1;

create table if not exists public.quiz_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_no text not null unique,
  verify_code text not null unique,
  jet_number text not null references public.quiz_credentials(jet_number) on delete cascade,
  exam_key text not null,
  session_id text references public.quiz_sessions(id) on delete set null,
  exam_name text not null,
  participant_name text not null,
  employee_number text not null,
  bidang text not null,
  score_percent integer not null check (score_percent between 0 and 100),
  predicate text not null check (predicate in ('Cukup', 'Baik', 'Sangat Baik')),
  issued_at timestamptz not null default now(),
  status text not null default 'valid' check (status in ('valid', 'revoked')),
  revoked_at timestamptz,
  revoked_reason text,
  unique (jet_number, exam_key)
);

create index if not exists quiz_certificates_verify_idx
  on public.quiz_certificates (verify_code);

create index if not exists quiz_certificates_jet_idx
  on public.quiz_certificates (jet_number, issued_at desc);

alter table public.quiz_certificates enable row level security;
revoke all on public.quiz_certificates from public, anon, authenticated;
revoke all on sequence public.quiz_certificate_seq from public, anon, authenticated;

comment on table public.quiz_certificates is
  'Per-exam certificates. Public access is only through verify_quiz_certificate().';

-- 3. Issue a certificate -----------------------------------------------------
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

-- 4. Participant certificate list -------------------------------------------
drop function if exists public.get_quiz_certificates(text, text);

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

-- 5. Public verification -----------------------------------------------------
create or replace function public.verify_quiz_certificate(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_code text;
  v_no text;
  v_status text;
  v_name text;
  v_nk text;
  v_bidang text;
  v_exam text;
  v_score integer;
  v_predicate text;
  v_issued timestamptz;
  v_masked text;
begin
  v_code := upper(btrim(coalesce(p_code, '')));
  if v_code = '' then
    return jsonb_build_object('valid', false, 'status', 'not_found');
  end if;
  select c.certificate_no, c.status, c.participant_name,
         c.employee_number, c.bidang, c.exam_name,
         c.score_percent, c.predicate, c.issued_at
    into v_no, v_status, v_name, v_nk, v_bidang, v_exam, v_score, v_predicate, v_issued
  from public.quiz_certificates c
  where c.verify_code = v_code;

  if v_no is null then
    return jsonb_build_object('valid', false, 'status', 'not_found');
  end if;

  v_masked := case
    when char_length(v_nk) > 4 then repeat('*', char_length(v_nk) - 4) || right(v_nk, 4)
    else '****'
  end;

  return jsonb_build_object(
    'valid', v_status = 'valid',
    'status', v_status,
    'certificate_no', v_no,
    'participant_name', v_name,
    'employee_number_masked', v_masked,
    'bidang', v_bidang,
    'exam_name', v_exam,
    'score_percent', v_score,
    'predicate', v_predicate,
    'issued_at', v_issued
  );
end;
$$;

-- 6. Grants ------------------------------------------------------------------
revoke all on function public.issue_quiz_certificate(text, text, text, text, text, text, text) from public;
revoke all on function public.get_quiz_certificates(text, text) from public;
revoke all on function public.verify_quiz_certificate(text) from public;

grant execute on function public.issue_quiz_certificate(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.get_quiz_certificates(text, text) to anon, authenticated;
grant execute on function public.verify_quiz_certificate(text) to anon, authenticated;
