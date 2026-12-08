-- Every authenticated non-owner is an editor.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner','editor'));
alter table public.profiles alter column role set default 'editor';
update public.profiles set role='editor' where role='contributor';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,email,role,display_name)
  values (
    new.id,
    new.email,
    case when lower(new.email) = 'pepsimanps4@gmail.com' then 'owner' else 'editor' end,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1))
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
