-- v3: 놓인 물건 옮기기·돌리기 (꾸미기 물건은 가족 누구나, 이름표 선물은 놓은 사람과 엄마만)
grant update (x, z, rot) on public.bv_gifts to authenticated;
drop policy if exists "move item" on public.bv_gifts;
create policy "move item" on public.bv_gifts for update to authenticated
  using (owner = auth.uid() or public.bv_is_mom(house_id) or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')))
  with check (owner = auth.uid() or public.bv_is_mom(house_id) or (public.bv_is_member(house_id) and kind not in ('shoe','bear','rattle','balloon','flower','star')));
