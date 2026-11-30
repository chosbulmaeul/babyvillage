-- v6: 아기방 앨범 (추억 극장에 흘러나와요). 가족만 보고, 가족이 올려요.
create table if not exists public.bv_album (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  path text not null check (char_length(path) <= 200),
  caption text not null default '' check (char_length(caption) <= 40),
  week int,
  owner uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists bv_album_house on public.bv_album (house_id, created_at);
alter table public.bv_album enable row level security;
drop policy if exists "see album" on public.bv_album;
create policy "see album" on public.bv_album for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "add album" on public.bv_album;
create policy "add album" on public.bv_album for insert to authenticated with check (owner = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "remove album" on public.bv_album;
create policy "remove album" on public.bv_album for delete to authenticated using (owner = auth.uid() or public.bv_is_mom(house_id));
revoke all on public.bv_album from anon, authenticated;
grant select, insert, delete on public.bv_album to authenticated;
-- 주수 기록 · 주인 고정 · 한 시간 15장 제한 (선물·편지와 같은 함수)
drop trigger if exists bv_guard on public.bv_album;
create trigger bv_guard before insert on public.bv_album for each row execute function public.bv_guard();
create or replace function public.bv_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; recent int;
begin
  if auth.uid() is null then return new; end if;
  lim := case tg_table_name when 'bv_gifts' then 120 when 'bv_album' then 60 else 15 end;
  execute format('select count(*) from public.%I where owner = $1 and created_at > now() - interval ''1 hour''', tg_table_name) into recent using auth.uid();
  if recent >= lim then raise exception '잠시 후에 다시 해주세요'; end if;
  new.owner := auth.uid(); new.week := public.bv_week(new.house_id);
  return new;
end $$;
