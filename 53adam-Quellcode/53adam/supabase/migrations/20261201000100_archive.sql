create table public.archive_admin (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.archive_admin enable row level security;
revoke all on public.archive_admin from anon, authenticated;
grant select on public.archive_admin to authenticated;
create policy "Read own admin membership" on public.archive_admin for select to authenticated using (user_id = (select auth.uid()));

create table public.beats (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  bpm int not null check (bpm between 1 and 400),
  musical_key text not null,
  genre text not null,
  subgenre text not null default '',
  extra_genres text[] not null default '{}',
  tags text[] not null default '{}',
  description text not null default '',
  release_date date not null default current_date,
  duration double precision not null default 0 check (duration >= 0),
  cover_path text,
  audio_path text,
  audio_name text,
  position int not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  check (not published or (cover_path is not null and audio_path is not null and duration > 0)),
  check (cover_path is null or split_part(cover_path, '/', 1) = id::text),
  check (audio_path is null or split_part(audio_path, '/', 1) = id::text)
);
alter table public.beats enable row level security;
grant select on public.beats to anon, authenticated;
grant insert, update, delete on public.beats to authenticated;
create policy "Published archive" on public.beats for select to anon, authenticated using (published);
create policy "Admin beats" on public.beats for all to authenticated
using (exists (select 1 from public.archive_admin where user_id = (select auth.uid())))
with check (exists (select 1 from public.archive_admin where user_id = (select auth.uid())));

create table public.taxonomy (
  kind text not null check (kind in ('genre','subgenre')),
  name text not null check (length(btrim(name)) between 1 and 80),
  primary key (kind,name)
);
alter table public.taxonomy enable row level security;
grant select,insert on public.taxonomy to authenticated;
create policy "Admin taxonomy" on public.taxonomy for all to authenticated
using (exists (select 1 from public.archive_admin where user_id = (select auth.uid())))
with check (exists (select 1 from public.archive_admin where user_id = (select auth.uid())));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values
 ('covers','covers',false,10000000,array['image/jpeg','image/png','image/webp']),
 ('audio','audio',false,50000000,array['audio/mpeg','audio/wav','audio/x-wav','audio/wave','audio/vnd.wave']);

-- Exact path matches keep draft files and superseded versions private.
create index beats_published_cover on public.beats(cover_path) where published;
create index beats_published_audio on public.beats(audio_path) where published;
create policy "Read published media" on storage.objects for select to anon, authenticated
using (
  (bucket_id = 'covers' and exists (select 1 from public.beats where published and cover_path = name))
  or (bucket_id = 'audio' and exists (select 1 from public.beats where published and audio_path = name))
);
create policy "Admin media" on storage.objects for all to authenticated
using (bucket_id in ('covers','audio') and exists (select 1 from public.archive_admin where user_id = (select auth.uid())))
with check (bucket_id in ('covers','audio') and exists (select 1 from public.archive_admin where user_id = (select auth.uid())));
