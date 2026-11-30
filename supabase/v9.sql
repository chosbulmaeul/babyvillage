-- v9: 아빠도 엄마처럼 집을 꾸미고 사진을 정리할 수 있어요
alter table public.bv_members add column if not exists is_dad boolean not null default false;

-- 엄마(집 주인) 또는 아빠
create or replace function public.bv_is_parent(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.bv_is_mom(h) or exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid() and m.is_dad);
$$;
grant execute on function public.bv_is_parent(uuid) to authenticated;

-- 꾸미기 물건 · 이름표 선물: 놓은 사람, 엄마, 아빠
drop policy if exists "remove gift" on public.bv_gifts;
create policy "remove gift" on public.bv_gifts for delete to authenticated using (
  owner = auth.uid() or public.bv_is_parent(house_id)
  or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')));
drop policy if exists "move item" on public.bv_gifts;
create policy "move item" on public.bv_gifts for update to authenticated
  using (owner = auth.uid() or public.bv_is_parent(house_id) or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')))
  with check (owner = auth.uid() or public.bv_is_parent(house_id) or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')));

-- 액자 사진 · 앨범 · 소원 · 이름 후보
drop policy if exists "change photo" on public.bv_photos;
create policy "change photo" on public.bv_photos for update to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id)) with check (public.bv_is_member(house_id));
drop policy if exists "remove photo" on public.bv_photos;
create policy "remove photo" on public.bv_photos for delete to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id));
drop policy if exists "bv photos remove" on storage.objects;
create policy "bv photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'bv-photos' and (owner_id = auth.uid()::text or public.bv_is_parent(public.bv_path_house(name))));
drop policy if exists "remove album" on public.bv_album;
create policy "remove album" on public.bv_album for delete to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id));
drop policy if exists "remove wish" on public.bv_wishes;
create policy "remove wish" on public.bv_wishes for delete to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id));
drop policy if exists "mom adds name" on public.bv_names;
create policy "mom adds name" on public.bv_names for insert to authenticated with check (public.bv_is_parent(house_id) and (select count(*) from public.bv_names n where n.house_id = bv_names.house_id) < 12);
drop policy if exists "mom removes name" on public.bv_names;
create policy "mom removes name" on public.bv_names for delete to authenticated using (public.bv_is_parent(house_id));

-- 초대 링크로 들어올 때 "아빠예요"를 고를 수 있어요 (한 집에 아빠 한 명)
drop function if exists public.bv_join(text, text, text);
create or replace function public.bv_join(p_invite text, p_name text, p_look text, p_dad boolean default false) returns uuid language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  select id into r from public.bv_houses where invite = p_invite and not closed;
  if r is null then raise exception '초대 링크가 맞지 않아요'; end if;
  if (select count(*) from public.bv_members where house_id = r) >= 60 then raise exception '이 집은 가족이 꽉 찼어요'; end if;
  if coalesce(p_dad, false) and exists (select 1 from public.bv_members where house_id = r and is_dad and uid <> auth.uid()) then raise exception '이 집에는 이미 아빠가 있어요. 가족으로 들어와 주세요'; end if;
  insert into public.bv_members (house_id, uid, name, look, is_dad) values (r, auth.uid(), left(coalesce(nullif(trim(p_name), ''), '가족'), 12), left(coalesce(p_look, 'mint'), 12), coalesce(p_dad, false))
    on conflict (house_id, uid) do update set name = excluded.name, look = excluded.look, is_dad = public.bv_members.is_dad or excluded.is_dad;
  return r;
end $$;
grant execute on function public.bv_join(text, text, text, boolean) to authenticated;

-- 이미 가족으로 들어온 아빠: 스스로 아빠로 등록 (아빠가 아직 없을 때만, 엄마는 해제 가능)
create or replace function public.bv_claim_dad(h uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_member(h) then raise exception '가족만 할 수 있어요'; end if;
  if public.bv_is_mom(h) then raise exception '엄마는 이미 모든 걸 할 수 있어요'; end if;
  if exists (select 1 from public.bv_members where house_id = h and is_dad and uid <> auth.uid()) then raise exception '이 집에는 이미 아빠가 있어요'; end if;
  update public.bv_members set is_dad = true where house_id = h and uid = auth.uid();
end $$;
grant execute on function public.bv_claim_dad(uuid) to authenticated;
create or replace function public.bv_unset_dad(h uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_mom(h) then raise exception '엄마만 할 수 있어요'; end if;
  update public.bv_members set is_dad = false where house_id = h and is_dad;
end $$;
grant execute on function public.bv_unset_dad(uuid) to authenticated;
