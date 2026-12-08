-- Content is only readable by an authenticated user.
-- Public/anon can no longer select the shared knowledge row.
drop policy if exists "hub_state_read" on public.hub_state;
create policy "hub_state_read"
  on public.hub_state for select
  to authenticated
  using (true);

revoke select on public.hub_state from anon;
grant select on public.hub_state to authenticated;
