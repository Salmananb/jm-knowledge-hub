-- Ensure the owner account has an approved owner profile.
--
-- Migration 13 set this for profiles that already existed. If the Auth user was
-- created later (or its profile row was missing), the generic signup trigger
-- left it pending. This migration is idempotent and only touches the owner
-- email; it never auto-approves other users.

update public.profiles
   set role = 'owner',
       status = 'approved',
       active = true
 where lower(coalesce(email, '')) = 'pepsimanps4@gmail.com';

insert into public.profiles(id, email, role, status, active, display_name)
select u.id,
       u.email,
       'owner',
       'approved',
       true,
       coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
from auth.users u
where lower(coalesce(u.email, '')) = 'pepsimanps4@gmail.com'
  and not exists (
    select 1 from public.profiles p where p.id = u.id
  );

-- Confirm the owner result for the migration log.
do $$
declare
  v_role text;
  v_status text;
begin
  select role, status into v_role, v_status
  from public.profiles
  where lower(coalesce(email, '')) = 'pepsimanps4@gmail.com'
  limit 1;

  if v_role is null then
    raise notice 'Owner profile not found yet. Create the Auth user pepsimanps4@gmail.com first.';
  else
    raise notice 'Owner profile: role=%, status=%', v_role, v_status;
  end if;
end;
$$;
