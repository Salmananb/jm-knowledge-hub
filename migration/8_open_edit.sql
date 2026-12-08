-- Temporary mode: the app-level passphrase is the only gate.
-- Allow the publishable key to write hub_state until email login is enforced again.
drop policy if exists "hub_state_insert" on public.hub_state;
create policy "hub_state_insert"
  on public.hub_state for insert
  to anon, authenticated
  with check (true);

drop policy if exists "hub_state_update" on public.hub_state;
create policy "hub_state_update"
  on public.hub_state for update
  to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update on public.hub_state to anon;
