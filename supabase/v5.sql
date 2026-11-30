-- v5: 입점 가게 - 아기방에 거는 브랜드 옷, 가게 성과 집계
alter table public.bv_gifts drop constraint if exists bv_gifts_kind_check;
alter table public.bv_gifts add constraint bv_gifts_kind_check check (kind in (
  'shoe','bear','rattle','balloon','flower','star',
  'tulip','sunflower','sapling','bench','lamp','stones','bunny','parasol',
  'plant','shelf','toybox','rug','lampf','rocking','babychair','drawer',
  'brand'));

create table if not exists public.bv_shop_events (
  id bigint generated always as identity primary key,
  shop text not null check (char_length(shop) <= 30),
  product text not null default '' check (char_length(product) <= 40),
  kind text not null check (kind in ('visit','view','store','share','decor','coupon')),
  uid uuid,
  created_at timestamptz not null default now()
);
create index if not exists bv_shop_events_shop on public.bv_shop_events (shop, created_at);
alter table public.bv_shop_events enable row level security;
drop policy if exists "admin reads shop events" on public.bv_shop_events;
create policy "admin reads shop events" on public.bv_shop_events for select to authenticated using (public.is_admin());
revoke all on public.bv_shop_events from anon, authenticated;
grant select on public.bv_shop_events to authenticated;

-- 기록은 이 함수로만 (로그인 안 한 방문자도 기록돼요). 같은 사람이 1분에 60번 넘게 남기면 무시해요.
create or replace function public.bv_track(p_shop text, p_product text, p_kind text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('visit','view','store','share','decor','coupon') then return; end if;
  if auth.uid() is not null and (select count(*) from public.bv_shop_events where uid = auth.uid() and created_at > now() - interval '1 minute') >= 60 then return; end if;
  insert into public.bv_shop_events (shop, product, kind, uid) values (left(coalesce(p_shop, ''), 30), left(coalesce(p_product, ''), 40), p_kind, auth.uid());
end $$;
grant execute on function public.bv_track(text, text, text) to anon, authenticated;

-- 브랜드별 요약 (관리자용)
create or replace view public.bv_shop_report with (security_invoker = true) as
select shop, product, kind, count(*) as n, count(distinct uid) as people, min(created_at) as first_at, max(created_at) as last_at
from public.bv_shop_events group by shop, product, kind;
grant select on public.bv_shop_report to authenticated;

-- v5.1: 포토존 사진 찍기도 집계
alter table public.bv_shop_events drop constraint if exists bv_shop_events_kind_check;
alter table public.bv_shop_events add constraint bv_shop_events_kind_check check (kind in ('visit','view','store','share','decor','coupon','photo'));
-- bv_track도 같은 목록으로 갱신했어요 (photo 추가)
