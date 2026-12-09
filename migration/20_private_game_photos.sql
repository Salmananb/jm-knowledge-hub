-- Private Bingo participant photos and roster.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jetro-participant-photos',
  'jetro-participant-photos',
  false,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set name = excluded.name,
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Approved hub members read Jetro participant photos" on storage.objects;
create policy "Approved hub members read Jetro participant photos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'jetro-participant-photos'
    and public.can_access_hub()
  );

create table if not exists public.jetro_game_participants (
  jet_id text primary key check (jet_id ~ '^Jet[0-9]+$'),
  full_name text not null check (length(trim(full_name)) > 0),
  answer_label text not null check (length(trim(answer_label)) > 0),
  photo_path text not null unique check (length(trim(photo_path)) > 0)
);

alter table public.jetro_game_participants enable row level security;

drop policy if exists "Approved hub members read Jetro game participants"
  on public.jetro_game_participants;
create policy "Approved hub members read Jetro game participants"
  on public.jetro_game_participants for select
  to authenticated
  using (public.can_access_hub());

revoke all on public.jetro_game_participants from public, anon, authenticated;
grant select on public.jetro_game_participants to authenticated;
grant all on public.jetro_game_participants to service_role;
