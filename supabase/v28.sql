-- v28: 마을 전체 채팅 기록 (최근 대화 보여주기용, 7일 보관)
create table if not exists public.bv_saylog (
  id bigserial primary key,
  uid uuid not null default auth.uid(),
  name text not null,
  place text,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists bv_saylog_time on public.bv_saylog (created_at desc);
alter table public.bv_saylog enable row level security;
revoke all on public.bv_saylog from anon, authenticated;
grant select on public.bv_saylog to anon, authenticated;
grant insert (name, place, body) on public.bv_saylog to authenticated;
grant usage, select on sequence public.bv_saylog_id_seq to authenticated;

drop policy if exists "read saylog" on public.bv_saylog;
create policy "read saylog" on public.bv_saylog for select to anon, authenticated using (created_at > now() - interval '7 days');
drop policy if exists "say" on public.bv_saylog;
create policy "say" on public.bv_saylog for insert to authenticated with check (uid = auth.uid());
drop policy if exists "remove my say" on public.bv_saylog;
create policy "remove my say" on public.bv_saylog for delete to authenticated using (uid = auth.uid() or public.bv_is_admin());
grant delete on public.bv_saylog to authenticated;

create or replace function public.bv_say_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.uid := auth.uid(); new.created_at := now();
  new.name := left(coalesce(nullif(trim(new.name), ''), '이웃'), 12);
  if public.bv_reserved_name(new.name) and not public.bv_is_admin() then new.name := '콩알 가족'; end if;
  new.place := left(coalesce(new.place, ''), 20);
  new.body := left(trim(new.body), 60);
  if new.body = '' then raise exception '내용이 없어요'; end if;
  if random() < 0.02 then delete from public.bv_saylog where created_at < now() - interval '7 days'; end if;
  return new;
end $$;
drop trigger if exists bv_say_guard on public.bv_saylog;
create trigger bv_say_guard before insert on public.bv_saylog for each row execute function public.bv_say_guard();
drop trigger if exists bv_ban_guard on public.bv_saylog;
create trigger bv_ban_guard before insert on public.bv_saylog for each row execute function public.bv_ban_guard();

-- 운영자 '글 지우기'에 전체 채팅도 포함
create or replace function public.bv_admin_purge(p_uid uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int; f int;
begin
  if not public.bv_is_admin() then raise exception '운영자만 할 수 있어요'; end if;
  delete from public.bv_chat where uid = p_uid; get diagnostics a = row_count;
  delete from public.bv_whispers where from_uid = p_uid; get diagnostics b = row_count;
  delete from public.bv_temple where uid = p_uid; get diagnostics c = row_count;
  delete from public.bv_board where uid = p_uid; get diagnostics d = row_count;
  delete from public.bv_cheers where uid = p_uid; get diagnostics e = row_count;
  delete from public.bv_saylog where uid = p_uid; get diagnostics f = row_count;
  return json_build_object('chat', a, 'whispers', b, 'temple', c, 'board', d, 'cheers', e, 'saylog', f);
end $$;
select 'v28 ok' as r;
