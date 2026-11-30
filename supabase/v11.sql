-- v11: 별빛 해변 소품은 공짜로 담아요. 대신 종류마다 한 사람당 3개까지 (가방 + 집에 놓은 것 합쳐서)
create or replace function public.bv_buy_beach(p_kind text) returns int language plpgsql security definer set search_path = public as $$
declare q int; have int;
begin
  if auth.uid() is null then raise exception '잠시 후 다시 시도해 주세요'; end if;
  if public.bv_beach_price(p_kind) is null then raise exception '없는 물건이에요'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  have := coalesce((select qty from public.bv_bag where uid = auth.uid() and kind = p_kind), 0)
        + (select count(*) from public.bv_gifts where owner = auth.uid() and kind = p_kind);
  if have >= 3 then raise exception '이 소품은 한 사람당 3개까지 가질 수 있어요'; end if;
  insert into public.bv_bag (uid, kind, qty) values (auth.uid(), p_kind, 1)
    on conflict (uid, kind) do update set qty = public.bv_bag.qty + 1 returning qty into q;
  return q;
end $$;
grant execute on function public.bv_buy_beach(text) to authenticated;
