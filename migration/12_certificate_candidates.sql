-- Certificate candidates: exams that reached KKM 75 but do not have a
-- certificate yet. This repairs attempts made before the certificate form was
-- available and lets participants issue a certificate after the exam.
-- Depends on migration/11_certificates.sql.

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

revoke all on function public.get_quiz_certificate_candidates(text, text) from public;
grant execute on function public.get_quiz_certificate_candidates(text, text) to anon, authenticated;
