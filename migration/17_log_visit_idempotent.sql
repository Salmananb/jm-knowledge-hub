-- The live hub_visits table has a uniqueness rule for daily visits. Keep the
-- analytics insert idempotent so a repeated open/heartbeat never produces 409.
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
  )
  on conflict do nothing;
end;
$$;

revoke all on function public.log_visit(text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.log_visit(text, text, text, text, text, text, text, text, text) to authenticated;
