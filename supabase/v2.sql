-- v2: 가족 모두 정원·집 안 꾸미기, 벽지·바닥, 아이템 방향
alter table public.bv_gifts drop constraint if exists bv_gifts_kind_check;
alter table public.bv_gifts add constraint bv_gifts_kind_check check (kind in (
  'shoe','bear','rattle','balloon','flower','star',                                   -- 선물 (이름표 붙음)
  'tulip','sunflower','sapling','bench','lamp','stones','bunny','parasol',             -- 정원
  'plant','shelf','toybox','rug','lampf','rocking','babychair','drawer'));             -- 집 안 가구
alter table public.bv_gifts add column if not exists rot real not null default 0;

alter table public.bv_houses add column if not exists wall text not null default 'cream' check (char_length(wall) <= 12);
alter table public.bv_houses add column if not exists floor text not null default 'oak' check (char_length(floor) <= 12);
grant select (wall, floor) on public.bv_houses to anon, authenticated;

-- 벽지·바닥은 가족 누구나 바꿀 수 있어요
create or replace function public.bv_set_interior(h uuid, p_wall text, p_floor text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_member(h) then raise exception '가족만 꾸밀 수 있어요'; end if;
  update public.bv_houses set wall = coalesce(left(nullif(p_wall, ''), 12), wall), floor = coalesce(left(nullif(p_floor, ''), 12), floor) where id = h;
end $$;
grant execute on function public.bv_set_interior(uuid, text, text) to authenticated;

-- 꾸미기 물건은 가족 누구나 치울 수 있어요. 이름표 붙은 선물은 놓은 사람과 엄마만.
drop policy if exists "remove gift" on public.bv_gifts;
create policy "remove gift" on public.bv_gifts for delete to authenticated using (
  owner = auth.uid() or public.bv_is_mom(house_id)
  or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')));

-- 꾸미기는 자주 하니까 한 시간에 120개까지
create or replace function public.bv_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; recent int;
begin
  if auth.uid() is null then return new; end if;
  lim := case tg_table_name when 'bv_gifts' then 120 else 15 end;
  execute format('select count(*) from public.%I where owner = $1 and created_at > now() - interval ''1 hour''', tg_table_name) into recent using auth.uid();
  if recent >= lim then raise exception '잠시 후에 다시 해주세요'; end if;
  new.owner := auth.uid(); new.week := public.bv_week(new.house_id);
  return new;
end $$;
