-- v24: 앨범 사진은 가족만 올려요 (초대받은 친구·지인은 구경만)
create or replace function public.bv_is_kin(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid() and not m.is_friend);
$$;
grant execute on function public.bv_is_kin(uuid) to authenticated;
drop policy if exists "add album" on public.bv_album;
create policy "add album" on public.bv_album for insert to authenticated with check (owner = auth.uid() and public.bv_is_kin(house_id));
create or replace function public.bv_set_week_photo(p_id bigint, p_week int) returns void language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select house_id into h from public.bv_album where id = p_id;
  if h is null or not public.bv_is_kin(h) then raise exception '가족만 고를 수 있어요'; end if;
  if p_week is null then update public.bv_album set slot_week = null where id = p_id; return; end if;
  if p_week < 1 or p_week > 42 then raise exception '주수가 맞지 않아요'; end if;
  update public.bv_album set slot_week = null where house_id = h and slot_week = p_week and id <> p_id;
  update public.bv_album set slot_week = p_week where id = p_id;
end $$;
grant execute on function public.bv_set_week_photo(bigint, int) to authenticated;
select 'v24 ok' as result;
