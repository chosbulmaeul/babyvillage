-- v14: 입점 문의 접수 (넣기만 해요, 운영자가 대시보드에서 확인)
create table if not exists public.bv_inquiries (
  id bigint generated always as identity primary key,
  uid uuid default auth.uid(),
  company text not null check (char_length(company) between 1 and 60),
  person text not null default '' check (char_length(person) <= 30),
  contact text not null check (char_length(contact) between 3 and 80),
  spot text not null default '' check (char_length(spot) <= 30),
  message text not null default '' check (char_length(message) <= 1000),
  shop text not null default '' check (char_length(shop) <= 40),
  created_at timestamptz not null default now()
);
alter table public.bv_inquiries enable row level security;
drop policy if exists "send inquiry" on public.bv_inquiries;
create policy "send inquiry" on public.bv_inquiries for insert to authenticated with check (uid = auth.uid());
revoke all on public.bv_inquiries from anon, authenticated;
grant insert on public.bv_inquiries to authenticated;
create or replace function public.bv_inquiry_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.bv_inquiries where uid = auth.uid() and created_at > now() - interval '1 hour') >= 5 then raise exception '문의는 한 시간에 5번까지 보낼 수 있어요'; end if;
  new.uid := auth.uid(); new.created_at := now(); return new;
end $$;
drop trigger if exists bv_inquiry_guard on public.bv_inquiries;
create trigger bv_inquiry_guard before insert on public.bv_inquiries for each row execute function public.bv_inquiry_guard();
select 'v14 ok' as result;
