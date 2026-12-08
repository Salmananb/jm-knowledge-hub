-- Knowledge may be read after the app-level passphrase without an email login.
-- Editing still requires an authenticated Supabase session.
drop policy if exists "hub_state_read" on public.hub_state;
create policy "hub_state_read"
  on public.hub_state for select
  to anon, authenticated
  using (true);

grant select on public.hub_state to anon;
