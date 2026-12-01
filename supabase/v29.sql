-- v29: 내 옷장 (옷가게에서 담은 옷 · 지금 입은 옷)
create table if not exists public.bv_closet (
  uid uuid primary key default auth.uid(),
  owned text not null default '',
  fit text not null default '0000',
  updated_at timestamptz not null default now()
);
alter table public.bv_closet enable row level security;
revoke all on public.bv_closet from anon, authenticated;
grant select, insert, update on public.bv_closet to authenticated;
drop policy if exists "my closet read" on public.bv_closet;
create policy "my closet read" on public.bv_closet for select to authenticated using (uid = auth.uid());
drop policy if exists "my closet add" on public.bv_closet;
create policy "my closet add" on public.bv_closet for insert to authenticated with check (uid = auth.uid());
drop policy if exists "my closet edit" on public.bv_closet;
create policy "my closet edit" on public.bv_closet for update to authenticated using (uid = auth.uid()) with check (uid = auth.uid());
create or replace function public.bv_closet_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.uid := auth.uid(); new.updated_at := now();
  new.owned := left(coalesce(new.owned, ''), 600); new.fit := left(coalesce(new.fit, '0000'), 4);
  return new;
end $$;
drop trigger if exists bv_closet_guard on public.bv_closet;
create trigger bv_closet_guard before insert or update on public.bv_closet for each row execute function public.bv_closet_guard();
select 'v29 ok' as r;
