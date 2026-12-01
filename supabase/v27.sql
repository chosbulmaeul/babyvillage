-- v27: 1년 지난 이용 통계 · 처리 1년 지난 신고 자동 정리 (운영자 화면 열 때)
create or replace function public.bv_admin_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.bv_is_admin() then return; end if;
  delete from public.bv_activity where day < (now() at time zone 'Asia/Seoul')::date - 365;
  delete from public.bv_track where day < (now() at time zone 'Asia/Seoul')::date - 365;
  delete from public.bv_reports where created_at < now() - interval '1 year';
  delete from public.bv_errors where created_at < now() - interval '30 days';
end $$;
revoke execute on function public.bv_admin_cleanup() from anon;
select 'v27 ok' as r;
