-- v4: 아기방 액자 사진 (가족만 보고, 가족이 넣어요)
create table if not exists public.bv_photos (
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  slot int not null check (slot between 0 and 9),
  path text not null check (char_length(path) <= 200),
  caption text not null default '' check (char_length(caption) <= 40),
  owner uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (house_id, slot)
);
alter table public.bv_photos enable row level security;
drop policy if exists "see photos" on public.bv_photos;
create policy "see photos" on public.bv_photos for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "add photo" on public.bv_photos;
create policy "add photo" on public.bv_photos for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "change photo" on public.bv_photos;
create policy "change photo" on public.bv_photos for update to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id)) with check (public.bv_is_member(house_id));
drop policy if exists "remove photo" on public.bv_photos;
create policy "remove photo" on public.bv_photos for delete to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_photos from anon, authenticated;
grant select, insert, delete on public.bv_photos to authenticated;
grant update (path, caption, owner) on public.bv_photos to authenticated;
-- 바꿀 때 올린 사람이 바뀌어요
create or replace function public.bv_photo_owner() returns trigger language plpgsql as $$ begin new.owner := auth.uid(); return new; end $$;
drop trigger if exists bv_photo_owner on public.bv_photos;
create trigger bv_photo_owner before insert or update of path on public.bv_photos for each row execute function public.bv_photo_owner();

-- 비공개 저장소: 파일 경로 첫 폴더가 집 id (다른 버킷 경로는 절대 캐스팅하지 않게 안전 함수로)
create or replace function public.bv_path_house(p text) returns uuid language sql immutable as $$
  select case when split_part(p, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p, '/', 1)::uuid end;
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bv-photos', 'bv-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "bv photos read" on storage.objects;
create policy "bv photos read" on storage.objects for select to authenticated
  using (bucket_id = 'bv-photos' and public.bv_is_family(public.bv_path_house(name)));
drop policy if exists "bv photos add" on storage.objects;
create policy "bv photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'bv-photos' and public.bv_is_member(public.bv_path_house(name)));
drop policy if exists "bv photos remove" on storage.objects;
create policy "bv photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'bv-photos' and (owner_id = auth.uid()::text or public.bv_is_mom(public.bv_path_house(name))));
