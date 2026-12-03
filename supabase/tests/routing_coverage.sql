-- Routing test v2 (2026-12-03 full audit): one simulated request per specialty in the taxonomy table
-- (every active row, plus any TS-only key listed in the union). Runs in a DO block that always ends with an
-- exception, so nothing is kept; the exception text is the report:
--   ROUTING: tested N, reached >=1 seller M, mismatches: [...], reach nobody: [key(h=holders), ...]
-- «mismatches» must be none: notified sellers = count_matching_suppliers (or the 301 fallback, max 3).
-- «reach nobody» lists specialties that no registered seller covers yet (h = sellers holding the key).
do $$
declare c uuid; r record; v_id uuid; t int; reached int; nobody text; mism text;
begin
  alter table public.rfqs disable trigger trg_enforce_rfq_limit;
  select id into c from profiles where role='contractor' order by created_at limit 1;
  create temp table _ids(id uuid, sector text, sub text, name text) on commit drop;
  for r in select sector::text sector, sub_key sub, name_ar name from taxonomy where is_active is not false loop
    insert into rfqs (contractor_id, product_name, sector, sub_category, quantity, unit, region, city, status, items, expires_at)
    values (c, r.name, r.sector::sector, r.sub, 1, 'عدد', 'الرياض', 'الرياض', 'open',
      jsonb_build_array(jsonb_build_object('product_name', r.name, 'sector', r.sector, 'sub_category', r.sub, 'quantity', 1, 'unit', 'عدد')), now() + interval '2 days')
    returning id into v_id;
    insert into _ids values (v_id, r.sector, r.sub, r.name);
  end loop;
  create temp table _res on commit drop as
    select i.*, (select case when cc > 0 then cc else least(3, public.count_fallback_suppliers_at(x, x.items->0, null, null)) end
                   from (select public.count_matching_suppliers(x, x.items->0) cc) z) expected,
           (select count(*) from rfq_recipients rr where rr.rfq_id = i.id) recipients,
           (select count(distinct n.user_id) from notifications n join profiles p on p.id=n.user_id
              where n.type='new_rfq' and n.data->>'rfq_id' = i.id::text and p.role::text='supplier' and not (n.data ? 'uncovered')) notified,
           (select count(*) from profiles p where p.role='supplier' and p.employer_id is null
              and exists (select 1 from profile_specialties s where s.profile_id=p.id and s.specialty=i.sub)) holders
    from _ids i join rfqs x on x.id = i.id;
  select count(*), count(*) filter (where notified > 0) into t, reached from _res;
  select string_agg(sub||' exp='||expected||' notif='||notified||' recip='||recipients, '; ') into mism from _res where expected <> notified;
  select string_agg(sub||'(h='||holders||')', ', ' order by sector, sub) into nobody from _res where notified = 0;
  raise exception 'ROUTING: tested %, reached >=1 seller %, mismatches: [%], reach nobody: [%]', t, reached, coalesce(mism,'none'), coalesce(nobody,'none');
end $$;
