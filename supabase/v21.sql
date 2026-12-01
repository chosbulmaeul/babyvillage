-- v21: 콩알 게시판 (공지 · 오류 제보 · 이런 거 만들어 주세요)
create table if not exists public.bv_board (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('notice', 'bug', 'idea')),
  uid uuid not null default auth.uid(),
  name text not null default '' check (char_length(name) <= 12),
  title text not null default '' check (char_length(title) <= 40),
  body text not null check (char_length(body) between 1 and 600),
  reply text check (char_length(reply) <= 600),
  status text not null default 'new' check (status in ('new', 'doing', 'done', 'no')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists bv_board_kind on public.bv_board (kind, created_at desc);
create table if not exists public.bv_board_likes (post_id bigint not null references public.bv_board(id) on delete cascade, uid uuid not null default auth.uid(), primary key (post_id, uid));

create or replace function public.bv_is_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.bv_admins where uid = auth.uid()); $$;
grant execute on function public.bv_is_admin() to anon, authenticated;

alter table public.bv_board enable row level security;
alter table public.bv_board_likes enable row level security;
drop policy if exists "read board" on public.bv_board;
-- 공지와 아이디어는 모두가, 오류 제보는 쓴 사람과 관리자만 봐요
create policy "read board" on public.bv_board for select to anon, authenticated using ((not hidden and kind in ('notice', 'idea')) or uid = auth.uid() or public.bv_is_admin());
drop policy if exists "delete own post" on public.bv_board;
create policy "delete own post" on public.bv_board for delete to authenticated using (uid = auth.uid() or public.bv_is_admin());
revoke all on public.bv_board from anon, authenticated;
grant select on public.bv_board to anon, authenticated;
grant delete on public.bv_board to authenticated;

drop policy if exists "read likes" on public.bv_board_likes;
create policy "read likes" on public.bv_board_likes for select to anon, authenticated using (true);
drop policy if exists "like" on public.bv_board_likes;
create policy "like" on public.bv_board_likes for insert to authenticated with check (uid = auth.uid());
drop policy if exists "unlike" on public.bv_board_likes;
create policy "unlike" on public.bv_board_likes for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_board_likes from anon, authenticated;
grant select on public.bv_board_likes to anon, authenticated;
grant insert, delete on public.bv_board_likes to authenticated;

-- 글쓰기: 하루 5개까지, 공지는 관리자만
create or replace function public.bv_board_post(p_kind text, p_title text, p_body text, p_name text) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 해 주세요'; end if;
  if p_kind not in ('notice', 'bug', 'idea') then raise exception '잘못된 글 종류예요'; end if;
  if p_kind = 'notice' and not public.bv_is_admin() then raise exception '공지는 운영자만 쓸 수 있어요'; end if;
  if not public.bv_is_admin() and (select count(*) from public.bv_board where uid = auth.uid() and created_at > now() - interval '1 day') >= 5 then raise exception '오늘은 글을 충분히 남겼어요. 내일 또 들려 주세요'; end if;
  insert into public.bv_board (kind, uid, name, title, body) values (p_kind, auth.uid(), left(coalesce(nullif(trim(p_name), ''), '콩알 가족'), 12), left(coalesce(trim(p_title), ''), 40), left(trim(p_body), 600)) returning id into nid;
  return nid;
end $$;
grant execute on function public.bv_board_post(text, text, text, text) to authenticated;

-- 운영자 답변 · 진행 상태 · 숨기기
create or replace function public.bv_board_reply(p_id bigint, p_reply text, p_status text, p_hidden boolean default false) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_admin() then raise exception '운영자만 답할 수 있어요'; end if;
  update public.bv_board set reply = nullif(left(trim(coalesce(p_reply, '')), 600), ''), status = coalesce(p_status, status), hidden = coalesce(p_hidden, false) where id = p_id;
end $$;
grant execute on function public.bv_board_reply(bigint, text, text, boolean) to authenticated;

-- 첫 공지
insert into public.bv_board (kind, uid, name, title, body)
select 'notice', '00000000-0000-0000-0000-000000000000', '콩알집', '콩알집에 오신 걸 환영해요 🌱', '콩알집은 뱃속부터 쭉, 우리 아기 성장 앨범을 가족과 함께 만드는 곳이에요. 모든 서비스는 무료예요.' || chr(10) || chr(10) || '불편한 점은 "🐞 오류 제보"에, 갖고 싶은 장소나 기능은 "💡 이런 거 만들어 주세요"에 남겨 주세요. 하나하나 읽고, 최대한 반영해서 만들어 드릴게요!'
where not exists (select 1 from public.bv_board where kind = 'notice');
select 'v21 ok' as result;
