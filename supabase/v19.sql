-- v19: 이번 주의 한 장 · 귓속말 대화 나가기
alter table public.bv_album add column if not exists slot_week int check (slot_week between 1 and 42);
create table if not exists public.bv_whisper_hide (uid uuid not null default auth.uid(), other uuid not null, at timestamptz not null default now(), primary key (uid, other));
alter table public.bv_whisper_hide enable row level security;
drop policy if exists "my hides" on public.bv_whisper_hide;
create policy "my hides" on public.bv_whisper_hide for all to authenticated using (uid = auth.uid()) with check (uid = auth.uid());
revoke all on public.bv_whisper_hide from anon, authenticated;
grant select, insert, update, delete on public.bv_whisper_hide to authenticated;
select 'v19 ok' as result;
