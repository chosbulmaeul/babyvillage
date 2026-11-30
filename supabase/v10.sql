-- v10: 별빛 해변 한정 소품(별로 사서 가방에 담고, 집에 놓기) · 작은 사원 소원 게시판

-- 1) 해변 소품 종류 추가
alter table public.bv_gifts drop constraint if exists bv_gifts_kind_check;
alter table public.bv_gifts add constraint bv_gifts_kind_check check (kind in (
  'shoe','bear','rattle','balloon','flower','star',
  'tulip','sunflower','sapling','bench','lamp','stones','bunny','parasol',
  'plant','shelf','toybox','rug','lampf','rocking','babychair','drawer',
  'brand','starlamp','moonmobile','starbear',
  'b_surf','b_palm','b_lantern','b_shelllamp','b_turtle','b_hammock','b_beanbag','b_dream'));
drop policy if exists "give gift" on public.bv_gifts;
create policy "give gift" on public.bv_gifts for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id)
  and kind not in ('starlamp','moonmobile','starbear','b_surf','b_palm','b_lantern','b_shelllamp','b_turtle','b_hammock','b_beanbag','b_dream'));

-- 2) 내 가방 (산 해변 소품)
create table if not exists public.bv_bag (
  uid uuid not null default auth.uid(),
  kind text not null,
  qty int not null default 0 check (qty >= 0 and qty <= 99),
  primary key (uid, kind)
);
alter table public.bv_bag enable row level security;
drop policy if exists "see my bag" on public.bv_bag;
create policy "see my bag" on public.bv_bag for select to authenticated using (uid = auth.uid());
revoke all on public.bv_bag from anon, authenticated;
grant select on public.bv_bag to authenticated;

create or replace function public.bv_beach_price(p_kind text) returns int language sql immutable as $$
  select case p_kind when 'b_lantern' then 2 when 'b_dream' then 2 when 'b_surf' then 3 when 'b_palm' then 3 when 'b_turtle' then 3
    when 'b_beanbag' then 3 when 'b_shelllamp' then 4 when 'b_hammock' then 6 end;
$$;
-- 별빛 해변 가게에서 사기 (별로 계산 → 가방에 +1)
create or replace function public.bv_buy_beach(p_kind text) returns int language plpgsql security definer set search_path = public as $$
declare cost int; q int;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  cost := public.bv_beach_price(p_kind);
  if cost is null then raise exception '없는 물건이에요'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if public.bv_star_balance() < cost then raise exception '별이 모자라요. 아기별 거리에서 별을 더 주워 오세요'; end if;
  if coalesce((select qty from public.bv_bag where uid = auth.uid() and kind = p_kind), 0) >= 99 then raise exception '가방이 가득 찼어요'; end if;
  insert into public.bv_star_spend (uid, amount, kind) values (auth.uid(), cost, p_kind);
  insert into public.bv_bag (uid, kind, qty) values (auth.uid(), p_kind, 1)
    on conflict (uid, kind) do update set qty = public.bv_bag.qty + 1 returning qty into q;
  return q;
end $$;
grant execute on function public.bv_buy_beach(text) to authenticated;
-- 가방에서 꺼내 집에 놓기 (가방 -1)
create or replace function public.bv_beach_item(p_house uuid, p_kind text, p_x real, p_z real, p_rot real, p_in_room boolean, p_name text) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; q int;
begin
  if auth.uid() is null or not public.bv_is_member(p_house) then raise exception '우리 집에만 놓을 수 있어요'; end if;
  if public.bv_beach_price(p_kind) is null then raise exception '없는 물건이에요'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  update public.bv_bag set qty = qty - 1 where uid = auth.uid() and kind = p_kind and qty > 0 returning qty into q;
  if q is null then raise exception '가방에 없어요. 별빛 해변 가게에서 사 와요'; end if;
  insert into public.bv_gifts (house_id, kind, x, z, rot, in_room, name, owner) values (p_house, p_kind, p_x, p_z, p_rot, p_in_room, left(coalesce(nullif(trim(p_name), ''), '가족'), 12), auth.uid()) returning id into nid;
  return nid;
end $$;
grant execute on function public.bv_beach_item(uuid, text, real, real, real, boolean, text) to authenticated;

-- 3) 작은 사원 소원 게시판 (모두가 함께 읽어요)
create table if not exists public.bv_temple (
  id bigserial primary key,
  uid uuid not null default auth.uid(),
  name text not null,
  body text not null check (char_length(body) between 1 and 80),
  created_at timestamptz not null default now()
);
create index if not exists bv_temple_recent on public.bv_temple (created_at desc);
alter table public.bv_temple enable row level security;
drop policy if exists "see temple" on public.bv_temple;
create policy "see temple" on public.bv_temple for select to authenticated using (true);
drop policy if exists "remove my wish" on public.bv_temple;
create policy "remove my wish" on public.bv_temple for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_temple from anon, authenticated;
grant select, delete on public.bv_temple to authenticated;
create or replace function public.bv_temple_wish(p_name text, p_body text) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; b text := trim(coalesce(p_body, ''));
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  if char_length(b) < 1 then raise exception '소원을 적어 주세요'; end if;
  if (select count(*) from public.bv_temple where uid = auth.uid() and created_at > now() - interval '1 day') >= 5 then raise exception '소원은 하루에 다섯 번까지 빌 수 있어요'; end if;
  insert into public.bv_temple (uid, name, body) values (auth.uid(), left(coalesce(nullif(trim(p_name), ''), '아기별 엄마'), 12), left(b, 80)) returning id into nid;
  return nid;
end $$;
grant execute on function public.bv_temple_wish(text, text) to authenticated;
