-- Owner approval keyed by the Auth user's email, not the profile's email.
-- This covers the case where profiles.email is empty/stale and migration 14's
-- email-based update missed the row. Only the owner account is touched.

update public.profiles p
   set role = 'owner',
       status = 'approved',
       active = true,
       email = coalesce(p.email, u.email)
  from auth.users u
 where p.id = u.id
   and lower(coalesce(u.email, '')) = 'pepsimanps4@gmail.com';

do $$
declare
  v_role text;
  v_status text;
begin
  select p.role, p.status into v_role, v_status
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(coalesce(u.email, '')) = 'pepsimanps4@gmail.com'
  limit 1;

  if v_role is null then
    raise notice 'Owner profile still missing. Create the Auth user pepsimanps4@gmail.com first.';
  else
    raise notice 'Owner by auth email: role=%, status=%', v_role, v_status;
  end if;
end;
$$;
