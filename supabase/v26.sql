-- v26: 오픈 전 보안 보강 · 이용 정지 · 오류 수집 · 운영자 신고 처리

-- 1) 친구는 사진 파일/액자 사진도 못 올리게 (가족만)
drop policy if exists "bv photos add" on storage.objects;
create policy "bv photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'bv-photos' and public.bv_is_kin(public.bv_path_house(name)));

drop policy if exists "add photo" on public.bv_photos;
create policy "add photo" on public.bv_photos for insert to authenticated
  with check (owner = auth.uid() and public.bv_is_kin(house_id));

-- 2) 이용 정지
create table if not exists public.bv_bans (
  uid uuid primary key,
  note text,
  created_at timestamptz not null default now()
);
alter table public.bv_bans enable row level security;
revoke all on public.bv_bans from anon, authenticated;

create or replace function public.bv_banned() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bv_bans where uid = auth.uid());
$$;

create or replace function public.bv_ban_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and exists (select 1 from public.bv_bans where uid = auth.uid()) then
    raise exception '운영 정책 위반으로 이용이 제한됐어요. 문의는 게시판에 남겨 주세요';
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['bv_chat','bv_whispers','bv_temple','bv_board','bv_cheers','bv_members','bv_album','bv_letters','bv_wishes','bv_famchat','bv_daily'] loop
    execute format('drop trigger if exists bv_ban_guard on public.%I', t);
    execute format('create trigger bv_ban_guard before insert on public.%I for each row execute function public.bv_ban_guard()', t);
  end loop;
end $$;

-- 3) 오류 수집 (내용만, 개인 정보 없음)
create table if not exists public.bv_errors (
  id bigserial primary key,
  uid uuid,
  msg text,
  src text,
  ua text,
  created_at timestamptz not null default now()
);
alter table public.bv_errors enable row level security;
revoke all on public.bv_errors from anon, authenticated;

create or replace function public.bv_log_error(p_msg text, p_src text, p_ua text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.bv_errors where created_at > now() - interval '1 minute') > 60 then return; end if;
  if auth.uid() is not null and (select count(*) from public.bv_errors where uid = auth.uid() and created_at > now() - interval '1 hour') >= 20 then return; end if;
  insert into public.bv_errors (uid, msg, src, ua) values (auth.uid(), left(coalesce(p_msg,''), 400), left(coalesce(p_src,''), 300), left(coalesce(p_ua,''), 200));
  delete from public.bv_errors where created_at < now() - interval '30 days';
end $$;
grant execute on function public.bv_log_error(text, text, text) to anon, authenticated;

-- 4) 운영자: 신고 · 오류 보기, 정지, 글 지우기
create or replace function public.bv_admin_mod() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bv_is_admin() then raise exception '운영자만 볼 수 있어요'; end if;
  return json_build_object(
    'reports', (select coalesce(json_agg(row_to_json(r) order by r.created_at desc), '[]'::json) from (
      select id, target, kind, place, quote, note, created_at,
        (select count(*) from public.bv_reports x where x.target = b.target) as n,
        exists (select 1 from public.bv_bans z where z.uid = b.target) as banned
      from public.bv_reports b order by created_at desc limit 100) r),
    'bans', (select coalesce(json_agg(row_to_json(z) order by z.created_at desc), '[]'::json) from public.bv_bans z),
    'errors', (select coalesce(json_agg(row_to_json(e)), '[]'::json) from (
      select left(msg, 160) msg, left(src, 120) src, count(*) n, count(distinct uid) users, max(created_at) last, max(ua) ua
      from public.bv_errors where created_at > now() - interval '7 days'
      group by 1, 2 order by n desc limit 40) e)
  );
end $$;

create or replace function public.bv_admin_ban(p_uid uuid, p_on boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_admin() then raise exception '운영자만 할 수 있어요'; end if;
  if p_uid is null or exists (select 1 from public.bv_admins where uid = p_uid) then raise exception '정지할 수 없는 사람이에요'; end if;
  if p_on then insert into public.bv_bans (uid, note) values (p_uid, left(p_note, 200)) on conflict (uid) do update set note = excluded.note;
  else delete from public.bv_bans where uid = p_uid; end if;
end $$;

-- 공개된 곳(사랑방·귓속말·소원·게시판·응원)에 남긴 글만 지워요. 가족 앨범은 건드리지 않아요.
create or replace function public.bv_admin_purge(p_uid uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int;
begin
  if not public.bv_is_admin() then raise exception '운영자만 할 수 있어요'; end if;
  delete from public.bv_chat where uid = p_uid; get diagnostics a = row_count;
  delete from public.bv_whispers where from_uid = p_uid; get diagnostics b = row_count;
  delete from public.bv_temple where uid = p_uid; get diagnostics c = row_count;
  delete from public.bv_board where uid = p_uid; get diagnostics d = row_count;
  delete from public.bv_cheers where uid = p_uid; get diagnostics e = row_count;
  return json_build_object('chat', a, 'whispers', b, 'temple', c, 'board', d, 'cheers', e);
end $$;

create or replace function public.bv_admin_del_report(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_admin() then raise exception '운영자만 할 수 있어요'; end if;
  delete from public.bv_reports where id = p_id;
end $$;

-- 5) 운영자는 사랑방 · 소원 · 응원 글을 하나씩 지울 수 있어요
drop policy if exists "admin removes talk" on public.bv_chat;
create policy "admin removes talk" on public.bv_chat for delete to authenticated using (public.bv_is_admin());
drop policy if exists "admin removes temple" on public.bv_temple;
create policy "admin removes temple" on public.bv_temple for delete to authenticated using (public.bv_is_admin());

revoke execute on function public.bv_admin_mod() from anon;
revoke execute on function public.bv_admin_ban(uuid, boolean, text) from anon;
revoke execute on function public.bv_admin_purge(uuid) from anon;
revoke execute on function public.bv_admin_del_report(bigint) from anon;

select 'v26 ok' as r;
