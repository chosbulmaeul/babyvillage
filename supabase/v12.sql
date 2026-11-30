-- v12: 앨범 사진은 계속 올릴 수 있게 (한 시간 300장까지만 막아요) · 가족 이름표를 "아기이름 + 호칭"으로
create or replace function public.bv_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; recent int;
begin
  if auth.uid() is null then return new; end if;
  lim := case tg_table_name when 'bv_gifts' then 120 when 'bv_album' then 300 else 15 end;
  execute format('select count(*) from public.%I where owner = $1 and created_at > now() - interval ''1 hour''', tg_table_name) into recent using auth.uid();
  if recent >= lim then raise exception '잠시 후에 다시 해주세요'; end if;
  new.owner := auth.uid(); new.week := public.bv_week(new.house_id);
  return new;
end $$;

-- "아빠", "삼촌"처럼 호칭만 적은 가족 이름표 → "콩이 아빠", "콩이 삼촌"
update public.bv_members m set name = left(h.nick || ' ' || m.name, 12)
from public.bv_houses h
where h.id = m.house_id and not m.is_mom
  and m.name ~ '^(아빠|엄마|할머니|할아버지|외할머니|외할아버지|친할머니|친할아버지|삼촌|외삼촌|이모|고모|이모부|고모부|큰아빠|작은아빠|큰엄마|작은엄마|언니|누나|오빠|형|동생|친구|가족)$';
