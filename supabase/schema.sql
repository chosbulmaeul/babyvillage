-- 아기별 마을: 예정일이 같은 해인 아기들의 집이 한 마을에, 같은 달끼리 한 골목에 모여요.
-- 촛불 마을과 같은 Supabase 프로젝트를 쓰고, 테이블 이름 앞에 bv_ 를 붙여 구분해요.

create table if not exists public.bv_houses (
  id uuid primary key default gen_random_uuid(),
  nick text not null check (char_length(nick) between 1 and 10),          -- 태명
  due date not null,                                                       -- 예정일
  village int not null,                                                    -- 예정일의 해 (2027년생 마을)
  lane int not null check (lane between 1 and 12),                         -- 예정일의 달 (4월 골목)
  slot int not null default 0,                                             -- 골목 안의 몇 번째 집
  style text not null default 'mushroom' check (style in ('mushroom','cloud','star','forest')),
  invite text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  owner uuid default auth.uid(),
  is_demo boolean not null default false,
  closed boolean not null default false,                                   -- 엄마가 집을 쉬게 하면 마을에서 숨겨요
  created_at timestamptz not null default now()
);
create index if not exists bv_houses_lane on public.bv_houses (village, lane, slot);

create table if not exists public.bv_members (
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  uid uuid not null,
  name text not null default '' check (char_length(name) <= 12),
  look text not null default 'peach' check (char_length(look) <= 12),
  is_mom boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (house_id, uid)
);

create table if not exists public.bv_gifts (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  kind text not null check (kind in ('shoe','bear','rattle','balloon','flower','star')),
  x real not null, z real not null,
  in_room boolean not null default false,
  name text not null check (char_length(name) between 1 and 12),
  week int,
  owner uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists bv_gifts_house on public.bv_gifts (house_id);

create table if not exists public.bv_letters (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 12),
  body text not null check (char_length(body) between 1 and 300),
  mom_only boolean not null default false,
  week int,
  owner uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists bv_letters_house on public.bv_letters (house_id, created_at desc);

-- 이 집 가족인지 / 이 집 엄마인지
create or replace function public.bv_is_family(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid())
      or exists (select 1 from public.bv_houses x where x.id = h and x.is_demo);
$$;
create or replace function public.bv_is_member(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_members m where m.house_id = h and m.uid = auth.uid());
$$;
create or replace function public.bv_is_mom(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_houses x where x.id = h and x.owner = auth.uid());
$$;
-- 예정일로 지금 주수 계산
create or replace function public.bv_week(h uuid) returns int language sql stable security definer set search_path = public as $$
  select greatest(0, 40 - ceil((due - current_date) / 7.0)::int) from public.bv_houses where id = h;
$$;
grant execute on function public.bv_is_member(uuid), public.bv_is_family(uuid), public.bv_is_mom(uuid), public.bv_week(uuid) to anon, authenticated;

alter table public.bv_houses enable row level security;
alter table public.bv_members enable row level security;
alter table public.bv_gifts enable row level security;
alter table public.bv_letters enable row level security;

-- 집: 마을 사람 누구나 볼 수 있지만, 초대 코드 칸은 아예 읽을 수 없게 (칸 단위 권한)
drop policy if exists "see houses" on public.bv_houses;
create policy "see houses" on public.bv_houses for select to anon, authenticated using (not closed or owner = auth.uid());
drop policy if exists "mom edits house" on public.bv_houses;
create policy "mom edits house" on public.bv_houses for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
revoke all on public.bv_houses from anon, authenticated;
grant select (id, nick, due, village, lane, slot, style, is_demo, closed, created_at) on public.bv_houses to anon, authenticated;
grant update (style, closed) on public.bv_houses to authenticated;

-- 가족 명단: 같은 집 가족끼리만
drop policy if exists "see family" on public.bv_members;
create policy "see family" on public.bv_members for select to authenticated using (uid = auth.uid() or public.bv_is_family(house_id));
drop policy if exists "edit me" on public.bv_members;
create policy "edit me" on public.bv_members for update to authenticated using (uid = auth.uid()) with check (uid = auth.uid());
drop policy if exists "leave or remove" on public.bv_members;
create policy "leave or remove" on public.bv_members for delete to authenticated using (uid = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_members from anon, authenticated;
grant select on public.bv_members to authenticated;
grant update (name, look) on public.bv_members to authenticated;
grant delete on public.bv_members to authenticated;

-- 선물: 마당 선물은 이웃도 보고(동네가 북적이게), 방 안 선물은 가족만. 놓는 건 가족만.
drop policy if exists "see gifts" on public.bv_gifts;
create policy "see gifts" on public.bv_gifts for select to anon, authenticated using (
  exists (select 1 from public.bv_houses x where x.id = house_id and not x.closed) and (not in_room or public.bv_is_family(house_id)));
drop policy if exists "give gift" on public.bv_gifts;
create policy "give gift" on public.bv_gifts for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "remove gift" on public.bv_gifts;
create policy "remove gift" on public.bv_gifts for delete to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_gifts from anon, authenticated;
grant select on public.bv_gifts to anon, authenticated;
grant insert, delete on public.bv_gifts to authenticated;

-- 편지: 가족만 읽고, "엄마만 보기"는 엄마와 쓴 사람만
drop policy if exists "read letters" on public.bv_letters;
create policy "read letters" on public.bv_letters for select to authenticated using (
  public.bv_is_family(house_id) and (not mom_only or owner = auth.uid() or public.bv_is_mom(house_id)));
drop policy if exists "write letter" on public.bv_letters;
create policy "write letter" on public.bv_letters for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "remove letter" on public.bv_letters;
create policy "remove letter" on public.bv_letters for delete to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_letters from anon, authenticated;
grant select on public.bv_letters to authenticated;
grant insert, delete on public.bv_letters to authenticated;

-- 선물·편지: 주수 기록, 주인 고정, 한 시간 횟수 제한
create or replace function public.bv_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; recent int;
begin
  if auth.uid() is null then return new; end if;
  lim := case tg_table_name when 'bv_gifts' then 30 else 15 end;
  execute format('select count(*) from public.%I where owner = $1 and created_at > now() - interval ''1 hour''', tg_table_name) into recent using auth.uid();
  if recent >= lim then raise exception '잠시 후에 다시 해주세요'; end if;
  new.owner := auth.uid(); new.week := public.bv_week(new.house_id);
  return new;
end $$;
drop trigger if exists bv_guard on public.bv_gifts;
create trigger bv_guard before insert on public.bv_gifts for each row execute function public.bv_guard();
drop trigger if exists bv_guard on public.bv_letters;
create trigger bv_guard before insert on public.bv_letters for each row execute function public.bv_guard();

-- 엄마가 집 만들기: 마을·골목·번지를 정해 주고, 엄마를 첫 가족으로
create or replace function public.bv_create_house(p_nick text, p_due date, p_style text, p_name text)
returns table (id uuid, invite text) language plpgsql security definer set search_path = public as $$
declare h public.bv_houses; v int; l int; s int;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  if (select count(*) from public.bv_houses where owner = auth.uid()) >= 3 then raise exception '집은 한 사람당 3채까지 만들 수 있어요'; end if;
  if p_due < current_date - 14 or p_due > current_date + 300 then raise exception '예정일을 다시 확인해 주세요'; end if;
  v := extract(year from p_due); l := extract(month from p_due);
  perform pg_advisory_xact_lock(v * 100 + l);
  select coalesce(max(x.slot) + 1, 0) into s from public.bv_houses x where x.village = v and x.lane = l;
  insert into public.bv_houses (nick, due, village, lane, slot, style, owner)
    values (left(trim(p_nick), 10), p_due, v, l, s, coalesce(nullif(p_style, ''), 'mushroom'), auth.uid()) returning * into h;
  insert into public.bv_members (house_id, uid, name, look, is_mom) values (h.id, auth.uid(), left(coalesce(nullif(trim(p_name), ''), trim(p_nick) || ' 엄마'), 12), 'peach', true);
  return query select h.id, h.invite;
end $$;
grant execute on function public.bv_create_house(text, date, text, text) to authenticated;

-- 엄마만 초대 코드를 다시 볼 수 있어요
create or replace function public.bv_invite(h uuid) returns text language sql stable security definer set search_path = public as $$
  select invite from public.bv_houses where id = h and owner = auth.uid();
$$;
grant execute on function public.bv_invite(uuid) to authenticated;

-- 초대 링크로 무슨 집인지 미리 보기 (태명과 주수만)
create or replace function public.bv_peek(p_invite text) returns table (id uuid, nick text, due date, village int, lane int) language sql stable security definer set search_path = public as $$
  select id, nick, due, village, lane from public.bv_houses where invite = p_invite and not closed;
$$;
grant execute on function public.bv_peek(text) to anon, authenticated;

-- 초대 링크로 가족 되기
create or replace function public.bv_join(p_invite text, p_name text, p_look text) returns uuid language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  select id into r from public.bv_houses where invite = p_invite and not closed;
  if r is null then raise exception '초대 링크가 맞지 않아요'; end if;
  if (select count(*) from public.bv_members where house_id = r) >= 60 then raise exception '이 집은 가족이 꽉 찼어요'; end if;
  insert into public.bv_members (house_id, uid, name, look) values (r, auth.uid(), left(coalesce(nullif(trim(p_name), ''), '가족'), 12), left(coalesce(p_look, 'mint'), 12))
    on conflict (house_id, uid) do update set name = excluded.name, look = excluded.look;
  return r;
end $$;
grant execute on function public.bv_join(text, text, text) to authenticated;

-- 시연용 이웃 집 (예시 표시)
insert into public.bv_houses (nick, due, village, lane, slot, style, owner, is_demo)
select * from (values
  ('봄이', date '2027-03-12', 2027, 3, 0, 'cloud', null::uuid, true),
  ('단비', date '2027-02-03', 2027, 2, 0, 'star', null::uuid, true),
  ('도토리', date '2027-05-20', 2027, 5, 0, 'forest', null::uuid, true),
  ('꿀벌이', date '2027-01-08', 2027, 1, 0, 'mushroom', null::uuid, true),
  ('해님이', date '2027-04-02', 2027, 4, 0, 'cloud', null::uuid, true),
  ('별이', date '2027-04-25', 2027, 4, 1, 'star', null::uuid, true)
) d(nick, due, village, lane, slot, style, owner, is_demo)
where not exists (select 1 from public.bv_houses where is_demo);

insert into public.bv_gifts (house_id, kind, x, z, name)
select h.id, g.kind, g.x, g.z, g.name from public.bv_houses h
join (values ('봄이','bear',-2.4,4.2,'봄이 이모'), ('봄이','balloon',2.2,5.6,'외할머니'), ('해님이','flower',-1.8,5.0,'아빠 친구'), ('별이','rattle',1.6,4.6,'큰엄마'), ('도토리','star',-2.6,5.4,'할아버지'))
  g(nick, kind, x, z, name) on g.nick = h.nick
where h.is_demo and not exists (select 1 from public.bv_gifts g2 where g2.house_id = h.id);
