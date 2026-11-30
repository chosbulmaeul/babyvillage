-- v18: 이용 현황 (개인을 따라가지 않는 숫자만) + 관리자만 보는 통계
create table if not exists public.bv_activity (day date not null, uid uuid not null, primary key (day, uid));
create table if not exists public.bv_track (day date not null, kind text not null, n int not null default 0, primary key (day, kind));
create table if not exists public.bv_track_seen (day date not null, uid uuid not null, kind text not null, primary key (day, uid, kind));
create table if not exists public.bv_admins (uid uuid primary key);
alter table public.bv_activity enable row level security;
alter table public.bv_track enable row level security;
alter table public.bv_track_seen enable row level security;
alter table public.bv_admins enable row level security;
revoke all on public.bv_activity, public.bv_track, public.bv_track_seen, public.bv_admins from anon, authenticated;

-- 하루에 한 사람은 한 번만 세요 (방문 / 기능별)
create or replace function public.bv_ping(p_kind text default 'visit') returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date; k text := coalesce(p_kind, 'visit'); ok int;
begin
  if auth.uid() is null then return; end if;
  insert into public.bv_activity (day, uid) values (d, auth.uid()) on conflict do nothing;
  if k = 'visit' or k !~ '^[a-z_]{2,20}$' then return; end if;
  insert into public.bv_track_seen (day, uid, kind) values (d, auth.uid(), k) on conflict do nothing;
  get diagnostics ok = row_count;
  if ok > 0 then insert into public.bv_track (day, kind, n) values (d, k, 1) on conflict (day, kind) do update set n = public.bv_track.n + 1; end if;
  -- 30일 지난 사람별 기록은 지워요 (숫자만 남겨요)
  if random() < 0.01 then delete from public.bv_track_seen where day < d - 30; delete from public.bv_activity where day < d - 400; end if;
end $$;
grant execute on function public.bv_ping(text) to authenticated;

create or replace function public.bv_whoami() returns uuid language sql stable security definer set search_path = public as $$ select auth.uid(); $$;
grant execute on function public.bv_whoami() to authenticated;

create or replace function public.bv_stats() returns json language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date; out json;
begin
  if not exists (select 1 from public.bv_admins where uid = auth.uid()) then raise exception '관리자만 볼 수 있어요'; end if;
  select json_build_object(
    'today', d,
    'totals', json_build_object(
      'houses', (select count(*) from public.bv_houses where not is_demo),
      'members', (select count(*) from public.bv_members),
      'friends', (select count(*) from public.bv_members where is_friend),
      'photos', (select count(*) from public.bv_album),
      'born', (select count(*) from public.bv_houses where born_on is not null),
      'inquiries', (select count(*) from public.bv_inquiries),
      'reports', (select count(*) from public.bv_reports)),
    'days', (select json_agg(row_to_json(x) order by x.day) from (
      select g::date as day,
        (select count(*) from public.bv_activity a where a.day = g::date) as visitors,
        (select count(*) from public.bv_houses h where (h.created_at at time zone 'Asia/Seoul')::date = g::date and not h.is_demo) as houses,
        (select count(*) from public.bv_members m where (m.created_at at time zone 'Asia/Seoul')::date = g::date and not m.is_mom) as joins,
        (select count(*) from public.bv_album p where (p.created_at at time zone 'Asia/Seoul')::date = g::date) as photos,
        (select count(*) from public.bv_famchat c where (c.created_at at time zone 'Asia/Seoul')::date = g::date)
          + (select count(*) from public.bv_chat c where (c.created_at at time zone 'Asia/Seoul')::date = g::date)
          + (select count(*) from public.bv_whispers c where (c.created_at at time zone 'Asia/Seoul')::date = g::date) as talks
      from generate_series(d - 13, d, interval '1 day') g) x),
    'features', (select coalesce(json_agg(row_to_json(f) order by f.d7 desc), '[]'::json) from (
      select kind, sum(n) filter (where day = d) as today, sum(n) filter (where day > d - 7) as d7, sum(n) as d30
      from public.bv_track where day > d - 30 group by kind) f)
  ) into out;
  return out;
end $$;
grant execute on function public.bv_stats() to authenticated;
select 'v18 ok' as result;
