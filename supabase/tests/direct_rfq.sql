-- Direct request + «موردوني» (migration 323), rolled back. Report: "DIRECT: n passed, m failed".
do $$
declare
  buyer uuid := 'edc9cbfe-05b0-4805-9c42-037bfc6b7e79';
  sup   uuid := '61e3c9b0-1507-46eb-8c55-9eddc8f78da5';
  company uuid := '58a5ac07-ec0d-4da8-a932-0379ff679416';
  v_rfq uuid; n int; ok int := 0; bad int := 0; log text := ''; t text;
begin
  update notify_config set phone_verify_required = false where id = true;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_required, hide_identity, expires_at, status, direct_supplier_id)
  values (buyer, 'civil', 'أسمنت', array['civil'], '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"}]'::jsonb,
          20, 'كيس', 'الرياض', 'الرياض', true, true, now() + interval '2 days', 'open', sup) returning id into v_rfq;
  -- favorites: own rows only, sellers only
  insert into favorite_suppliers (buyer_id, supplier_id) values (buyer, sup);
  begin insert into favorite_suppliers (buyer_id, supplier_id) values (company, sup); bad := bad + 1; log := log || ' FAIL fav for another buyer';
  exception when others then ok := ok + 1; end;
  begin insert into favorite_suppliers (buyer_id, supplier_id) values (buyer, buyer); bad := bad + 1; log := log || ' FAIL fav self';
  exception when others then ok := ok + 1; end;
  select count(*) into n from public.get_my_suppliers() where supplier_id = sup and favorite;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL get_my_suppliers'; end if;
  reset role;
  select count(*) into n from rfq_recipients where rfq_id = v_rfq;
  if n = 1 and exists (select 1 from rfq_recipients where rfq_id = v_rfq and supplier_id = sup) then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL recipients=' || n; end if;
  select title into t from notifications where user_id = sup and data->>'rfq_id' = v_rfq::text and (data->>'direct')::boolean;
  if t = 'طلب تسعير موجّه إليك' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL direct notice=' || coalesce(t, 'null'); end if;
  -- not widened automatically within the day
  perform public.auto_expand_rfqs();
  select count(*) into n from rfq_recipients where rfq_id = v_rfq;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL widened early=' || n; end if;
  -- an invalid direct seller (the buyer himself) → normal routing
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_required, hide_identity, expires_at, status, direct_supplier_id)
  values (buyer, 'civil', 'أسمنت', array['civil'], '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"}]'::jsonb,
          20, 'كيس', 'الرياض', 'الرياض', true, true, now() + interval '2 days', 'open', buyer) returning id into v_rfq;
  reset role;
  if (select direct_supplier_id from rfqs where id = v_rfq) is null then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL invalid direct kept'; end if;
  raise exception 'DIRECT: % passed, % failed |%', ok, bad, log;
end $$;
