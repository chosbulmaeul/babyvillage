-- v23: 오늘의 콩알 (엄마의 하루 기록 · 가족 하트)
create table if not exists public.bv_daily (
  id bigint generated always as identity primary key,
  house_id uuid not null references public.bv_houses(id) on delete cascade,
  uid uuid not null default auth.uid(),
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  mood text not null check (char_length(mood) between 1 and 12),
  note text not null default '' check (char_length(note) <= 80),
  week int,
  created_at timestamptz not null default now(),
  unique (house_id, uid, day)
);
create index if not exists bv_daily_house on public.bv_daily (house_id, day desc);
create table if not exists public.bv_daily_hearts (
  daily_id bigint not null references public.bv_daily(id) on delete cascade,
  uid uuid not null default auth.uid(),
  name text not null default '' check (char_length(name) <= 16),
  created_at timestamptz not null default now(),
  primary key (daily_id, uid)
);
alter table public.bv_daily enable row level security;
alter table public.bv_daily_hearts enable row level security;
drop policy if exists "see daily" on public.bv_daily;
create policy "see daily" on public.bv_daily for select to authenticated using (public.bv_is_family(house_id));
drop policy if exists "add daily" on public.bv_daily;
create policy "add daily" on public.bv_daily for insert to authenticated with check (uid = auth.uid() and public.bv_is_member(house_id));
drop policy if exists "edit daily" on public.bv_daily;
create policy "edit daily" on public.bv_daily for update to authenticated using (uid = auth.uid()) with check (uid = auth.uid());
drop policy if exists "remove daily" on public.bv_daily;
create policy "remove daily" on public.bv_daily for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_daily from anon, authenticated;
grant select, insert, delete on public.bv_daily to authenticated;
grant update (mood, note) on public.bv_daily to authenticated;

drop policy if exists "see daily hearts" on public.bv_daily_hearts;
create policy "see daily hearts" on public.bv_daily_hearts for select to authenticated using (exists (select 1 from public.bv_daily d where d.id = daily_id and public.bv_is_family(d.house_id)));
drop policy if exists "give daily heart" on public.bv_daily_hearts;
create policy "give daily heart" on public.bv_daily_hearts for insert to authenticated with check (uid = auth.uid() and exists (select 1 from public.bv_daily d where d.id = daily_id and public.bv_is_family(d.house_id)));
drop policy if exists "take back daily heart" on public.bv_daily_hearts;
create policy "take back daily heart" on public.bv_daily_hearts for delete to authenticated using (uid = auth.uid());
revoke all on public.bv_daily_hearts from anon, authenticated;
grant select, insert, delete on public.bv_daily_hearts to authenticated;
select 'v23 ok' as result;
