-- v13: 가족 대화방 · 차단 · 신고 · 귓속말 차단 반영 · 소원 편집/숨기기

-- 1) 우리 가족 대화방: 그 집 가족(멤버)만 읽고 써요
create table if not exists public.bv_famchat (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  uid uuid not null default auth.uid(),
  name text not null default '' check (char_length(name) <= 16),
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists bv_famchat_house on public.bv_famchat (house_id, created_at);
alter table public.bv_famchat enable row level security;
drop policy if exists "family reads" on public.bv_famchat;
create policy "family reads" on public.bv_famchat for select to authenticated using (public.bv_is_member(house_id));
drop policy if exists "family talks" on public.bv_famchat;
create policy "family talks" on public.bv_famchat for insert to authenticated with check (uid = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "remove my family talk" on public.bv_famchat;
create policy "remove my family talk" on public.bv_famchat for delete to authenticated using (uid = auth.uid() or public.bv_is_parent(house_id));
revoke all on public.bv_famchat from anon, authenticated;
grant select, insert, delete on public.bv_famchat to authenticated;

create or replace function public.bv_fam_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare recent int; nm text;
begin
  select count(*) into recent from public.bv_famchat where uid = auth.uid() and created_at > now() - interval '1 minute';
  if recent >= 30 then raise exception '잠시 후에 다시 해주세요'; end if;
  select m.name into nm from public.bv_members m where m.house_id = new.house_id and m.uid = auth.uid();
  new.uid := auth.uid(); new.name := left(coalesce(nullif(nm, ''), '가족'), 16); new.created_at := now();
  return new;
end $$;
drop trigger if exists bv_fam_guard on public.bv_famchat;
create trigger bv_fam_guard before insert on public.bv_famchat for each row execute function public.bv_fam_guard();

-- 2) 차단: 내가 차단한 사람 목록 (나만 봐요)
create table if not exists public.bv_blocks (
  uid uuid not null default auth.uid(),
  blocked uuid not null,
  created_at timestamptz not null default now(),
  primary key (uid, blocked)
);
alter table public.bv_blocks enable row level security;
drop policy if exists "my blocks" on public.bv_blocks;
create policy "my blocks" on public.bv_blocks for select to authenticated using (uid = auth.uid());
drop policy if exists "add block" on public.bv_blocks;
create policy "add block" on public.bv_blocks for insert to authenticated with check (uid = auth.uid() and blocked <> auth.uid());
drop policy if exists "remove block" on public.bv_blocks;
create policy "remove block" on public.bv_blocks for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_blocks from anon, authenticated;
grant select, insert, delete on public.bv_blocks to authenticated;

-- 3) 신고: 넣기만 할 수 있어요 (운영자가 대시보드에서 확인)
create table if not exists public.bv_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid(),
  target uuid,
  kind text not null check (char_length(kind) <= 20),
  place text not null default '' check (char_length(place) <= 30),
  quote text not null default '' check (char_length(quote) <= 300),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
alter table public.bv_reports enable row level security;
drop policy if exists "send report" on public.bv_reports;
create policy "send report" on public.bv_reports for insert to authenticated with check (reporter = auth.uid());
revoke all on public.bv_reports from anon, authenticated;
grant insert on public.bv_reports to authenticated;
create or replace function public.bv_report_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.bv_reports where reporter = auth.uid() and created_at > now() - interval '1 hour') >= 10 then raise exception '신고는 한 시간에 10번까지 할 수 있어요'; end if;
  new.reporter := auth.uid(); new.created_at := now(); return new;
end $$;
drop trigger if exists bv_report_guard on public.bv_reports;
create trigger bv_report_guard before insert on public.bv_reports for each row execute function public.bv_report_guard();

-- 4) 귓속말: 나를 차단한 사람에게는 보낼 수 없어요
drop policy if exists "send whisper" on public.bv_whispers;
create policy "send whisper" on public.bv_whispers for insert to authenticated with check (
  from_uid = auth.uid() and to_uid <> auth.uid()
  and not exists (select 1 from public.bv_blocks b where b.uid = to_uid and b.blocked = auth.uid()));
-- 엄마 사랑방: 차단은 각자 화면에서 가려요 (서버는 그대로)

-- 5) 소원 분수: 추억 극장에서 고치고 숨길 수 있게
alter table public.bv_wishes add column if not exists hidden boolean not null default false;
drop policy if exists "edit wish" on public.bv_wishes;
create policy "edit wish" on public.bv_wishes for update to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id)) with check (owner = auth.uid() or public.bv_is_parent(house_id));
grant update (body, hidden) on public.bv_wishes to authenticated;

-- 실시간
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bv_famchat') then alter publication supabase_realtime add table public.bv_famchat; end if;
end $$;

select 'v13 ok' as result;
