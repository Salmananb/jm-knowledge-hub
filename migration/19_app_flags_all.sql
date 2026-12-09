-- Generalize app flags: every app has enabled/wip/roles.
-- Run after migration/18_app_flags.sql.

insert into public.app_flags(key, value)
values ('knowledge_hub', '{"enabled": true, "wip": false, "roles": ["owner","admin","maintainer","viewer"]}'::jsonb)
on conflict (key) do nothing;

insert into public.app_flags(key, value)
values ('jetro_hub', '{"enabled": true, "wip": true, "roles": ["owner","admin"]}'::jsonb)
on conflict (key) do nothing;

-- Existing jetro_hub rows created before `enabled` existed.
update public.app_flags
   set value = jsonb_set(value, '{enabled}', 'true'::jsonb, true)
 where key = 'jetro_hub'
   and not (value ? 'enabled');

insert into public.app_flags(key, value)
values ('admin_app', '{"enabled": true, "wip": false, "roles": ["owner","admin"]}'::jsonb)
on conflict (key) do nothing;

create or replace function public.set_app_flag(p_key text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengubah pengaturan aplikasi.' using errcode = '42501';
  end if;
  if p_key not in ('knowledge_hub','jetro_hub','admin_app') then
    raise exception 'Flag tidak dikenal.';
  end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    raise exception 'Nilai flag tidak valid.';
  end if;
  if jsonb_typeof(p_value->'enabled') <> 'boolean' then
    raise exception 'Status enabled harus boolean.';
  end if;
  if jsonb_typeof(p_value->'wip') <> 'boolean' then
    raise exception 'Status WIP harus boolean.';
  end if;
  if jsonb_typeof(p_value->'roles') <> 'array' then
    raise exception 'Daftar role harus array.';
  end if;
  for v_role in select jsonb_array_elements_text(p_value->'roles') loop
    if v_role not in ('owner','admin','maintainer','viewer') then
      raise exception 'Role tidak valid: %', v_role;
    end if;
  end loop;
  if jsonb_array_length(p_value->'roles') = 0 then
    raise exception 'Minimal satu role harus dipilih.';
  end if;

  -- The Admin app is the recovery path; it must stay enabled and owner must
  -- always keep access.
  if p_key = 'admin_app' and (p_value->>'enabled')::boolean is false then
    p_value := jsonb_set(p_value, '{enabled}', 'true'::jsonb, true);
  end if;
  if p_key = 'admin_app' and not (p_value->'roles' ? 'owner') then
    p_value := jsonb_set(p_value, '{roles}', (p_value->'roles') || '["owner"]'::jsonb, true);
  end if;

  insert into public.app_flags(key, value, updated_at, updated_by)
  values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = now(),
        updated_by = excluded.updated_by;

  return p_value;
end;
$$;

revoke all on function public.set_app_flag(text, jsonb) from public, anon;
grant execute on function public.set_app_flag(text, jsonb) to authenticated;
