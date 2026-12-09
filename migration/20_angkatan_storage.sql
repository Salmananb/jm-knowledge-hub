-- Jetro Hub — private Angkatan media storage.
--
-- Member portraits are personal data. They live as WebP objects in Supabase
-- Storage and are never committed to GitHub. The bucket is private; the static
-- client requests short-lived signed URLs after a user is approved.
--
-- Run after migration 19. This migration creates the bucket and its RLS
-- policies. Uploads use the owner/admin/maintainer session or a local service
-- role script; reads require an approved hub member.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jetro-angkatan',
  'jetro-angkatan',
  false,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "jetro_angkatan_read" on storage.objects;
create policy "jetro_angkatan_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'jetro-angkatan'
    and public.can_access_hub()
  );

drop policy if exists "jetro_angkatan_insert" on storage.objects;
create policy "jetro_angkatan_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'jetro-angkatan'
    and public.is_hub_editor()
  );

drop policy if exists "jetro_angkatan_update" on storage.objects;
create policy "jetro_angkatan_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'jetro-angkatan'
    and public.is_hub_editor()
  )
  with check (
    bucket_id = 'jetro-angkatan'
    and public.is_hub_editor()
  );

drop policy if exists "jetro_angkatan_delete" on storage.objects;
create policy "jetro_angkatan_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'jetro-angkatan'
    and public.is_hub_editor()
  );
