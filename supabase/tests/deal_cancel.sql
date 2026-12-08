-- Deal cancel + reopen (migration 322), run as the real test accounts in ONE transaction that is
-- always rolled back (the block ends with RAISE). The error text is the report: "CANCEL: n passed, m failed".
do $$
declare
  buyer   uuid := 'edc9cbfe-05b0-4805-9c42-037bfc6b7e79';
  sup     uuid := '61e3c9b0-1507-46eb-8c55-9eddc8f78da5';
  company uuid := '58a5ac07-ec0d-4da8-a932-0379ff679416';
  v_rfq uuid; v_a uuid; v_b uuid; r jsonb; t text; n int; ok int := 0; bad int := 0; log text := '';
begin
  update notify_config set phone_verify_required = false, sms_down = false where id = true;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = coalesce(phone_verified_at, now()), email_verified_at = coalesce(email_verified_at, now()) where id in (buyer, sup, company);
  update profiles set provider_type = 'distributor', verification_status = 'verified',
         commercial_registration = coalesce(nullif(commercial_registration, ''), '7999999907') where id = company;
  delete from profile_specialties where profile_id = company;
  delete from supplier_excluded_products where profile_id = company;
  delete from profile_sectors where profile_id = company;
  insert into profile_sectors (profile_id, sector) values (company, 'civil');
  perform set_config('app.bypass_locks', 'off', true);

  -- a one-material request with two offers
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_required, hide_identity, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'], '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"}]'::jsonb,
          20, 'كيس', 'الرياض', 'الرياض', true, true, now() + interval '2 days', 'open') returning id into v_rfq;
  reset role;
  perform set_config('app.bypass_locks', 'on', true);
  insert into rfq_recipients (rfq_id, supplier_id) values (v_rfq, sup), (v_rfq, company) on conflict do nothing;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into offers (rfq_id, supplier_id, total_price, source_type, availability, item_prices)
  values (v_rfq, sup, 500, 'shop', 'now', '[{"item_index":0,"product_name":"أسمنت","quantity":20,"unit":"كيس","unit_price":25,"total":500}]'::jsonb) returning id into v_a;
  perform public.set_offer_source(v_a, 'محل اختبار', 'الرياض', 'حي الملز', '0500000000');
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, availability, item_prices)
  values (v_rfq, company, 520, 'own_stock', 'now', '[{"item_index":0,"product_name":"أسمنت","quantity":20,"unit":"كيس","unit_price":26,"total":520}]'::jsonb) returning id into v_b;

  -- the buyer chooses A → B is rejected for the other choice (auto_rejected)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.accept_offer(v_a);
  reset role;
  if (select status::text || auto_rejected::text from offers where id = v_b) = 'rejectedtrue' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL B not auto_rejected'; end if;

  -- another party cannot cancel; a team-less stranger (company) can't cancel A
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.cancel_deal(v_a, 'supplier', 'نفدت الكمية'); bad := bad + 1; log := log || ' FAIL stranger cancelled';
  exception when others then ok := ok + 1; end;
  -- a reason is required
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  begin perform public.cancel_deal(v_a, 'supplier', '  '); bad := bad + 1; log := log || ' FAIL empty reason';
  exception when others then ok := ok + 1; end;

  -- the seller declines → deal closed by supplier, request reopened, B back to pending, buyer told
  r := public.cancel_deal(v_a, 'supplier', 'نفدت الكمية لدي.');
  reset role;
  if (r->>'reopened')::boolean and (r->>'revived')::int = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL result=' || r::text; end if;
  select deal_closed_by || '|' || deal_closed_reason into t from offers where id = v_a;
  if t = 'supplier|نفدت الكمية لدي' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL closed=' || coalesce(t, 'null'); end if;
  if (select status::text from rfqs where id = v_rfq) = 'open' and (select status::text from offers where id = v_b) = 'pending' then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL not reopened'; end if;
  select count(*) into n from notifications where user_id = buyer and data->>'kind' = 'deal_declined_by_supplier' and data->>'offer_id' = v_a::text
     and data->>'url' = '/contractor/rfq/' || v_rfq::text and body like '%اختر عرضاً آخر%';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer notice=' || n; end if;
  select count(*) into n from notifications where user_id = company and data->>'kind' = 'offer_revived' and data->>'offer_id' = v_b::text;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL revived notice=' || n; end if;
  -- cancelling twice is refused
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.cancel_deal(v_a, 'supplier', 'مرة أخرى'); bad := bad + 1; log := log || ' FAIL cancelled twice';
  exception when others then ok := ok + 1; end;

  -- the buyer picks B, then cancels it himself → supplier told «لا تسلّم», request open again
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.accept_offer(v_b);
  r := public.cancel_deal(v_b, 'buyer', 'لم أعد بحاجة إلى المواد');
  reset role;
  select count(*) into n from notifications where user_id = company and data->>'kind' = 'deal_cancelled_by_buyer' and body like '%لا تسلّم%';
  if n = 1 and (select deal_closed_by from offers where id = v_b) = 'buyer' and (r->>'reopened')::boolean then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL buyer cancel notice=' || n || ' r=' || r::text; end if;

  -- after delivery: no cancel
  perform set_config('app.bypass_locks', 'on', true);
  perform set_config('app.deal_write', 'on', true);
  update offers set deal_closed_at = null, deal_closed_by = null where id = v_b;
  update offers set supplier_delivered_at = now() where id = v_b;
  perform set_config('app.deal_write', 'off', true);
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.cancel_deal(v_b, 'buyer', 'تأخر'); bad := bad + 1; log := log || ' FAIL cancelled after delivery';
  exception when others then ok := ok + 1; end;
  reset role;

  raise exception 'CANCEL: % passed, % failed |%', ok, bad, log;
end $$;
