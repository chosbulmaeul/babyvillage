-- v15: 친구·지인 초대 (가족 대화방은 가족만, 앨범은 엄마가 끄지 않으면 친구도 봐요)
alter table public.bv_members add column if not exists is_friend boolean not null default false;
alter table public.bv_houses add column if not exists friends_album boolean not null default true;
grant select (friends_album) on public.bv_houses to anon, authenticated;

-- 가족(친구 아닌 멤버)인지
create or replace function public.bv_is_close(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid() and not m.is_friend);
$$;
-- 앨범·액자 사진을 볼 수 있는지
create or replace function public.bv_can_see_album(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_houses x where x.id = h and x.is_demo)
      or exists (select 1 from public.bv_members m join public.bv_houses x on x.id = m.house_id
                 where m.house_id = h and m.uid = auth.uid() and (not m.is_friend or x.friends_album));
$$;
grant execute on function public.bv_is_close(uuid), public.bv_can_see_album(uuid) to authenticated;

-- 가족 대화방: 가족만
drop policy if exists "family reads" on public.bv_famchat;
create policy "family reads" on public.bv_famchat for select to authenticated using (public.bv_is_close(house_id));
drop policy if exists "family talks" on public.bv_famchat;
create policy "family talks" on public.bv_famchat for insert to authenticated with check (uid = auth.uid() and public.bv_is_close(house_id));

-- 앨범 · 액자 · 사진 파일
drop policy if exists "see album" on public.bv_album;
create policy "see album" on public.bv_album for select to authenticated using (public.bv_can_see_album(house_id));
drop policy if exists "see photos" on public.bv_photos;
create policy "see photos" on public.bv_photos for select to authenticated using (public.bv_can_see_album(house_id));
drop policy if exists "bv photos read" on storage.objects;
create policy "bv photos read" on storage.objects for select to authenticated
  using (bucket_id = 'bv-photos' and public.bv_can_see_album(public.bv_path_house(name)));

-- 들어오기: 아빠 / 가족 / 친구
drop function if exists public.bv_join(text, text, text, boolean);
create or replace function public.bv_join(p_invite text, p_name text, p_look text, p_dad boolean default false, p_friend boolean default false) returns uuid language plpgsql security definer set search_path = public as $$
declare r uuid; fr boolean := coalesce(p_friend, false) and not coalesce(p_dad, false);
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  select id into r from public.bv_houses where invite = p_invite and not closed;
  if r is null then raise exception '초대 링크가 맞지 않아요'; end if;
  if (select count(*) from public.bv_members where house_id = r) >= 80 then raise exception '이 집은 꽉 찼어요'; end if;
  if coalesce(p_dad, false) and exists (select 1 from public.bv_members where house_id = r and is_dad and uid <> auth.uid()) then raise exception '이 집에는 이미 아빠가 있어요. 가족으로 들어와 주세요'; end if;
  insert into public.bv_members (house_id, uid, name, look, is_dad, is_friend) values (r, auth.uid(), left(coalesce(nullif(trim(p_name), ''), case when fr then '친구' else '가족' end), 12), left(coalesce(p_look, 'mint'), 12), coalesce(p_dad, false), fr)
    on conflict (house_id, uid) do update set name = excluded.name, look = excluded.look, is_dad = public.bv_members.is_dad or excluded.is_dad,
      is_friend = case when public.bv_members.is_mom or public.bv_members.is_dad or excluded.is_dad then false else excluded.is_friend end;
  return r;
end $$;
grant execute on function public.bv_join(text, text, text, boolean, boolean) to authenticated;

-- 엄마·아빠: 친구에게 앨범 보여주기 켜고 끄기
create or replace function public.bv_set_friends_album(p_house uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_parent(p_house) then raise exception '엄마 아빠만 바꿀 수 있어요'; end if;
  update public.bv_houses set friends_album = coalesce(p_on, true) where id = p_house;
end $$;
grant execute on function public.bv_set_friends_album(uuid, boolean) to authenticated;

select 'v15 ok' as result;
