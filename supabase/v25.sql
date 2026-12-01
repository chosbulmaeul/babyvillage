-- v25: 운영자 표시 · 운영자 사칭 이름 막기
-- 누가 운영자인지 (캐릭터에 날개를 달기 위해, 계정 번호만 공개)
create or replace function public.bv_admin_uids() returns setof uuid language sql stable security definer set search_path = public as $$ select uid from public.bv_admins; $$;
grant execute on function public.bv_admin_uids() to anon, authenticated;

-- '운영자' '관리자' '콩알집' 'admin' 같은 이름은 운영자만 쓸 수 있어요
create or replace function public.bv_reserved_name(n text) returns boolean language sql immutable as $$
  select regexp_replace(lower(coalesce(n, '')), '[[:space:][:punct:]·ㆍ_]', '', 'g') ~ '(운영|관리자|관리인|콩알집|콩알팀|admin|manager|staff|운영진|매니저|gm)';
$$;
create or replace function public.bv_name_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.bv_reserved_name(new.name) and not public.bv_is_admin() then raise exception '운영자로 오해할 수 있는 이름은 쓸 수 없어요'; end if;
  return new;
end $$;
drop trigger if exists bv_name_guard on public.bv_members;
create trigger bv_name_guard before insert or update of name on public.bv_members for each row execute function public.bv_name_guard();
drop trigger if exists bv_name_guard on public.bv_famchat;
create trigger bv_name_guard before insert or update of name on public.bv_famchat for each row execute function public.bv_name_guard();

-- 게시판 글쓴이 이름도 같은 규칙
create or replace function public.bv_board_post(p_kind text, p_title text, p_body text, p_name text) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; nm text := left(coalesce(nullif(trim(p_name), ''), '콩알 가족'), 12);
begin
  if auth.uid() is null then raise exception '잠시 후 다시 해 주세요'; end if;
  if p_kind not in ('notice', 'bug', 'idea') then raise exception '잘못된 글 종류예요'; end if;
  if p_kind = 'notice' and not public.bv_is_admin() then raise exception '공지는 운영자만 쓸 수 있어요'; end if;
  if not public.bv_is_admin() then
    if public.bv_reserved_name(nm) then nm := '콩알 가족'; end if;
    if (select count(*) from public.bv_board where uid = auth.uid() and created_at > now() - interval '1 day') >= 5 then raise exception '오늘은 글을 충분히 남겼어요. 내일 또 들려 주세요'; end if;
  end if;
  insert into public.bv_board (kind, uid, name, title, body) values (p_kind, auth.uid(), nm, left(coalesce(trim(p_title), ''), 40), left(trim(p_body), 600)) returning id into nid;
  return nid;
end $$;
select 'v25 ok' as result, public.bv_reserved_name('운 영 자') a, public.bv_reserved_name('콩이 엄마') b;
