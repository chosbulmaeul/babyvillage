-- v8: 아기별 거리 놀거리 — 소원 분수 · 이름 투표 · 오늘의 별 · 별 소품 · 가족 별자리 · 출산 축하 전광판

-- 1) 소원 분수: 가족이 아기에게 비는 소원 (가족만 봐요, 추억 극장에도 나와요)
create table if not exists public.bv_wishes (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 12),
  body text not null check (char_length(body) between 1 and 60),
  week int,
  owner uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists bv_wishes_house on public.bv_wishes (house_id, created_at);
alter table public.bv_wishes enable row level security;
drop policy if exists "see wishes" on public.bv_wishes;
create policy "see wishes" on public.bv_wishes for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "make wish" on public.bv_wishes;
create policy "make wish" on public.bv_wishes for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "remove wish" on public.bv_wishes;
create policy "remove wish" on public.bv_wishes for delete to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_wishes from anon, authenticated;
grant select, insert, delete on public.bv_wishes to authenticated;
drop trigger if exists bv_guard on public.bv_wishes;
create trigger bv_guard before insert on public.bv_wishes for each row execute function public.bv_guard();

-- 2) 아기 이름 투표: 엄마가 후보를 올리고, 가족이 하트로 투표해요
create table if not exists public.bv_names (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 10),
  created_at timestamptz not null default now()
);
create index if not exists bv_names_house on public.bv_names (house_id);
alter table public.bv_names enable row level security;
drop policy if exists "see names" on public.bv_names;
create policy "see names" on public.bv_names for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "mom adds name" on public.bv_names;
create policy "mom adds name" on public.bv_names for insert to authenticated with check (public.bv_is_mom(house_id) and (select count(*) from public.bv_names n where n.house_id = bv_names.house_id) < 12);
drop policy if exists "mom removes name" on public.bv_names;
create policy "mom removes name" on public.bv_names for delete to authenticated using (public.bv_is_mom(house_id));
revoke all on public.bv_names from anon, authenticated;
grant select, insert, delete on public.bv_names to authenticated;

create or replace function public.bv_name_house(n bigint) returns uuid language sql stable security definer set search_path = public as $$
  select house_id from public.bv_names where id = n;
$$;
grant execute on function public.bv_name_house(bigint) to authenticated;
create table if not exists public.bv_name_votes (
  name_id bigint not null references public.bv_names(id) on delete cascade,
  uid uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (name_id, uid)
);
alter table public.bv_name_votes enable row level security;
drop policy if exists "see votes" on public.bv_name_votes;
create policy "see votes" on public.bv_name_votes for select to authenticated using (public.bv_is_family(public.bv_name_house(name_id)));
drop policy if exists "vote" on public.bv_name_votes;
create policy "vote" on public.bv_name_votes for insert to authenticated with check (uid = auth.uid() and public.bv_is_member(public.bv_name_house(name_id)));
drop policy if exists "unvote" on public.bv_name_votes;
create policy "unvote" on public.bv_name_votes for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_name_votes from anon, authenticated;
grant select, insert, delete on public.bv_name_votes to authenticated;

-- 3) 오늘의 별: 거리에 하루 5개. 주운 별로 별 소품을 놓아요 (서버가 날짜와 잔액을 확인해요)
create table if not exists public.bv_stars (
  uid uuid not null,
  day date not null,
  idx int not null check (idx between 0 and 4),
  primary key (uid, day, idx)
);
create table if not exists public.bv_star_spend (
  id bigint generated always as identity primary key,
  uid uuid not null,
  amount int not null check (amount > 0),
  kind text not null,
  created_at timestamptz not null default now()
);
alter table public.bv_stars enable row level security;
alter table public.bv_star_spend enable row level security;
drop policy if exists "my stars" on public.bv_stars;
create policy "my stars" on public.bv_stars for select to authenticated using (uid = auth.uid());
drop policy if exists "my spend" on public.bv_star_spend;
create policy "my spend" on public.bv_star_spend for select to authenticated using (uid = auth.uid());
revoke all on public.bv_stars, public.bv_star_spend from anon, authenticated;
grant select on public.bv_stars, public.bv_star_spend to authenticated;

create or replace function public.bv_star_balance() returns int language sql stable security definer set search_path = public as $$
  select (select count(*) from public.bv_stars where uid = auth.uid())::int - coalesce((select sum(amount) from public.bv_star_spend where uid = auth.uid()), 0)::int;
$$;
grant execute on function public.bv_star_balance() to authenticated;
create or replace function public.bv_pick_star(p_idx int) returns int language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_idx not between 0 and 4 then return public.bv_star_balance(); end if;
  insert into public.bv_stars (uid, day, idx) values (auth.uid(), (now() at time zone 'Asia/Seoul')::date, p_idx) on conflict do nothing;
  return public.bv_star_balance();
end $$;
grant execute on function public.bv_pick_star(int) to authenticated;

alter table public.bv_gifts drop constraint if exists bv_gifts_kind_check;
alter table public.bv_gifts add constraint bv_gifts_kind_check check (kind in (
  'shoe','bear','rattle','balloon','flower','star',
  'tulip','sunflower','sapling','bench','lamp','stones','bunny','parasol',
  'plant','shelf','toybox','rug','lampf','rocking','babychair','drawer',
  'brand','starlamp','moonmobile','starbear'));
-- 별 소품은 아래 함수로만 놓을 수 있어요
drop policy if exists "give gift" on public.bv_gifts;
create policy "give gift" on public.bv_gifts for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id) and kind not in ('starlamp','moonmobile','starbear'));
create or replace function public.bv_star_item(p_house uuid, p_kind text, p_x real, p_z real, p_rot real, p_in_room boolean, p_name text) returns bigint language plpgsql security definer set search_path = public as $$
declare cost int; nid bigint;
begin
  if auth.uid() is null or not public.bv_is_member(p_house) then raise exception '우리 집에만 놓을 수 있어요'; end if;
  cost := case p_kind when 'starlamp' then 3 when 'starbear' then 4 when 'moonmobile' then 5 end;
  if cost is null then raise exception '없는 물건이에요'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if public.bv_star_balance() < cost then raise exception '별이 모자라요. 아기별 거리에서 별을 더 주워 오세요'; end if;
  insert into public.bv_star_spend (uid, amount, kind) values (auth.uid(), cost, p_kind);
  insert into public.bv_gifts (house_id, kind, x, z, rot, in_room, name, owner) values (p_house, p_kind, p_x, p_z, p_rot, p_in_room, left(coalesce(nullif(trim(p_name), ''), '가족'), 12), auth.uid()) returning id into nid;
  return nid;
end $$;
grant execute on function public.bv_star_item(uuid, text, real, real, real, boolean, text) to authenticated;

-- 4) 가족 별자리: 가족 누구든 거리에 온 날마다 별이 하나씩 켜져요
create table if not exists public.bv_sky (
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  day date not null,
  primary key (house_id, day)
);
alter table public.bv_sky enable row level security;
drop policy if exists "see sky" on public.bv_sky;
create policy "see sky" on public.bv_sky for select to authenticated using (public.bv_is_family(house_id));
revoke all on public.bv_sky from anon, authenticated;
grant select on public.bv_sky to authenticated;
create or replace function public.bv_sky_visit(p_house uuid) returns int language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.bv_is_member(p_house) then return 0; end if;
  insert into public.bv_sky (house_id, day) values (p_house, (now() at time zone 'Asia/Seoul')::date) on conflict do nothing;
  return (select count(*) from public.bv_sky where house_id = p_house);
end $$;
grant execute on function public.bv_sky_visit(uuid) to authenticated;

-- 5) 출산 축하 전광판: 엄마가 알리면 모든 마을 거리 전광판에 떠요. 누구나 축하 하트를 보낼 수 있어요
alter table public.bv_houses add column if not exists born_on date;
grant select (born_on) on public.bv_houses to anon, authenticated;
create or replace function public.bv_born(p_house uuid, p_on date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_mom(p_house) then raise exception '엄마만 알릴 수 있어요'; end if;
  if p_on is not null and (p_on > (now() at time zone 'Asia/Seoul')::date or p_on < (now() at time zone 'Asia/Seoul')::date - 60) then raise exception '날짜를 다시 확인해 주세요'; end if;
  update public.bv_houses set born_on = p_on where id = p_house;
end $$;
grant execute on function public.bv_born(uuid, date) to authenticated;
create table if not exists public.bv_cheers (
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  uid uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (house_id, uid)
);
alter table public.bv_cheers enable row level security;
drop policy if exists "see cheers" on public.bv_cheers;
create policy "see cheers" on public.bv_cheers for select to authenticated using (true);
drop policy if exists "cheer" on public.bv_cheers;
create policy "cheer" on public.bv_cheers for insert to authenticated with check (uid = auth.uid() and exists (select 1 from public.bv_houses x where x.id = house_id and x.born_on is not null and not x.closed));
revoke all on public.bv_cheers from anon, authenticated;
grant select, insert on public.bv_cheers to authenticated;
