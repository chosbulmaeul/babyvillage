-- v20: 꾸미기 보관함 (치우면 지우지 않고 보관함으로)
alter table public.bv_gifts add column if not exists stored boolean not null default false;
grant update (x, z, rot, stored) on public.bv_gifts to authenticated;
select 'v20 ok' as result;
