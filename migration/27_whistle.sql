-- Whistle — anonymous message wall + private inbox.
--
-- Two surfaces:
--   * whistle.html      public, no login: shows the active recipient campaign
--                       and every published message on its wall, and accepts
--                       new messages anonymously.
--   * whistle-app.html  requires an approved hub login: inbox, moderation,
--                       campaign management for owner/admin.
--
-- All reads/writes go through security-definer RPCs. The tables are never
-- exposed directly to anon/authenticated through PostgREST.
--
-- Run after migration 26.

create table if not exists public.whistle_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  recipient_name text not null,
  recipient_title text,
  event_name text,
  organization text,
  description text,
  photo_path text,
  active boolean not null default false,
  public_wall boolean not null default true,
  allow_anonymous boolean not null default true,
  is_open boolean not null default true,
  moderate boolean not null default false,
  closes_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whistle_campaign_title_len check (char_length(btrim(title)) between 1 and 140),
  constraint whistle_campaign_recipient_len check (char_length(btrim(recipient_name)) between 1 and 120)
);

-- Only one campaign can be the live one at a time.
create unique index if not exists whistle_one_active
  on public.whistle_campaigns ((active))
  where active;

create table if not exists public.whistle_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.whistle_campaigns(id) on delete cascade,
  message text not null,
  category text not null default 'Aspirasi',
  submitter_name text,
  anonymous boolean not null default true,
  contact text,
  status text not null default 'published',
  ip_hash text,
  user_agent text,
  created_at timestamptz not null default now(),
  constraint whistle_message_len check (char_length(btrim(message)) between 3 and 4000),
  constraint whistle_message_status check (status in ('pending', 'published', 'hidden')),
  constraint whistle_message_category check (category in ('Apresiasi', 'Saran', 'Pertanyaan', 'Keluhan', 'Ide', 'Lainnya'))
);

create index if not exists whistle_messages_campaign_idx
  on public.whistle_messages (campaign_id, created_at desc);
create index if not exists whistle_messages_status_idx
  on public.whistle_messages (status, created_at desc);

alter table public.whistle_campaigns enable row level security;
alter table public.whistle_messages enable row level security;

-- RPC-only tables.
revoke all on public.whistle_campaigns from public, anon, authenticated;
revoke all on public.whistle_messages from public, anon, authenticated;

drop trigger if exists trg_touch_whistle_campaign on public.whistle_campaigns;
create trigger trg_touch_whistle_campaign
  before update on public.whistle_campaigns
  for each row execute function public.touch_hub_state();

-- Seed the first live campaign if the feature is brand new. The photo is
-- intentionally empty: an admin uploads it to the jetro-whistle bucket from
-- whistle-app.html so personal images never live in Git.
insert into public.whistle_campaigns (
  title, recipient_name, recipient_title, event_name, organization, description,
  active, public_wall, allow_anonymous, is_open, moderate
)
select
  'Pesan untuk Jemmy Darusman',
  'Jemmy Darusman',
  'Trainer & Fasilitator',
  'Persuasive Communicative Training for Jet Roadster 2026 Batch 2 PT Jasamarga (Persero) Tbk',
  'PT Jasamarga (Persero) Tbk',
  'Ruang aman untuk menyampaikan apresiasi, pertanyaan, ide, dan masukan selama pelatihan. Pesan anonim tetap anonim.',
  true, true, true, true, false
where not exists (select 1 from public.whistle_campaigns);

-- ---------------------------------------------------------------------------
-- Public RPCs (no login required)
-- ---------------------------------------------------------------------------

create or replace function public.get_whistle_public(p_limit integer default 300)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_campaign public.whistle_campaigns;
  v_messages jsonb := '[]'::jsonb;
  v_total integer := 0;
  v_anonymous integer := 0;
  v_last24 integer := 0;
  v_categories jsonb := '{}'::jsonb;
  v_limit integer := greatest(1, least(500, coalesce(p_limit, 300)));
begin
  select * into v_campaign
  from public.whistle_campaigns
  where active
  order by updated_at desc
  limit 1;

  if v_campaign.id is null then
    return jsonb_build_object(
      'campaign', null,
      'messages', '[]'::jsonb,
      'stats', jsonb_build_object('total', 0, 'anonymous', 0, 'last24h', 0, 'categories', '{}'::jsonb)
    );
  end if;

  select
    count(*)::int,
    count(*) filter (where anonymous)::int,
    count(*) filter (where created_at >= now() - interval '24 hours')::int
  into v_total, v_anonymous, v_last24
  from public.whistle_messages
  where campaign_id = v_campaign.id
    and status = 'published';

  select coalesce(jsonb_object_agg(category, total), '{}'::jsonb)
  into v_categories
  from (
    select category, count(*)::int as total
    from public.whistle_messages
    where campaign_id = v_campaign.id
      and status = 'published'
    group by category
  ) c;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb)
  into v_messages
  from (
    select
      m.id,
      m.category,
      m.message as body,
      m.anonymous,
      case
        when m.anonymous then null
        when btrim(coalesce(m.submitter_name, '')) = '' then null
        when position(' ' in btrim(m.submitter_name)) = 0 then btrim(m.submitter_name)
        else split_part(btrim(m.submitter_name), ' ', 1) || ' ' ||
             left(split_part(btrim(m.submitter_name), ' ', 2), 1) || '.'
      end as display_name,
      m.created_at
    from public.whistle_messages m
    where m.campaign_id = v_campaign.id
      and m.status = 'published'
    order by m.created_at desc
    limit v_limit
  ) x;

  return jsonb_build_object(
    'campaign', jsonb_build_object(
      'id', v_campaign.id,
      'title', v_campaign.title,
      'recipient_name', v_campaign.recipient_name,
      'recipient_title', v_campaign.recipient_title,
      'event_name', v_campaign.event_name,
      'organization', v_campaign.organization,
      'description', v_campaign.description,
      'photo_path', v_campaign.photo_path,
      'public_wall', v_campaign.public_wall,
      'allow_anonymous', v_campaign.allow_anonymous,
      'is_open', v_campaign.is_open
        and (v_campaign.closes_at is null or v_campaign.closes_at > now()),
      'closes_at', v_campaign.closes_at,
      'moderate', v_campaign.moderate
    ),
    'messages', case when v_campaign.public_wall then v_messages else '[]'::jsonb end,
    'stats', jsonb_build_object(
      'total', v_total,
      'anonymous', v_anonymous,
      'last24h', v_last24,
      'categories', v_categories
    )
  );
end;
$$;

create or replace function public.submit_whistle_message(
  p_campaign_id uuid,
  p_message text,
  p_category text default 'Aspirasi',
  p_name text default null,
  p_anonymous boolean default true,
  p_contact text default null,
  p_hp text default null,
  p_ua text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign public.whistle_campaigns;
  v_anon boolean := coalesce(p_anonymous, true);
  v_category text := coalesce(nullif(btrim(p_category), ''), 'Aspirasi');
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_message text := btrim(coalesce(p_message, ''));
  v_ip text := '';
  v_hash text;
  v_recent integer := 0;
  v_status text;
  v_id uuid;
begin
  -- Honeypot: real browsers never fill this hidden field.
  if nullif(btrim(coalesce(p_hp, '')), '') is not null then
    raise exception 'Pesan tidak dapat dikirim.' using errcode = '22000';
  end if;

  select * into v_campaign
  from public.whistle_campaigns
  where id = p_campaign_id
    and active
  limit 1;

  if v_campaign.id is null then
    raise exception 'Kampanye tidak aktif. Muat ulang halaman.' using errcode = '22023';
  end if;
  if not v_campaign.is_open or (v_campaign.closes_at is not null and v_campaign.closes_at <= now()) then
    raise exception 'Periode pengiriman pesan sudah ditutup.' using errcode = '22023';
  end if;
  if char_length(v_message) < 3 then
    raise exception 'Pesan terlalu pendek.' using errcode = '22023';
  end if;
  if char_length(v_message) > 4000 then
    raise exception 'Pesan maksimal 4.000 karakter.' using errcode = '22023';
  end if;
  if v_category not in ('Apresiasi', 'Saran', 'Pertanyaan', 'Keluhan', 'Ide', 'Lainnya') then
    v_category := 'Lainnya';
  end if;
  if not v_anon and v_name is null then
    raise exception 'Isi nama atau pilih anonim.' using errcode = '22023';
  end if;
  if v_anon and not v_campaign.allow_anonymous then
    raise exception 'Kampanye ini mewajibkan nama pengirim.' using errcode = '22023';
  end if;
  if v_name is not null and char_length(v_name) > 120 then
    raise exception 'Nama maksimal 120 karakter.' using errcode = '22023';
  end if;
  if v_contact is not null and char_length(v_contact) > 200 then
    raise exception 'Kontak maksimal 200 karakter.' using errcode = '22023';
  end if;

  -- Lightweight flood guard, hashed client IP only (never stored raw).
  begin
    v_ip := coalesce(
      (current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for'),
      ''
    );
    v_ip := btrim(split_part(v_ip, ',', 1));
  exception when others then
    v_ip := '';
  end;
  v_hash := md5(coalesce(v_ip, '') || '|jetro-whistle');

  select count(*)::int into v_recent
  from public.whistle_messages
  where campaign_id = v_campaign.id
    and ip_hash = v_hash
    and created_at >= now() - interval '10 minutes';

  -- Training venues often share one NAT address; keep the guard generous.
  if v_recent >= 30 then
    raise exception 'Terlalu banyak pesan dalam waktu singkat. Coba lagi beberapa menit lagi.' using errcode = '22023';
  end if;

  v_status := case when v_campaign.moderate then 'pending' else 'published' end;

  insert into public.whistle_messages (
    campaign_id, message, category, submitter_name, anonymous, contact,
    status, ip_hash, user_agent
  )
  values (
    v_campaign.id, v_message, v_category,
    case when v_anon then null else v_name end,
    v_anon, v_contact, v_status, v_hash, left(coalesce(p_ua, ''), 300)
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'status', v_status,
    'moderated', v_campaign.moderate,
    'public_wall', v_campaign.public_wall
  );
end;
$$;

revoke all on function public.get_whistle_public(integer) from public;
revoke all on function public.submit_whistle_message(uuid, text, text, text, boolean, text, text, text) from public;
grant execute on function public.get_whistle_public(integer) to anon, authenticated;
grant execute on function public.submit_whistle_message(uuid, text, text, text, boolean, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Member inbox (approved login required)
-- ---------------------------------------------------------------------------

create or replace function public.get_whistle_inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_admin boolean := public.is_hub_admin();
  v_campaigns jsonb := '[]'::jsonb;
  v_messages jsonb := '[]'::jsonb;
  v_active jsonb;
  v_total integer := 0;
  v_pending integer := 0;
  v_last24 integer := 0;
begin
  perform public.assert_hub_member();

  select coalesce(jsonb_agg(row_to_json(c)::jsonb order by c.active desc, c.updated_at desc), '[]'::jsonb)
  into v_campaigns
  from (
    select
      cp.id,
      cp.title,
      cp.recipient_name,
      cp.recipient_title,
      cp.event_name,
      cp.organization,
      cp.description,
      cp.photo_path,
      cp.active,
      cp.public_wall,
      cp.allow_anonymous,
      cp.is_open,
      cp.moderate,
      cp.closes_at,
      cp.created_at,
      cp.updated_at,
      (select count(*)::int from public.whistle_messages m where m.campaign_id = cp.id) as message_count,
      (select count(*)::int from public.whistle_messages m where m.campaign_id = cp.id and m.status = 'pending') as pending_count
    from public.whistle_campaigns cp
  ) c;

  select
    count(*)::int,
    count(*) filter (where status = 'pending')::int,
    count(*) filter (where created_at >= now() - interval '24 hours')::int
  into v_total, v_pending, v_last24
  from public.whistle_messages;

  select to_jsonb(c) into v_active
  from (
    select
      id, title, recipient_name, recipient_title, event_name, organization,
      description, photo_path, public_wall, allow_anonymous, is_open, moderate, closes_at
    from public.whistle_campaigns
    where active
    limit 1
  ) c;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb)
  into v_messages
  from (
    select
      m.id,
      m.campaign_id,
      cp.title as campaign_title,
      m.message as body,
      m.category,
      m.submitter_name,
      m.anonymous,
      case when v_admin then m.contact else null end as contact,
      m.status,
      m.created_at
    from public.whistle_messages m
    join public.whistle_campaigns cp on cp.id = m.campaign_id
    order by m.created_at desc
    limit 1000
  ) x;

  return jsonb_build_object(
    'campaigns', v_campaigns,
    'messages', v_messages,
    'active', v_active,
    'is_admin', v_admin,
    'stats', jsonb_build_object(
      'total', v_total,
      'pending', v_pending,
      'last24h', v_last24
    )
  );
end;
$$;

revoke all on function public.get_whistle_inbox() from public, anon;
grant execute on function public.get_whistle_inbox() to authenticated;

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------

create or replace function public.whistle_save_campaign(
  p_id uuid default null,
  p_title text default null,
  p_recipient_name text default null,
  p_recipient_title text default null,
  p_event_name text default null,
  p_organization text default null,
  p_description text default null,
  p_photo_path text default null,
  p_public_wall boolean default true,
  p_allow_anonymous boolean default true,
  p_is_open boolean default true,
  p_moderate boolean default false,
  p_closes_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  v_first boolean := not exists (select 1 from public.whistle_campaigns);
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengelola kampanye Whistle.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_title, '')), '') is null then
    raise exception 'Judul kampanye wajib diisi.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_recipient_name, '')), '') is null then
    raise exception 'Nama penerima wajib diisi.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) > 140
     or char_length(btrim(coalesce(p_recipient_name, ''))) > 120
     or char_length(btrim(coalesce(p_recipient_title, ''))) > 140
     or char_length(btrim(coalesce(p_event_name, ''))) > 220
     or char_length(btrim(coalesce(p_organization, ''))) > 160
     or char_length(btrim(coalesce(p_description, ''))) > 1200 then
    raise exception 'Teks kampanye terlalu panjang.' using errcode = '22023';
  end if;
  if v_photo is not null and (v_photo !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,220}$' or v_photo like '%..%') then
    raise exception 'Path foto tidak valid.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.whistle_campaigns (
      title, recipient_name, recipient_title, event_name, organization, description,
      photo_path, active, public_wall, allow_anonymous, is_open, moderate, closes_at, created_by
    )
    values (
      btrim(p_title), btrim(p_recipient_name), nullif(btrim(coalesce(p_recipient_title, '')), ''),
      nullif(btrim(coalesce(p_event_name, '')), ''), nullif(btrim(coalesce(p_organization, '')), ''),
      nullif(btrim(coalesce(p_description, '')), ''), v_photo,
      v_first,
      coalesce(p_public_wall, true), coalesce(p_allow_anonymous, true),
      coalesce(p_is_open, true), coalesce(p_moderate, false), p_closes_at, auth.uid()
    )
    returning id into v_id;
  else
    update public.whistle_campaigns
       set title = btrim(p_title),
           recipient_name = btrim(p_recipient_name),
           recipient_title = nullif(btrim(coalesce(p_recipient_title, '')), ''),
           event_name = nullif(btrim(coalesce(p_event_name, '')), ''),
           organization = nullif(btrim(coalesce(p_organization, '')), ''),
           description = nullif(btrim(coalesce(p_description, '')), ''),
           photo_path = v_photo,
           public_wall = coalesce(p_public_wall, true),
           allow_anonymous = coalesce(p_allow_anonymous, true),
           is_open = coalesce(p_is_open, true),
           moderate = coalesce(p_moderate, false),
           closes_at = p_closes_at,
           updated_at = now()
     where id = p_id
     returning id into v_id;

    if v_id is null then
      raise exception 'Kampanye tidak ditemukan.' using errcode = '22023';
    end if;
  end if;

  return v_id;
end;
$$;

create or replace function public.whistle_set_active(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat mengaktifkan kampanye.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.whistle_campaigns where id = p_id) then
    raise exception 'Kampanye tidak ditemukan.' using errcode = '22023';
  end if;

  update public.whistle_campaigns set active = false where active and id <> p_id;
  update public.whistle_campaigns set active = true, updated_at = now() where id = p_id;

  return jsonb_build_object('ok', true, 'active_id', p_id);
end;
$$;

create or replace function public.whistle_delete_campaign(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat menghapus kampanye.' using errcode = '42501';
  end if;

  delete from public.whistle_campaigns where id = p_id;

  if not exists (select 1 from public.whistle_campaigns where active) then
    update public.whistle_campaigns
       set active = true
     where id = (select id from public.whistle_campaigns order by created_at desc limit 1);
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.whistle_set_message_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat memoderasi pesan.' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'published', 'hidden') then
    raise exception 'Status tidak valid.' using errcode = '22023';
  end if;

  update public.whistle_messages set status = p_status where id = p_id;
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

create or replace function public.whistle_delete_message(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_hub_admin() then
    raise exception 'Hanya admin yang dapat menghapus pesan.' using errcode = '42501';
  end if;

  delete from public.whistle_messages where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.whistle_save_campaign(uuid, text, text, text, text, text, text, text, boolean, boolean, boolean, boolean, timestamptz) from public, anon;
revoke all on function public.whistle_set_active(uuid) from public, anon;
revoke all on function public.whistle_delete_campaign(uuid) from public, anon;
revoke all on function public.whistle_set_message_status(uuid, text) from public, anon;
revoke all on function public.whistle_delete_message(uuid) from public, anon;
grant execute on function public.whistle_save_campaign(uuid, text, text, text, text, text, text, text, boolean, boolean, boolean, boolean, timestamptz) to authenticated;
grant execute on function public.whistle_set_active(uuid) to authenticated;
grant execute on function public.whistle_delete_campaign(uuid) to authenticated;
grant execute on function public.whistle_set_message_status(uuid, text) to authenticated;
grant execute on function public.whistle_delete_message(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- App flag
-- ---------------------------------------------------------------------------

insert into public.app_flags(key, value)
values ('whistle_app', '{"enabled": true, "wip": false, "roles": ["owner","admin","maintainer","viewer"]}'::jsonb)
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
  if p_key not in ('knowledge_hub','jetro_hub','whistle_app','admin_app') then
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

-- ---------------------------------------------------------------------------
-- Storage: public campaign portraits
-- ---------------------------------------------------------------------------
-- Public read is required because whistle.html is anonymous. Uploads and
-- deletes stay admin-only. Personal photos live in the bucket, never in Git.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jetro-whistle',
  'jetro-whistle',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "jetro_whistle_read" on storage.objects;
create policy "jetro_whistle_read"
  on storage.objects for select
  to public
  using (bucket_id = 'jetro-whistle');

drop policy if exists "jetro_whistle_insert" on storage.objects;
create policy "jetro_whistle_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'jetro-whistle'
    and public.is_hub_admin()
  );

drop policy if exists "jetro_whistle_update" on storage.objects;
create policy "jetro_whistle_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'jetro-whistle'
    and public.is_hub_admin()
  )
  with check (
    bucket_id = 'jetro-whistle'
    and public.is_hub_admin()
  );

drop policy if exists "jetro_whistle_delete" on storage.objects;
create policy "jetro_whistle_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'jetro-whistle'
    and public.is_hub_admin()
  );
