-- v7: 월 골목 대신 테마 장소 · 귓속말 · 마을별 엄마 사랑방 채팅

-- 1) 장소: lane 1~12를 장소 6곳(왼쪽/오른쪽)으로 써요. 1·7 벚꽃 언덕, 2·8 해바라기 들판, 3·9 숲속 오솔길, 4·10 별빛 호수, 5·11 단풍 마을, 6·12 구름 목장
drop function if exists public.bv_create_house(text, date, text, text);
create or replace function public.bv_create_house(p_nick text, p_due date, p_style text, p_name text, p_place int default null)
returns table (id uuid, invite text) language plpgsql security definer set search_path = public as $$
declare h public.bv_houses; v int; pl int; a int; b int; l int; s int;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  if (select count(*) from public.bv_houses where owner = auth.uid()) >= 3 then raise exception '집은 한 사람당 3채까지 만들 수 있어요'; end if;
  if p_due < current_date - 14 or p_due > current_date + 300 then raise exception '예정일을 다시 확인해 주세요'; end if;
  v := extract(year from p_due);
  perform pg_advisory_xact_lock(v * 100);
  pl := case when p_place between 1 and 6 then p_place end;
  if pl is not null and (select count(*) from public.bv_houses x where x.village = v and x.lane in (pl, pl + 6)) >= 18 then pl := null; end if;
  if pl is null then
    select g into pl from generate_series(1, 6) g
      order by (select count(*) from public.bv_houses x where x.village = v and x.lane in (g, g + 6)), g limit 1;
  end if;
  select count(*) into a from public.bv_houses x where x.village = v and x.lane = pl;
  select count(*) into b from public.bv_houses x where x.village = v and x.lane = pl + 6;
  l := case when b < a then pl + 6 else pl end;
  select coalesce(max(x.slot) + 1, 0) into s from public.bv_houses x where x.village = v and x.lane = l;
  insert into public.bv_houses (nick, due, village, lane, slot, style, owner)
    values (left(trim(p_nick), 10), p_due, v, l, s, coalesce(nullif(p_style, ''), 'mushroom'), auth.uid()) returning * into h;
  insert into public.bv_members (house_id, uid, name, look, is_mom) values (h.id, auth.uid(), left(coalesce(nullif(trim(p_name), ''), trim(p_nick) || ' 엄마'), 12), 'peach', true);
  return query select h.id, h.invite;
end $$;
revoke all on function public.bv_create_house(text, date, text, text, int) from public, anon;
grant execute on function public.bv_create_house(text, date, text, text, int) to authenticated;

-- 2) 귓속말: 보낸 사람과 받는 사람만 봐요
create table if not exists public.bv_whispers (
  id bigint generated always as identity primary key,
  from_uid uuid not null default auth.uid(),
  to_uid uuid not null,
  from_name text not null default '' check (char_length(from_name) <= 12),
  body text not null check (char_length(body) between 1 and 120),
  created_at timestamptz not null default now()
);
create index if not exists bv_whispers_to on public.bv_whispers (to_uid, created_at);
create index if not exists bv_whispers_from on public.bv_whispers (from_uid, created_at);
alter table public.bv_whispers enable row level security;
drop policy if exists "see my whispers" on public.bv_whispers;
create policy "see my whispers" on public.bv_whispers for select to authenticated using (to_uid = auth.uid() or from_uid = auth.uid());
drop policy if exists "send whisper" on public.bv_whispers;
create policy "send whisper" on public.bv_whispers for insert to authenticated with check (from_uid = auth.uid() and to_uid <> auth.uid());
revoke all on public.bv_whispers from anon, authenticated;
grant select, insert on public.bv_whispers to authenticated;

-- 3) 엄마 사랑방: 그 마을(예정일 해)에 집이 있는 엄마만 읽고 써요. 대화는 저장돼요
create or replace function public.bv_is_village_mom(v int) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_houses x where x.village = v and x.owner = auth.uid() and not x.closed);
$$;
grant execute on function public.bv_is_village_mom(int) to authenticated;
create table if not exists public.bv_chat (
  id bigint generated always as identity primary key,
  village int not null,
  uid uuid not null default auth.uid(),
  name text not null default '' check (char_length(name) <= 16),
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists bv_chat_village on public.bv_chat (village, created_at);
alter table public.bv_chat enable row level security;
drop policy if exists "moms read" on public.bv_chat;
create policy "moms read" on public.bv_chat for select to authenticated using (public.bv_is_village_mom(village));
drop policy if exists "moms talk" on public.bv_chat;
create policy "moms talk" on public.bv_chat for insert to authenticated with check (uid = auth.uid() and public.bv_is_village_mom(village));
drop policy if exists "remove my talk" on public.bv_chat;
create policy "remove my talk" on public.bv_chat for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_chat from anon, authenticated;
grant select, insert, delete on public.bv_chat to authenticated;

-- 이름은 서버가 정해요(그 마을 내 집의 엄마 이름표), 그리고 1분에 20개까지
create or replace function public.bv_talk_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare recent int; nm text;
begin
  if tg_table_name = 'bv_chat' then
    select count(*) into recent from public.bv_chat where uid = auth.uid() and created_at > now() - interval '1 minute';
    if recent >= 20 then raise exception '잠시 후에 다시 해주세요'; end if;
    select m.name into nm from public.bv_members m join public.bv_houses x on x.id = m.house_id
      where m.uid = auth.uid() and m.is_mom and x.village = new.village order by m.created_at limit 1;
    new.uid := auth.uid(); new.name := left(coalesce(nm, '엄마'), 16); new.created_at := now();
  else
    select count(*) into recent from public.bv_whispers where from_uid = auth.uid() and created_at > now() - interval '1 minute';
    if recent >= 30 then raise exception '잠시 후에 다시 해주세요'; end if;
    new.from_uid := auth.uid(); new.created_at := now();
  end if;
  return new;
end $$;
drop trigger if exists bv_talk_guard on public.bv_chat;
create trigger bv_talk_guard before insert on public.bv_chat for each row execute function public.bv_talk_guard();
drop trigger if exists bv_talk_guard on public.bv_whispers;
create trigger bv_talk_guard before insert on public.bv_whispers for each row execute function public.bv_talk_guard();

-- 실시간으로 받기
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bv_chat') then alter publication supabase_realtime add table public.bv_chat; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bv_whispers') then alter publication supabase_realtime add table public.bv_whispers; end if;
end $$;
