-- v16: 태어난 뒤에도 — 성장 사진(개월) · 처음 기록
alter table public.bv_album add column if not exists month int;

create or replace function public.bv_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; recent int; b date;
begin
  if auth.uid() is null then return new; end if;
  lim := case tg_table_name when 'bv_gifts' then 120 when 'bv_album' then 300 else 15 end;
  execute format('select count(*) from public.%I where owner = $1 and created_at > now() - interval ''1 hour''', tg_table_name) into recent using auth.uid();
  if recent >= lim then raise exception '잠시 후에 다시 해주세요'; end if;
  new.owner := auth.uid();
  select born_on into b from public.bv_houses where id = new.house_id;
  if b is null then new.week := public.bv_week(new.house_id);
  else
    new.week := null;
    if tg_table_name = 'bv_album' then new.month := greatest(0, floor((current_date - b) / 30.4))::int; end if;
  end if;
  return new;
end $$;

-- 처음 기록: 첫 웃음, 첫 뒤집기, 첫 걸음 ...
create table if not exists public.bv_firsts (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 20),
  day date not null,
  note text not null default '' check (char_length(note) <= 100),
  name text not null default '' check (char_length(name) <= 16),
  owner uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (house_id, kind)
);
alter table public.bv_firsts enable row level security;
drop policy if exists "see firsts" on public.bv_firsts;
create policy "see firsts" on public.bv_firsts for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "add firsts" on public.bv_firsts;
create policy "add firsts" on public.bv_firsts for insert to authenticated with check (public.bv_is_close(house_id));
drop policy if exists "edit firsts" on public.bv_firsts;
create policy "edit firsts" on public.bv_firsts for update to authenticated using (public.bv_is_close(house_id)) with check (public.bv_is_close(house_id));
drop policy if exists "remove firsts" on public.bv_firsts;
create policy "remove firsts" on public.bv_firsts for delete to authenticated using (owner = auth.uid() or public.bv_is_parent(house_id));
revoke all on public.bv_firsts from anon, authenticated;
grant select, insert, delete on public.bv_firsts to authenticated;
grant update (day, note, name) on public.bv_firsts to authenticated;
create or replace function public.bv_first_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select m.name into nm from public.bv_members m where m.house_id = new.house_id and m.uid = auth.uid();
  new.name := left(coalesce(nullif(nm, ''), '가족'), 16);
  if tg_op = 'INSERT' then new.owner := auth.uid(); new.created_at := now(); end if;
  if new.day > current_date + 1 or new.day < current_date - 3650 then raise exception '날짜를 다시 확인해 주세요'; end if;
  return new;
end $$;
drop trigger if exists bv_first_guard on public.bv_firsts;
create trigger bv_first_guard before insert or update on public.bv_firsts for each row execute function public.bv_first_guard();
select 'v16 ok' as result;
