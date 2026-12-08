-- 4. Seed owner profile if the auth user already exists --------------------
insert into public.profiles(id,email,role,display_name)
select id,email,'owner',coalesce(raw_user_meta_data->>'full_name',split_part(email,'@',1))
from auth.users
where lower(email) = 'pepsimanps4@gmail.com'
on conflict (id) do update set role='owner', email=excluded.email;
