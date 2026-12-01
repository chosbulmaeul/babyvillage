-- v24: 앨범 사진은 가족만 올려요 (초대받은 친구·지인은 구경만)
create or replace function public.bv_is_kin(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid() and not m.is_friend);
$$;
grant execute on function public.bv_is_kin(uuid) to authenticated;
drop policy if exists "add album" on public.bv_album;
create policy "add album" on public.bv_album for insert to authenticated with check (owner = auth.uid() and public.bv_is_kin(house_id));
select 'v24 ok' as result;
