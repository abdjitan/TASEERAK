-- Chat files (migration 324), rolled back. Report: "CHATFILES: n passed, m failed".
do $$
declare
  buyer   uuid := 'edc9cbfe-05b0-4805-9c42-037bfc6b7e79';
  company uuid := '58a5ac07-ec0d-4da8-a932-0379ff679416';
  emp     uuid := 'e6e39fc0-293a-41b2-847e-938964a705ab';
  v_rfq uuid; v_o uuid; v_c uuid; v_path text; v_id uuid; b boolean; ok int := 0; bad int := 0; log text := '';
begin
  update notify_config set phone_verify_required = false, sms_down = false where id = true;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = coalesce(phone_verified_at, now()), email_verified_at = coalesce(email_verified_at, now()) where id in (buyer, company);
  update profiles set provider_type = 'distributor', verification_status = 'verified',
         commercial_registration = coalesce(nullif(commercial_registration, ''), '7999999907') where id = company;
  delete from profile_specialties where profile_id = company;
  delete from supplier_excluded_products where profile_id = company;
  delete from profile_sectors where profile_id = company;
  insert into profile_sectors (profile_id, sector) values (company, 'civil');
  perform set_config('app.bypass_locks', 'off', true);

  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_required, hide_identity, expires_at, status)
  values (buyer, 'civil', 'أسمنت', array['civil'], '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"}]'::jsonb,
          20, 'كيس', 'الرياض', 'الرياض', true, true, now() + interval '2 days', 'open') returning id into v_rfq;
  reset role;
  perform set_config('app.bypass_locks', 'on', true);
  insert into rfq_recipients (rfq_id, supplier_id) values (v_rfq, company) on conflict do nothing;
  perform set_config('app.bypass_locks', 'off', true);
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into offers (rfq_id, supplier_id, total_price, source_type, availability, item_prices)
  values (v_rfq, company, 520, 'own_stock', 'now', '[{"item_index":0,"product_name":"أسمنت","quantity":20,"unit":"كيس","unit_price":26,"total":520}]'::jsonb) returning id into v_o;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  v_c := public.get_or_create_conversation(v_rfq, company);
  v_path := buyer::text || '/chat/' || v_c::text || '/test-drawing.pdf';
  reset role;
  insert into storage.objects (bucket_id, name, owner) values ('licenses', v_path, buyer);

  -- before an offer is chosen: refused
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.send_message_file(v_c, v_path, 'مخطط.pdf'); bad := bad + 1; log := log || ' FAIL sent before award';
  exception when others then if sqlerrm like 'chat_files_after_award%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL pre-award err=' || sqlerrm; end if; end;
  perform public.accept_offer(v_o);
  -- a path outside the sender's chat folder: refused
  begin perform public.send_message_file(v_c, company::text || '/chat/' || v_c::text || '/x.pdf', 'x.pdf'); bad := bad + 1; log := log || ' FAIL foreign path';
  exception when others then ok := ok + 1; end;
  v_id := public.send_message_file(v_c, v_path, 'مخطط.pdf', 'المخطط المعدّل');
  reset role;
  if (select type::text || '|' || body || '|' || content from messages where id = v_id) = 'file|المخطط المعدّل|مخطط.pdf' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL row'; end if;
  if exists (select 1 from notifications where user_id = company and data->>'conversation_id' = v_c::text and body like 'مرفق:%') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL notice'; end if;
  -- the other party can open it; a stranger cannot
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  b := public.can_access_shared_file(v_path);
  if b then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL party cannot open'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  b := public.can_access_shared_file(v_path);
  if not b then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL stranger opens'; end if;
  reset role;
  raise exception 'CHATFILES: % passed, % failed |%', ok, bad, log;
end $$;
