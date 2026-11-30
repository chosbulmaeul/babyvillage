-- v17: 집 지우기 · 집에서 나가기 · 내 기록 모두 지우기 (개인정보 삭제)
create or replace function public.bv_delete_house(p_house uuid) returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.bv_is_mom(p_house) then raise exception '집을 만든 엄마만 지울 수 있어요'; end if;
  for r in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'house_id' and table_name like 'bv\_%' and table_name <> 'bv_houses' loop
    execute format('delete from public.%I where house_id = $1', r.table_name) using p_house;
  end loop;
  delete from public.bv_houses where id = p_house;
end $$;
grant execute on function public.bv_delete_house(uuid) to authenticated;

create or replace function public.bv_leave_house(p_house uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if public.bv_is_mom(p_house) then raise exception '엄마는 나가는 대신 집을 지울 수 있어요'; end if;
  delete from public.bv_members where house_id = p_house and uid = auth.uid();
end $$;
grant execute on function public.bv_leave_house(uuid) to authenticated;

create or replace function public.bv_delete_me() returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r record;
begin
  if me is null then raise exception '잠시 후 다시 해 주세요'; end if;
  if exists (select 1 from public.bv_houses where owner = me) then raise exception '먼저 내가 만든 집을 지워 주세요'; end if;
  for r in select * from (values ('bv_album','owner'),('bv_photos','owner'),('bv_letters','owner'),('bv_wishes','owner'),('bv_gifts','owner'),('bv_firsts','owner'),
      ('bv_famchat','uid'),('bv_chat','uid'),('bv_temple','uid'),('bv_stars','uid'),('bv_bag','uid'),('bv_name_votes','uid'),('bv_cheers','uid'),('bv_shop_events','uid'),
      ('bv_whispers','from_uid'),('bv_whispers','to_uid'),('bv_blocks','uid'),('bv_blocks','blocked'),('bv_members','uid')) as t(tb, col) loop
    if to_regclass('public.' || r.tb) is not null and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.tb and column_name = r.col) then
      execute format('delete from public.%I where %I = $1', r.tb, r.col) using me;
    end if;
  end loop;
  begin delete from auth.users where id = me; exception when others then null; end;
end $$;
grant execute on function public.bv_delete_me() to authenticated;
select 'v17 ok' as result;
