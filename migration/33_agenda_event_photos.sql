-- Jetro Hub agenda — optional event cover photos.
--
-- Event photos are private to approved hub members. They live in the
-- jetro-agenda Storage bucket and are referenced by agenda_events.image_path.
-- Run after migration 32.

alter table public.agenda_events
  add column if not exists image_path text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jetro-agenda',
  'jetro-agenda',
  false,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "jetro_agenda_read" on storage.objects;
create policy "jetro_agenda_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'jetro-agenda'
    and public.can_access_hub()
  );

drop policy if exists "jetro_agenda_insert" on storage.objects;
create policy "jetro_agenda_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'jetro-agenda'
    and public.can_access_hub()
  );

-- Approved members may add a new unique image path. Only editors may replace
-- or delete existing objects, so one member cannot overwrite another's photo.
drop policy if exists "jetro_agenda_update" on storage.objects;
create policy "jetro_agenda_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'jetro-agenda'
    and public.is_hub_editor()
  )
  with check (
    bucket_id = 'jetro-agenda'
    and public.is_hub_editor()
  );

drop policy if exists "jetro_agenda_delete" on storage.objects;
create policy "jetro_agenda_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'jetro-agenda'
    and public.is_hub_editor()
  );
