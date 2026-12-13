-- End-to-end deal flow + security checks, run as the real test accounts inside ONE transaction
-- that is always rolled back (the block ends with RAISE). Nothing is saved.
--
-- Run: paste into the Supabase SQL editor / MCP execute_sql. The error message is the report:
--   "E2E: 44 passed, 0 failed | ..." — any FAIL lines say what broke.
--
-- Test accounts (must exist): buyer edc9cbfe…, shop supplier 61e3c9b0…, verified company 58a5ac07…,
-- spare account e6e39fc0… (no own activity, used as a company employee).

do $$
declare
  buyer   uuid := 'edc9cbfe-05b0-4805-9c42-037bfc6b7e79';
  sup     uuid := '61e3c9b0-1507-46eb-8c55-9eddc8f78da5';
  company uuid := '58a5ac07-ec0d-4da8-a932-0379ff679416';
  emp     uuid := 'e6e39fc0-293a-41b2-847e-938964a705ab';
  v_rfq uuid; v_offer uuid; v_offer2 uuid; v_lw uuid; v_ll uuid; v_conv uuid; v_tok text; v_ref bigint;
  v_rfqs uuid[] := '{}'; v_offs uuid[] := '{}'; v_admin uuid; v_kr uuid;
  r jsonb; n int; n2 int; t text; i int; ok int := 0; bad int := 0; log text := '';
begin
  -- helpers are inline: as(uid) = switch the JWT subject; chk = record a result
  -- 219: run with phone verification required, the test accounts verified (all rolled back)
  update notify_config set phone_verify_required = true, sms_down = false where id = true;  -- the test runs with SMS up (rolled back)
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = coalesce(phone_verified_at, now()), email_verified_at = coalesce(email_verified_at, now()) where id in (buyer, sup, company, emp);
  -- the company account is also the owner's manual test account (bbb): put it back to a verified distributor
  -- for this run, whatever the owner last chose in the wizard (rolled back)
  update profiles set provider_type = 'distributor', verification_status = 'verified',
         commercial_registration = coalesce(nullif(commercial_registration, ''), '7999999907') where id = company;  -- 312: a CR so the 3-offer cap does not apply
  -- 2026-12-06: the owner's wizard tests on bbb can clear what it sells: give it civil with no specialty filter and no exclusions, unpaused (rolled back)
  delete from profile_specialties where profile_id = company;
  delete from supplier_excluded_products where profile_id = company;
  delete from profile_sectors where profile_id = company;
  insert into profile_sectors (profile_id, sector) values (company, 'civil');
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. buyer creates a 2-material request
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city,
                    delivery_required, delivery_location, delivery_geo, hide_identity, expires_at, status)
  values (buyer, 'civil', 'أسمنت +1 أصناف أخرى', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"},
            {"sector":"civil","product_name":"بلك","sub_category":"blocks","quantity":100,"unit":"حبة"}]'::jsonb,
          20, 'كيس', 'الرياض', 'الرياض', true, 'حي النرجس، شارع الاختبار', '24.8,46.6', true, now() + interval '2 days', 'open')
  returning id, ref_no into v_rfq, v_ref;
  select product_name into t from rfqs where id = v_rfq;
  if t = 'حزمة توريدات (مادتان)' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL rfq name=' || t; end if;

  reset role;
  select count(*) into n from notifications where type = 'new_rfq' and data->>'rfq_id' = v_rfq::text
     and data->>'url' like '/supplier/dashboard/rfq/%' and body like 'طلب رقم ' || v_ref || ' ·%';  -- 259: plain label with the material
  if n > 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL suppliers not notified with ref'; end if;

  -- H2: the owner still sees the location
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from rfq_private where rfq_id = v_rfq and delivery_location like 'حي النرجس%';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL owner cannot see location'; end if;
  reset role;

  -- 2. pre-award message: buyer is masked as "مشترٍ"
  --    M4: the buyer can't open a thread with a supplier who hasn't quoted; the supplier can (visible open request)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.get_or_create_conversation(v_rfq, emp);
    bad := bad + 1; log := log || ' FAIL buyer opened a thread with a non-bidder';
  exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  v_conv := public.get_or_create_conversation(v_rfq, sup);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.send_message(v_conv, 'اختبار: هل الأسمنت متوفر؟ اتصل 0551234567');
  reset role;
  select title into t from notifications where user_id = sup and data->>'conversation_id' = v_conv::text order by created_at desc limit 1;
  if t = 'رسالة جديدة من مشتري' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL msg title=' || coalesce(t, 'null'); end if;
  select count(*) into n from messages where conversation_id = v_conv and body like '%0551234567%';
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL phone not masked pre-award'; end if;

  -- 3. supplier sees the request without the buyer identity, and quotes
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.get_rfq_for_viewer(v_rfq);
  if r is not null and not (r ? 'contractor_id') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL viewer rfq/identity'; end if;
  -- H2: the precise delivery location is not readable before winning (table, private table, viewer)
  select count(*) into n from rfqs where id = v_rfq and (delivery_location is not null or delivery_geo is not null);
  if n = 0 and not exists (select 1 from rfq_private where rfq_id = v_rfq) and not (r ? 'delivery_location')
    then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL location visible before award'; end if;
  if public.can_submit_quote() then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL supplier cannot quote'; end if;
  insert into offers (rfq_id, supplier_id, total_price, status, source_type, availability, item_prices)
  values (v_rfq, sup, 500, 'accepted', 'shop', 'now',
          '[{"item_index":0,"product_name":"أسمنت","quantity":20,"unit":"كيس","unit_price":25,"total":500,"warranty":"بدون ضمان"}]'::jsonb)
  returning id into v_offer;
  select status::text into t from offers where id = v_offer;
  if t = 'pending' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL supplier self-accepted=' || t; end if;
  -- pricing agent (independent seller) names the source shop (migration 213)
  perform public.set_offer_source(v_offer, 'محل اختبار', 'الرياض', 'حي الملز', '0500000000');
  -- supplier cannot quote as someone else
  begin
    insert into offers (rfq_id, supplier_id, total_price) values (v_rfq, company, 1);
    bad := bad + 1; log := log || ' FAIL quoted as another supplier';
  exception when others then ok := ok + 1; end;

  reset role;
  select count(*) into n from offers where id = v_offer and submitted_by = sup and item_prices->0->>'warranty' = 'بدون ضمان';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL submitted_by/warranty'; end if;
  select count(*) into n from notifications where user_id = buyer and type = 'rfq_offer' and data->>'offer_id' = v_offer::text
     and data->>'url' = '/contractor/rfq/' || v_rfq;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer new-offer notification'; end if;

  -- 4. a stranger cannot see the buyer's offers
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from offers where rfq_id = v_rfq;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL stranger sees offers'; end if;

  -- 5. company team: employee quotes for the company
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  v_tok := public.create_company_invite('member')->>'token';
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  if (public.accept_company_invite(v_tok)->>'ok')::boolean then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL accept invite'; end if;
  perform set_config('app.bypass_locks', 'off', true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
  values (v_rfq, company, 480, 'own_stock', '[{"item_index":0,"product_name":"أسمنت","quantity":20,"unit":"كيس","total":480}]'::jsonb)
  returning id into v_offer2;
  begin
    insert into offers (rfq_id, supplier_id, total_price) values (v_rfq, emp, 1);
    bad := bad + 1; log := log || ' FAIL employee quoted as self';
  exception when others then ok := ok + 1; end;
  reset role;
  select count(*) into n from offers where id = v_offer2 and submitted_by = emp;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL employee offer'; end if;
  -- 265 (UX-027/UX-124): a team member gets no second copy of a new request, but does get reduction requests
  insert into notifications (user_id, type, title, body, data) values
    (company, 'new_rfq', 'e2e', 'e2e', jsonb_build_object('rfq_id', 'e2e-fanout')),
    (company, 'new_message', 'e2e', 'e2e', jsonb_build_object('rfq_id', 'e2e-fanout', 'kind', 'reduction_request')),
    (company, 'new_message', 'e2e', 'e2e', jsonb_build_object('rfq_id', 'e2e-fanout'));
  select count(*) filter (where type = 'new_rfq'), count(*) filter (where type = 'new_message') into n, n2
    from notifications where user_id = emp and data->>'rfq_id' = 'e2e-fanout';
  if n = 0 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL team fan-out new_rfq=' || n || ' messages=' || n2; end if;

  -- 6. buyer awards item 0 to the shop and finalizes
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from offers where rfq_id = v_rfq;
  if n = 2 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer sees ' || n || ' offers'; end if;
  r := public.get_offer_source(v_offer);
  if r->>'area' = 'حي الملز' and r->>'name' is null then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL source shop shown before deal'; end if;
  perform public.award_rfq_item(v_rfq, 0, v_offer);
  -- 257: a tentative item award does not reveal the source shop yet
  if public.get_offer_source(v_offer)->>'name' is null then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL source shop revealed before finalize (257)'; end if;
  perform public.finalize_rfq_awards(v_rfq);
  reset role;
  select status::text into t from offers where id = v_offer;
  if t = 'accepted' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL award status=' || t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  -- 248: after the deal the buyer sees the shop NAME (consumer law), never its phone
  if public.get_offer_source(v_offer)->>'name' is not null and public.get_offer_source(v_offer)->>'phone' is null then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL source shop name not shown (or phone shown) to the buyer after the deal (248)'; end if;
  -- H2: the supplier who won now sees the location
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from rfq_private where rfq_id = v_rfq;
  reset role;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL winner cannot see location'; end if;
  -- 326: a cancelled deal (deal_closed_at) no longer opens the location, the buyer's identity or the source shop
  perform set_config('app.bypass_locks', 'on', true);
  update offers set deal_closed_at = now() where id = v_offer;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from rfq_private where rfq_id = v_rfq;
  select revealed::text into t from public.get_rfq_contractor(v_rfq);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  if n = 0 and t = 'false' and public.get_offer_source(v_offer)->>'name' is null then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL cancelled deal still opens location=' || n || ' identity=' || coalesce(t, 'null') || ' (326)'; end if;
  perform set_config('app.bypass_locks', 'on', true);
  update offers set deal_closed_at = null where id = v_offer;
  perform set_config('app.bypass_locks', 'off', true);
  select status::text into t from offers where id = v_offer2;
  if t = 'rejected' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL losing offer=' || t; end if;
  select count(*) into n from notifications where user_id = sup and type = 'offer_accepted' and data->>'offer_id' = v_offer::text
     and data->>'url' = '/supplier/dashboard/rfq/' || v_rfq;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL award notification count=' || n; end if;
  select count(*) into n from notifications where user_id = emp and type = 'offer_rejected' and data->>'offer_id' = v_offer2::text;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL team copy of rejection'; end if;
  -- 265 (UX-094): the losing company (through its employee) learns why, with no numbers; another seller can't ask
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  t := public.my_offer_outcome(v_offer2);
  if t in ('price', 'delivery', 'other') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL offer outcome=' || coalesce(t, 'null'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  begin
    perform public.my_offer_outcome(v_offer2);
    bad := bad + 1; log := log || ' FAIL another seller read an offer outcome';
  exception when others then ok := ok + 1; end;
  -- 265 (UX-100): the winning supplier has an active deal before receipt
  if public.my_active_deal_count() >= 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL active deal count'; end if;
  reset role;

  -- 7. delivery -> invoice -> receipt -> payment
  perform set_config('app.deal_write', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.confirm_delivery(v_offer);
    bad := bad + 1; log := log || ' FAIL delivery confirmed without invoice';
  exception when others then ok := ok + 1; end;
  r := public.attach_supplier_invoice(v_offer,
         'https://afqksuduomkdqrcohntk.supabase.co/storage/v1/object/public/licenses/' || sup || '/offer-e2e.pdf', 'فاتورة.pdf');
  perform public.confirm_delivery(v_offer);
  if r->>'supplier_invoice_name' = 'فاتورة.pdf' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL attach invoice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  if public.can_access_shared_file(sup || '/offer-e2e.pdf') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer cannot open invoice'; end if;
  begin
    perform public.attach_supplier_invoice(v_offer, 'https://x/licenses/' || buyer || '/a.pdf', 'x');
    bad := bad + 1; log := log || ' FAIL buyer attached invoice';
  exception when others then ok := ok + 1; end;
  perform public.confirm_receipt(v_offer);
  perform public.mark_paid(v_offer);
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  perform public.confirm_payment(v_offer);
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  if not public.can_access_shared_file(sup || '/offer-e2e.pdf') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL stranger opens invoice'; end if;
  reset role;
  select count(*) into n from offers where id = v_offer and supplier_delivered_at is not null and received_at is not null
     and payment_status = 'paid' and payment_confirmed_at is not null;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL deal stages'; end if;
  select count(*) into n from notifications where user_id = buyer and data->>'offer_id' = v_offer::text
     and title in ('أكّد المورد التوصيل', 'أرفق المورد فاتورته');
  if n = 2 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer deal notifications=' || n; end if;
  -- 275 (round-4 UX-005): payment notices reach both parties
  select count(*) into n from notifications where data->>'offer_id' = v_offer::text
     and ((user_id = sup and data->>'kind' = 'paid') or (user_id = buyer and data->>'kind' = 'payment_confirmed'));
  if n = 2 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL payment notices=' || n; end if;
  select count(*) into n from notifications where user_id = sup and data->>'offer_id' = v_offer::text and title = 'أكّد المشتري الاستلام';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL receipt notification'; end if;

  -- 8. post-award: the buyer may change no price; the supplier no deal stamp
  perform set_config('app.deal_write', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update offers set total_price = 1, supplier_invoice_url = null where id = v_offer;
  reset role;
  select count(*) into n from offers where id = v_offer and total_price = 500 and supplier_invoice_url is not null;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL buyer edited price/invoice'; end if;
  -- 8b. (148) after acceptance the supplier can't change the deal terms; nobody can insert notifications
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update offers set delivery_days = 99, po_number = 'X' where id = v_offer;
  begin
    insert into notifications (user_id, type, title, body) values (sup, 'new_message', 'x', 'y');
    bad := bad + 1; log := log || ' FAIL user inserted a notification';
  exception when others then ok := ok + 1; end;
  reset role;
  select count(*) into n from offers where id = v_offer and coalesce(delivery_days, -1) <> 99 and po_number is distinct from 'X';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL accepted deal terms edited'; end if;

  -- 9. H3/H5: once a deal is accepted the buyer can neither unaward nor delete the request
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.unaward_rfq_item(v_rfq, 0);
    bad := bad + 1; log := log || ' FAIL unaward after deal';
  exception when others then ok := ok + 1; end;
  begin
    perform public.delete_rfq(v_rfq);
    bad := bad + 1; log := log || ' FAIL deleted a request with a deal';
  exception when others then ok := ok + 1; end;
  reset role;

  -- 10. H5: an un-finalized award does not unlock contact (award → read phone → unaward)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'بلك', array['civil'],
          '[{"sector":"civil","product_name":"بلك","sub_category":"blocks","quantity":50,"unit":"حبة"}]'::jsonb,
          50, 'حبة', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
  values (v_rfq, company, 100, 'own_stock', '[{"item_index":0,"product_name":"بلك","quantity":50,"unit":"حبة","unit_price":2,"total":100}]'::jsonb)
  returning id into v_offer2;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.award_rfq_item(v_rfq, 0, v_offer2);
  -- (shares_deal_with can't be asserted here: the test buyer has older real deals with company)
  v_conv := public.get_or_create_conversation(v_rfq, company);   -- company quoted → allowed
  perform public.send_message(v_conv, 'رقمي ٠٥٥٩٨٧٦٥٤٣');   -- Arabic-Indic digits are masked too (148)
  if not exists (select 1 from messages where conversation_id = v_conv and body like '%٠٥٥٩٨٧٦٥٤٣%')
    then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL award alone unmasks contact'; end if;
  perform public.unaward_rfq_item(v_rfq, 0);   -- still allowed while open and nothing accepted
  -- 278 (round-5 UX-048): an open request with a live offer cannot be deleted, only cancelled
  begin
    perform public.delete_rfq(v_rfq);
    bad := bad + 1; log := log || ' FAIL deleted an open request with live offers';
  exception when others then ok := ok + 1; end;
  update rfqs set status = 'cancelled' where id = v_rfq;
  -- the cancel trigger sets transaction-local bypass flags; one request = one transaction in production, so reset them here
  perform set_config('app.bypass_locks', 'off', true); perform set_config('app.deal_write', 'off', true);
  -- H3: a request with no deal can still be deleted by its owner (once cancelled)
  perform public.delete_rfq(v_rfq);
  reset role;
  select count(*) into n from rfqs where id = v_rfq;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL owner cannot delete a request without a deal'; end if;

  -- 11. H4: market prices never expose a product with fewer than 3 accepted samples
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.get_market_prices() where offer_count < 3;
  reset role;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL market prices with < 3 samples'; end if;

  -- 12. M1: with offers on it, the buyer can't swap materials, move the deadline or reopen
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
  values (v_rfq, sup, 250, 'shop', '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":25,"total":250}]'::jsonb)
  returning id into v_offer;
  perform public.set_offer_source(v_offer, 'محل اختبار', 'الرياض', null, null);
  -- M2: no reduction was requested → the supplier can't change the price this way
  begin
    perform public.submit_price_reduction(v_offer, 999);
    bad := bad + 1; log := log || ' FAIL price change without a reduction request';
  exception when others then ok := ok + 1; end;
  -- (148) negative prices are refused
  begin
    update offers set item_prices = '[{"item_index":0,"product_name":"أسمنت","unit_price":-5,"total":-50}]'::jsonb where id = v_offer;
    bad := bad + 1; log := log || ' FAIL negative item price accepted';
  exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  begin
    update rfqs set items = jsonb_set(items, '{0,product_name}', '"حديد تسليح"') where id = v_rfq;
    bad := bad + 1; log := log || ' FAIL materials swapped after pricing';
  exception when others then ok := ok + 1; end;
  begin
    update rfqs set expires_at = now() + interval '9 days' where id = v_rfq;
    bad := bad + 1; log := log || ' FAIL deadline moved directly';
  exception when others then ok := ok + 1; end;
  update rfqs set notes = 'ملاحظة جديدة' where id = v_rfq;   -- notes stay editable
  -- M2: after a reduction request, only a lower price is accepted and item prices follow it
  perform public.request_price_reduction(v_offer, 24, null);
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  begin
    perform public.submit_price_reduction(v_offer, 300);
    bad := bad + 1; log := log || ' FAIL price raised via reduction';
  exception when others then ok := ok + 1; end;
  perform public.submit_price_reduction(v_offer, 200);
  reset role;
  select count(*) into n from offers where id = v_offer and total_price = 200 and (item_prices->0->>'total')::numeric = 200
     and (item_prices->0->>'unit_price')::numeric = 20;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL reduction did not rescale item prices'; end if;
  -- 265 (UX-028): «تم تخفيض السعر» opens the offer and shows a formatted buyer-facing amount
  select count(*) into n from notifications where user_id = buyer and data->>'kind' = 'reduction_response'
     and data->>'offer_id' = v_offer::text and data->>'url' = '/contractor/rfq/' || v_rfq || '/offer/' || v_offer
     and body ~ '[0-9] ر[.]س[.]$';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL reduction notice link/amount'; end if;
  -- 265 (UX-033): «لا أستطيع التخفيض» closes a second reduction request and tells the buyer; another seller can't decline
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.request_price_reduction(v_offer, 24, null);
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  begin
    perform public.decline_price_reduction(v_offer);
    bad := bad + 1; log := log || ' FAIL another seller declined a reduction';
  exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  perform public.decline_price_reduction(v_offer);
  reset role;
  select count(*) into n from offers where id = v_offer and reduction_deadline is null and total_price = 200;
  select count(*) into n2 from notifications where user_id = buyer and data->>'kind' = 'reduction_declined' and data->>'offer_id' = v_offer::text;
  if n = 1 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL decline reduction offer=' || n || ' notice=' || n2; end if;
  -- 265 (UX-121): extending the deadline tells the supplier with a readable Riyadh date
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.extend_rfq_deadline(v_rfq, now() + interval '5 days');
  reset role;
  select count(*) into n from notifications where user_id = sup and type = 'rfq_expiring' and data->>'rfq_id' = v_rfq::text
     and data->>'kind' = 'deadline_extended' and body like '%الساعة%';
  if n >= 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL deadline extension notice'; end if;

  -- 13. audit 2026-11-01 (migration 183)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- terms frozen once offers exist
  begin
    update rfqs set region = 'مكة المكرمة', city = 'جدة' where id = v_rfq;
    bad := bad + 1; log := log || ' FAIL terms changed after pricing';
  exception when others then ok := ok + 1; end;
  -- a request with a selection can't be cancelled
  perform public.award_rfq_item(v_rfq, 0, v_offer);
  begin
    update rfqs set status = 'cancelled' where id = v_rfq;
    bad := bad + 1; log := log || ' FAIL cancelled a request with a selection';
  exception when others then ok := ok + 1; end;
  -- rejecting the offer drops its selection
  update offers set status = 'rejected' where id = v_offer;
  reset role;
  select count(*) into n from rfq_item_awards where offer_id = v_offer;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL rejected offer kept its selection'; end if;
  -- verified-only / supplier-type targeting enforced on the offer
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status, verified_only, target_tiers)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open', true, array['company'])
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  begin
    insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, sup, 250, 'shop');
    bad := bad + 1; log := log || ' FAIL shop quoted on a verified-companies-only request';
  exception when others then ok := ok + 1; end;
  -- 186: a supplier who neither quoted nor chatted can't read the request row (contractor_id)
  select count(*) into n from rfqs where id = v_rfq;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL non-party reads the rfqs row'; end if;
  -- the employee answers an info request and cancels for the company (acting_uid)
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
  values (v_rfq, company, 240, 'own_stock', '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":24,"total":240}]'::jsonb)
  returning id into v_offer2;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  begin
    perform public.respond_offer_info(v_offer2, 'متوفر في المستودع');
    ok := ok + 1;
  exception when others then bad := bad + 1; log := log || ' FAIL employee reply: ' || sqlerrm; end;
  -- the buyer confirms receipt even if the supplier never pressed «تأكيد التسليم»
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.award_rfq_item(v_rfq, 0, v_offer2);
  perform public.finalize_rfq_awards(v_rfq);
  begin
    perform public.confirm_receipt(v_offer2);
    ok := ok + 1;
  exception when others then bad := bad + 1; log := log || ' FAIL receipt before delivery click: ' || sqlerrm; end;
  reset role;
  select count(*) into n from offers where id = v_offer2 and received_at is not null and supplier_delivered_at is not null;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL receipt did not record delivery'; end if;
  -- 189: the confirmed deal (not the selection) writes the price history, once
  select count(*) into n from market_price_snapshots where offer_id = v_offer2;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL price history rows=' || n; end if;
  -- 190: adding a material from another sector re-routes the request
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform public.edit_rfq(v_rfq, jsonb_build_object('items',
    '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"},
      {"sector":"electrical","product_name":"كيبل كهرباء","sub_category":"cables","quantity":100,"unit":"م.ط"}]'::jsonb));
  reset role;
  select count(*) into n from rfqs where id = v_rfq and sectors @> array['civil', 'electrical'];
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL edit did not re-route sectors'; end if;

  -- 191: partial award with a delivery fee → the supplier confirms (lower, never higher)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"},
            {"sector":"civil","product_name":"بلك","sub_category":"blocks","quantity":100,"unit":"حبة"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices, extra_charges)
  values (v_rfq, company, 800, 'own_stock',
          '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":25,"total":250},
            {"item_index":1,"product_name":"بلك","quantity":100,"unit":"حبة","unit_price":2.5,"total":250}]'::jsonb,
          '[{"label":"توصيل","amount":300}]'::jsonb)
  returning id into v_offer;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.award_rfq_item(v_rfq, 0, v_offer);
  perform public.finalize_rfq_awards(v_rfq);
  reset role;
  select count(*) into n from offers where id = v_offer and extras_pending;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL partial award did not hold the delivery fee'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.confirm_partial_extras(v_offer, '[{"label":"توصيل","amount":500}]'::jsonb);
    bad := bad + 1; log := log || ' FAIL delivery fee raised on confirm';
  exception when others then ok := ok + 1; end;
  perform public.confirm_partial_extras(v_offer, '[{"label":"توصيل","amount":120}]'::jsonb);
  reset role;
  select count(*) into n from offers where id = v_offer and not extras_pending and (extra_charges->0->>'amount')::numeric = 120;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL confirmed delivery fee not saved'; end if;

  -- 196: a line's installation amount can't be negative
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update offers set item_prices = '[{"item_index":0,"product_name":"أسمنت","unit_price":25,"total":250,"material_total":260,"install_total":-10,"install_offered":true}]'::jsonb where id = v_offer;
    bad := bad + 1; log := log || ' FAIL negative install price accepted';
  exception when others then ok := ok + 1; end;
  reset role;

  -- 213/214: a pricing agent (independent) can't be chosen without a source shop, nor above his cap (15,000 / 50,000 SAR)
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":3000,"unit":"كيس"}]'::jsonb,
          3000, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
  values (v_rfq, sup, 60000, 'shop', '[{"item_index":0,"product_name":"أسمنت","quantity":3000,"unit":"كيس","unit_price":20,"total":60000}]'::jsonb)
  returning id into v_offer;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  begin
    perform public.award_rfq_item(v_rfq, 0, v_offer);
    bad := bad + 1; log := log || ' FAIL agent offer without a source shop chosen';
  exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  perform public.set_offer_source(v_offer, 'محل اختبار', null, null, null);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  begin
    perform public.award_rfq_item(v_rfq, 0, v_offer);
    bad := bad + 1; log := log || ' FAIL agent deal above the cap chosen';
  exception when others then ok := ok + 1; end;
  reset role;

  -- 219: a seller whose mobile isn't verified can't send a quote
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = null where id = emp;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  begin
    insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, company, 100, 'own_stock');
    bad := bad + 1; log := log || ' FAIL unverified phone sent a quote';
  exception when others then ok := ok + 1; end;
  reset role;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = now() where id = emp;
  perform set_config('app.bypass_locks', 'off', true);

  -- 299: a supplier who was not chosen learns his rank, the price band and the buyer's reasons,
  -- never who won; only the request owner records the reasons; nobody writes the loss columns
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, vat_included, item_prices)
  values (v_rfq, company, 300, 'own_stock', true, '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":30,"total":300}]'::jsonb)
  returning id into v_lw;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, vat_included, item_prices)
  values (v_rfq, sup, 330, 'shop', true, '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":33,"total":330}]'::jsonb)
  returning id into v_ll;
  begin
    perform public.set_award_reasons(v_rfq, array['delivery'], null);
    bad := bad + 1; log := log || ' FAIL a supplier set the award reasons (299)';
  exception when others then ok := ok + 1; end;
  -- the loss columns can't be written by the supplier
  update offers set loss_rank = 1, loss_cheaper = true where id = v_ll;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.set_award_reasons(v_rfq, array['delivery', 'quality'], 'اختبار');
  perform public.accept_offer(v_lw);
  reset role;
  select count(*) into n from offers where id = v_ll and status = 'rejected' and loss_rank = 2 and loss_of = 2
     and loss_gap_band = '5-10' and loss_reasons @> array['delivery', 'quality'] and loss_cheaper = false;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL loss rank/band/reasons not stored (299)'; end if;
  select count(*) into n from notifications where user_id = sup and type = 'offer_rejected' and data->>'offer_id' = v_ll::text
     and data->>'kind' = 'lost' and data->>'rank' = '2' and data->>'of' = '2' and data->>'gap_band' = '5-10'
     and body like 'كان ترتيب عرضك الثاني من 2%' and body like '%سرعة التوصيل%';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL lost notice (299)'; end if;
  -- the loser reads no other offer of the request (winner identity / price) and the notice names nobody
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from offers where rfq_id = v_rfq and id <> v_ll;
  r := public.my_win_stats();
  reset role;
  select count(*) into n2 from notifications where user_id = sup and data->>'offer_id' = v_ll::text
     and (data ? 'supplier_id' or data::text like '%' || company::text || '%' or data::text like '%' || v_lw::text || '%');
  if n = 0 and n2 = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL loser sees the winner (299) offers=' || n || ' notices=' || n2; end if;
  if (r->>'sent')::int >= 1 and (r->>'lost')::int >= 1 and r ? 'top_reasons' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL my_win_stats=' || coalesce(r::text, 'null'); end if;

  -- 308 (#8): an offer the buyer declines before choosing any other gets the honest 'declined' notice;
  -- (#24) after the award it still gets its rank / band / reasons and the lost notice, once
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, vat_included, item_prices)
  values (v_rfq, company, 300, 'own_stock', true, '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":30,"total":300}]'::jsonb)
  returning id into v_lw;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  insert into offers (rfq_id, supplier_id, total_price, source_type, vat_included, item_prices)
  values (v_rfq, sup, 330, 'shop', true, '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":33,"total":330}]'::jsonb)
  returning id into v_ll;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  update offers set status = 'rejected' where id = v_ll;
  reset role;
  select count(*) into n from notifications where user_id = sup and type = 'offer_rejected' and data->>'offer_id' = v_ll::text
     and data->>'kind' = 'declined' and title = 'لم يقبل المشتري عرضك' and body like '%ولم يختر عرضاً آخر بعد.'
     and body not like '%مورداً آخر%';
  select count(*) into n2 from offers where id = v_ll and status = 'rejected' and loss_of is null and loss_noticed_at is null;
  if n = 1 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL declined notice (308 #8) n=' || n || ' unstamped=' || n2; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.set_award_reasons(v_rfq, array['delivery'], null);
  perform public.accept_offer(v_lw);
  reset role;
  select count(*) into n from offers where id = v_ll and status = 'rejected' and loss_rank = 2 and loss_of = 2
     and loss_gap_band = '5-10' and loss_reasons @> array['delivery'] and loss_noticed_at is not null;
  select count(*) into n2 from notifications where user_id = sup and type = 'offer_rejected' and data->>'offer_id' = v_ll::text
     and data->>'kind' = 'lost' and data->>'rank' = '2' and data->>'gap_band' = '5-10';
  if n = 1 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL prior-declined loss (308 #24) stats=' || n || ' lost=' || n2; end if;
  -- the supplier can't stamp or clear the marker himself
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin update offers set loss_noticed_at = null, loss_rank = 1 where id = v_ll; exception when others then null; end;
  reset role;
  select count(*) into n from offers where id = v_ll and loss_noticed_at is not null and loss_rank = 2;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL loss marker writable (308)'; end if;

  -- 192: retention — a request that ended without a deal 70 days ago is deleted (offers, chat) and
  -- archived anonymously; a request with a deal is kept
  reset role;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '1 day', 'open')
  returning id into v_rfq;
  insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, sup, 100, 'shop') returning id into v_offer;
  insert into conversations (rfq_id, contractor_id, supplier_id) values (v_rfq, buyer, sup) returning id into v_conv;
  perform set_config('app.deal_write', 'on', true);
  update rfqs set status = 'expired', expires_at = now() - interval '70 days', closed_at = now() - interval '70 days' where id = v_rfq;
  perform public.purge_rfqs(array[v_rfq, v_offer2]);   -- v_offer2 is a deal's offer id, not a request: ignored
  select count(*) into n from rfqs where id = v_rfq;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL expired request not purged'; end if;
  select count(*) into n from rfq_archive where rfq_id = v_rfq and offers_count = 1;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL purged request not archived'; end if;
  select count(*) into n from offers where id = v_offer2 and status = 'accepted';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL a deal was touched by the purge'; end if;

  -- 300/301: seller settings in routing (pause, delivery range + fallback, soft minimum)
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  -- control: with no settings the verified company (civil, Riyadh) receives a cement request
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(*) into n from notifications where user_id = company and type = 'new_rfq' and data->>'rfq_id' = v_rfq::text;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL control: company not notified (301)'; end if;
  -- 317: a seller who was not sent an open request he matches gets it when he saves what he sells
  delete from rfq_recipients where rfq_id = v_rfq and supplier_id = company;
  n := public.catch_up_supplier_rfqs(company);
  select count(*) into n2 from rfq_recipients where rfq_id = v_rfq and supplier_id = company;
  if n >= 1 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL catch-up did not add the open request (317)'; end if;

  -- paused supplier: not notified, not a recipient, can't price a request he did not receive
  update profiles set receiving_paused_until = now() + interval '1 day' where id = company;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(*) into n from notifications where user_id = company and type = 'new_rfq' and data->>'rfq_id' = v_rfq::text;
  select count(*) into n2 from rfq_recipients where rfq_id = v_rfq and supplier_id = company;
  if n = 0 and n2 = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL paused supplier notified (301)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  begin
    insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, company, 100, 'own_stock');
    bad := bad + 1; log := log || ' FAIL paused supplier priced a new request (301)';
  exception when others then
    if sqlerrm like 'استقبال الطلبات موقوف%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL paused offer error=' || sqlerrm; end if;
  end;
  update profiles set receiving_paused_until = null where id = company;

  -- out of radius: not notified while others cover the line, and can't price it
  update profiles set service_mode = 'radius', service_radius_km = 5 where id = company;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_geo, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', '21.54,39.17', now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(*) into n from notifications where user_id = company and type = 'new_rfq' and data->>'rfq_id' = v_rfq::text;
  select count(*) into n2 from notifications nn join profiles pp on pp.id = nn.user_id
   where nn.type = 'new_rfq' and nn.data->>'rfq_id' = v_rfq::text and pp.role::text = 'supplier' and not (nn.data ? 'uncovered');
  if n = 0 and n2 > 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL out-of-radius company=' || n || ' others=' || n2 || ' (301)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  begin
    insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, company, 100, 'own_stock');
    bad := bad + 1; log := log || ' FAIL out-of-range supplier priced (301)';
  exception when others then
    if sqlerrm like 'هذا الطلب خارج نطاق التوصيل%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL range offer error=' || sqlerrm; end if;
  end;

  -- nobody covers the line inside his range → fallback to the nearest (max 3), flagged out_of_range,
  -- the admin alert still fires, and a fallback recipient is not refused for range / pause
  update profiles set service_mode = 'radius', service_radius_km = 5 where role::text = 'supplier';
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_geo, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'مكة المكرمة', 'جدة', '21.54,39.17', now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(distinct nn.user_id) into n from notifications nn join profiles pp on pp.id = nn.user_id
   where nn.type = 'new_rfq' and nn.data->>'rfq_id' = v_rfq::text and pp.role::text = 'supplier' and pp.employer_id is null
     and (nn.data->>'out_of_range')::boolean is true;
  select count(*) into n2 from rfq_recipients where rfq_id = v_rfq and out_of_range;
  if n between 1 and 3 and n2 = n then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL fallback notified=' || n || ' recipients=' || n2 || ' (301)'; end if;
  select count(*) into n from notifications nn join profiles a on a.id = nn.user_id
   where a.role::text = 'admin' and nn.data->>'rfq_id' = v_rfq::text and nn.data ? 'uncovered' and nn.data ? 'fallback';
  if n > 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL coverage alert missing for a fallback line (301)'; end if;
  select x.supplier_id into v_lw from rfq_recipients x where x.rfq_id = v_rfq and x.out_of_range limit 1;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = coalesce(phone_verified_at, now()), email_verified_at = coalesce(email_verified_at, now()) where id = v_lw;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_lw, 'role', 'authenticated')::text, true);
  begin
    insert into offers (rfq_id, supplier_id, total_price, source_type) values (v_rfq, v_lw, 100, 'own_stock');
    ok := ok + 1;
  exception when others then
    if sqlerrm like '%نطاق%' or sqlerrm like '%موقوف%' then bad := bad + 1; log := log || ' FAIL fallback recipient cannot price: ' || sqlerrm;
    else ok := ok + 1; end if;   -- other gates of that account (CR, agent rules) are not this check
  end;
  update profiles set service_mode = null, service_radius_km = null where role::text = 'supplier';

  -- soft minimum: a request estimated below the minimum is not notified but sits in the feed as small;
  -- a request with no estimate is never held back
  update profiles set min_order_value = 100000 where id = company;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, estimated_value, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'],
          '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
          10, 'كيس', 'الرياض', 'الرياض', 500, now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(*) into n from notifications where user_id = company and type = 'new_rfq' and data->>'rfq_id' = v_rfq::text;
  select count(*) into n2 from rfq_recipients where rfq_id = v_rfq and supplier_id = company and small;
  if n = 0 and n2 = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL small request notified=' || n || ' small_row=' || n2 || ' (301)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.get_supplier_feed(null, 0, 300) f where f->>'id' = v_rfq::text and (f->>'small')::boolean;
  reset role;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL small request not in the feed (301)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
  values (buyer, 'civil', 'مادة اختبار بلا سعر', array['civil'],
          '[{"sector":"civil","product_name":"مادة اختبار بلا سعر","sub_category":"cement","quantity":1,"unit":"كيس"}]'::jsonb,
          1, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
  returning id into v_rfq;
  select count(*) into n from notifications where user_id = company and type = 'new_rfq' and data->>'rfq_id' = v_rfq::text;
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL no-estimate request held back by the minimum (301)'; end if;
  update profiles set min_order_value = 0 where id = company;

  -- 305 + 312: cr_enforce off (launch) = a shop with no CR sends 3 offers, the 4th is refused (CR_REQUIRED);
  -- those 3 can be chosen and the buyer never sees a pending offer; on = refused outright, launch-period offers stay unchoosable until the CR
  update notify_config set cr_enforce = false where id = true;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set provider_type = 'retail_shop', commercial_registration = null where id = sup;
  perform set_config('app.bypass_locks', 'off', true);
  n := 0; t := null;
  for i in 1..4 loop
    perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
    insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
    values (buyer, 'civil', 'أسمنت', array['civil'],
            '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
            10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
    returning id into v_rfq;
    perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
    begin
      insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
      values (v_rfq, sup, 300, 'own_stock', '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":30,"total":300}]'::jsonb)
      returning id into v_offer;
      n := n + 1; v_rfqs := v_rfqs || v_rfq; v_offs := v_offs || v_offer;
    exception when others then get stacked diagnostics t = pg_exception_hint;
    end;
  end loop;
  select count(*) into n2 from offers where supplier_id = sup and pre_cr and id = any(v_offs);
  if n = 3 and n2 = 3 and t = 'CR_REQUIRED' then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL launch: no-CR offers sent=' || n || ' flagged=' || n2 || ' hint=' || coalesce(t, 'none') || ' (312)'; end if;
  set local role authenticated;
  r := public.my_pricing_gate();
  select count(*) into n from offers o where o.id = any(v_offs) and public.cr_pending(o);
  reset role;
  if (r->>'cr_missing')::boolean and (r->>'cr_required')::boolean and not (r->>'enforce')::boolean and (r->>'pre_cr_left')::int = 0 and n = 0
  then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL launch gate=' || coalesce(r::text, 'null') || ' pending=' || n || ' (305)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  begin
    perform public.award_rfq_item(v_rfqs[1], 0, v_offs[1]);
    select count(*) into n from rfq_item_awards where rfq_id = v_rfqs[1] and offer_id = v_offs[1];
    if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL launch: no-CR offer not awarded (305)'; end if;
  exception when others then bad := bad + 1; log := log || ' FAIL launch: no-CR award refused ' || sqlerrm || ' (305)';
  end;
  begin
    perform public.accept_offer(v_offs[2]);
    select count(*) into n from offers where id = v_offs[2] and status = 'accepted';
    if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL launch: no-CR offer not accepted (305)'; end if;
  exception when others then bad := bad + 1; log := log || ' FAIL launch: no-CR accept refused ' || sqlerrm || ' (305)';
  end;
  -- enforcement on: a new offer without a CR is refused; a launch-period offer can't be chosen until the CR
  update notify_config set cr_enforce = true where id = true;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
    insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, expires_at, status)
    values (buyer, 'civil', 'أسمنت', array['civil'],
            '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":10,"unit":"كيس"}]'::jsonb,
            10, 'كيس', 'الرياض', 'الرياض', now() + interval '2 days', 'open')
    returning id into v_rfq;
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  t := null;
  begin
      insert into offers (rfq_id, supplier_id, total_price, source_type, item_prices)
      values (v_rfq, sup, 300, 'own_stock', '[{"item_index":0,"product_name":"أسمنت","quantity":10,"unit":"كيس","unit_price":30,"total":300}]'::jsonb);
  exception when others then get stacked diagnostics t = pg_exception_hint;
  end;
  if t = 'CR_REQUIRED' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL enforce: no-CR offer not refused hint=' || coalesce(t, 'none') || ' (305)'; end if;
  set local role authenticated;
  r := public.my_pricing_gate();
  reset role;
  if (r->>'cr_required')::boolean and (r->>'enforce')::boolean then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL enforce gate=' || coalesce(r::text, 'null') || ' (305)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  begin
    perform public.award_rfq_item(v_rfqs[3], 0, v_offs[3]);
    bad := bad + 1; log := log || ' FAIL enforce: pre-CR offer chosen without a CR (305)';
  exception when others then
    if sqlerrm like 'لا يمكن اختيار هذا العرض قبل أن يضيف المورد سجله التجاري%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL enforce: pre-CR award error=' || sqlerrm; end if;
  end;
  begin
    perform public.accept_offer(v_offs[3]);
    bad := bad + 1; log := log || ' FAIL enforce: pre-CR offer accepted without a CR (305)';
  exception when others then
    if sqlerrm like 'لا يمكن اختيار هذا العرض%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL enforce: pre-CR accept error=' || sqlerrm; end if;
  end;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set commercial_registration = '7999999901' where id = sup;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  perform public.award_rfq_item(v_rfqs[3], 0, v_offs[3]);
  select count(*) into n from rfq_item_awards where rfq_id = v_rfqs[3] and offer_id = v_offs[3];
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL enforce: pre-CR offer not choosable after the CR (305)'; end if;
  update notify_config set cr_enforce = false where id = true;

  -- 305 B: a seller who has offers can't switch independent / company himself; he asks, an admin decides
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  t := null;
  begin
    perform public.set_seller_kind('independent', null);
  exception when others then get stacked diagnostics t = pg_exception_hint;
  end;
  if t = 'KIND_NEEDS_APPROVAL' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL kind switch after offers hint=' || coalesce(t, 'none') || ' (305)'; end if;
  perform public.set_seller_kind('company', 'distributor');  -- an activity inside the company kind stays self-service
  r := public.request_seller_kind_change('independent', 'أعمل الآن وسيطاً للتسعير');
  v_kr := (r->>'id')::uuid;
  t := null;
  begin
    perform public.request_seller_kind_change('independent', 'طلب ثانٍ للاختبار');
  exception when others then get stacked diagnostics t = pg_exception_hint;
  end;
  select count(*) into n from seller_kind_requests where supplier_id = sup;  -- RLS: own rows
  reset role;
  if t = 'KIND_REQUEST_PENDING' and n >= 1 and (select provider_type from profiles where id = sup) = 'distributor' then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL kind request pending=' || coalesce(t, 'none') || ' rows=' || n || ' (305)'; end if;
  select count(*) into n from notifications nn join profiles a on a.id = nn.user_id
   where a.role::text = 'admin' and nn.title = 'طلب تغيير نوع حساب بائع' and nn.created_at >= now() - interval '1 minute';
  if n >= 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL kind request: admins not notified (305)'; end if;
  -- the buyer can't read it, and a non-admin can't decide it
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from seller_kind_requests where id = v_kr;
  t := null;
  begin
    perform public.admin_decide_seller_kind(v_kr, true, null);
  exception when others then t := sqlerrm;
  end;
  reset role;
  if n = 0 and t = 'forbidden' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL kind request leak rows=' || n || ' decide=' || coalesce(t, 'allowed') || ' (305)'; end if;
  select id into v_admin from profiles where role::text = 'admin' order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  r := public.admin_decide_seller_kind(v_kr, true, null);
  reset role;
  select count(*) into n from notifications where user_id = sup and data->>'request_id' = v_kr::text;
  if (select provider_type from profiles where id = sup) = 'individual'
     and (select status from seller_kind_requests where id = v_kr) = 'approved' and n = 1 then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL kind request approve=' || coalesce(r::text, 'null') || ' notified=' || n || ' (305)'; end if;
  -- 309 (#35): the decision notice uses the UI label and carries status/to for the en/ur templates
  select count(*) into n from notifications where user_id = sup and data->>'request_id' = v_kr::text
     and body like '%وسيط تسعير%' and data->>'status' = 'approved' and data->>'to' = 'independent';
  if n = 1 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL kind decision notice labels (309 #35)'; end if;

  -- 310 (#23): workshop / online_store are not activities any more
  perform set_config('request.jwt.claims', json_build_object('sub', sup, 'role', 'authenticated')::text, true);
  set local role authenticated;
  t := null;
  begin
    perform public.set_seller_kind('company', 'workshop');
  exception when others then t := sqlerrm;
  end;
  -- 309 (#29): a non-admin can't set a seller's kind
  begin
    perform public.admin_set_seller_kind(sup, 'company', null, null);
    t := t || ' admin_set_seller_kind allowed';
  exception when others then null;
  end;
  reset role;
  if t = 'bad_activity' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL workshop activity / kind guard: ' || coalesce(t, 'allowed') || ' (310/309)'; end if;
  -- 309 (#29): the admin sets the kind: audited, the seller told, a pending request closed
  perform set_config('app.bypass_locks', 'on', true);
  insert into seller_kind_requests (supplier_id, from_kind, to_provider_type, reason)
  values (sup, 'independent', 'retail_shop', 'اختبار طلب معلّق') returning id into v_kr;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  r := public.admin_set_seller_kind(sup, 'company', null, 'تصحيح من الإدارة');
  reset role;
  select count(*) into n from notifications where user_id = sup and data->>'kind' = 'seller_kind' and data->>'status' = 'set'
     and data->>'to' = 'company' and body like 'أصبح حسابك حساب محل أو شركة.%';
  select count(*) into n2 from audit_logs where action = 'admin_set_seller_kind' and entity_id = sup and actor_id = v_admin;
  if (select provider_type from profiles where id = sup) = 'retail_shop' and n = 1 and n2 = 1
     and (select status from seller_kind_requests where id = v_kr) = 'approved' then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL admin_set_seller_kind=' || coalesce(r::text, 'null') || ' notice=' || n || ' audit=' || n2 || ' (309 #29)'; end if;
  -- 309 (#48): the launch switches are audited
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  perform public.admin_set_cr_enforce(false);
  perform public.admin_set_sms_down(false);
  reset role;
  select count(*) into n from audit_logs where actor_id = v_admin and action in ('admin_set_cr_enforce', 'admin_set_sms_down')
     and created_at >= now() - interval '1 minute';
  if n >= 2 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL launch switches not audited (309 #48)'; end if;

  -- 309 (#25): admin_close_account refuses an admin account; (#2) closing stamps closed_at
  select role::text into t from profiles where id = emp;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set role = 'admin' where id = emp;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  r := null;
  begin
    perform public.admin_close_account(emp);
    r := '"closed"'::jsonb;
  exception when others then r := to_jsonb(sqlerrm);
  end;
  reset role;
  perform set_config('app.bypass_locks', 'on', true);
  execute format('update profiles set role = %L where id = %L', t, emp);
  perform set_config('app.bypass_locks', 'off', true);
  if r = to_jsonb('admin_target'::text) and (select closed_at from profiles where id = emp) is null then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL admin account closed: ' || coalesce(r::text, 'null') || ' (309 #25)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  perform public.admin_close_account(emp);
  reset role;
  select count(*) into n from audit_logs where action = 'admin_close_account' and entity_id = emp;
  if (select closed_at from profiles where id = emp) is not null and n = 1 then ok := ok + 1;
  else bad := bad + 1; log := log || ' FAIL closed_at/audit on close (309 #2)'; end if;

  raise exception 'E2E: % passed, % failed |%', ok, bad, log;
end $$;
