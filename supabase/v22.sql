-- v22: 이번 주의 한 장 고르기 · 빼기 (가족 누구나)
create or replace function public.bv_set_week_photo(p_id bigint, p_week int) returns void language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select house_id into h from public.bv_album where id = p_id;
  if h is null or not public.bv_is_member(h) then raise exception '가족만 고를 수 있어요'; end if;
  if p_week is null then update public.bv_album set slot_week = null where id = p_id; return; end if;
  if p_week < 1 or p_week > 42 then raise exception '주수가 맞지 않아요'; end if;
  update public.bv_album set slot_week = null where house_id = h and slot_week = p_week and id <> p_id;
  update public.bv_album set slot_week = p_week where id = p_id;
end $$;
grant execute on function public.bv_set_week_photo(bigint, int) to authenticated;
select 'v22 ok' as result;
