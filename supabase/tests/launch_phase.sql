-- Launch phase switch + buyer invites + waitlist (migration 325), rolled back. Report: "LAUNCH: n passed, m failed".
do $$
declare
  buyer uuid := 'edc9cbfe-05b0-4805-9c42-037bfc6b7e79';
  company uuid := '58a5ac07-ec0d-4da8-a932-0379ff679416';
  v_tok text; v_tok1 text; b boolean; n int; ok int := 0; bad int := 0; log text := '';
  ins text := $q$insert into rfqs (contractor_id, sector, product_name, sectors, items, quantity, unit, region, city, delivery_required, hide_identity, expires_at, status)
    values ('edc9cbfe-05b0-4805-9c42-037bfc6b7e79', 'civil', 'أسمنت', array['civil'], '[{"sector":"civil","product_name":"أسمنت","sub_category":"cement","quantity":20,"unit":"كيس"}]'::jsonb,
            20, 'كيس', 'الرياض', 'الرياض', true, true, now() + interval '2 days', 'open')$q$;
begin
  update notify_config set phone_verify_required = false where id = true;
  delete from buyer_access where buyer_id = buyer;

  -- 1) full phase: no limit
  update notify_config set launch_phase = 'full' where id = true;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute ins; ok := ok + 1; exception when others then bad := bad + 1; log := log || ' FAIL full insert: ' || sqlerrm; end;
  if public.buyer_can_send() then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL can_send full'; end if;
  reset role;

  -- 2) supplier phase, no access → refused
  update notify_config set launch_phase = 'suppliers' where id = true;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute ins; bad := bad + 1; log := log || ' FAIL insert without access';
  exception when others then if sqlerrm like 'buyer_waitlist:%' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL wrong error: ' || sqlerrm; end if; end;
  if not public.buyer_can_send() then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL can_send without access'; end if;
  -- cannot grant himself
  begin insert into buyer_access (buyer_id, via) values (buyer, 'admin'); bad := bad + 1; log := log || ' FAIL self grant';
  exception when others then ok := ok + 1; end;
  begin perform public.admin_set_launch_phase('full'); bad := bad + 1; log := log || ' FAIL non-admin switch';
  exception when others then ok := ok + 1; end;
  begin perform public.admin_create_buyer_invite('x', 5); bad := bad + 1; log := log || ' FAIL non-admin invite';
  exception when others then ok := ok + 1; end;
  reset role;

  -- 3) invite link
  insert into buyer_invites (note, max_uses) values ('test', 1) returning token into v_tok1;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.check_buyer_invite(v_tok1) then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL check invite'; end if;
  if not public.redeem_buyer_invite('nope') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL bad token redeemed'; end if;
  if public.redeem_buyer_invite(v_tok1) then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL redeem'; end if;
  if public.buyer_can_send() then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL can_send after invite'; end if;
  begin execute ins; ok := ok + 1; exception when others then bad := bad + 1; log := log || ' FAIL insert after invite: ' || sqlerrm; end;
  reset role;
  -- used up (max 1)
  perform set_config('request.jwt.claims', json_build_object('sub', company, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if not public.redeem_buyer_invite(v_tok1) then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL used-up invite redeemed'; end if;
  if not public.check_buyer_invite(v_tok1) then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL used-up invite valid'; end if;
  select count(*) into n from buyer_invites;
  if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL non-admin sees invites'; end if;
  reset role;

  -- 4) waitlist (visitor)
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  begin perform public.join_buyer_waitlist('أحمد', '+966 55 123 4567', 'الرياض', 'بلاط'); ok := ok + 1;
  exception when others then bad := bad + 1; log := log || ' FAIL waitlist join: ' || sqlerrm; end;
  begin perform public.join_buyer_waitlist('أحمد', '12345', null, null); bad := bad + 1; log := log || ' FAIL bad phone accepted';
  exception when others then ok := ok + 1; end;
  if public.get_launch_phase() = 'suppliers' then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL anon phase read'; end if;
  begin select count(*) into n from buyer_waitlist;
    if n = 0 then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL anon reads waitlist'; end if;
  exception when others then ok := ok + 1; end;
  reset role;
  if exists (select 1 from buyer_waitlist where phone = '0551234567') then ok := ok + 1; else bad := bad + 1; log := log || ' FAIL phone not normalized'; end if;

  -- 5) back to full: limit lifted for a buyer without access
  delete from buyer_access where buyer_id = buyer;
  update notify_config set launch_phase = 'full' where id = true;
  perform set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute ins; ok := ok + 1; exception when others then bad := bad + 1; log := log || ' FAIL revert insert: ' || sqlerrm; end;
  reset role;

  raise exception 'LAUNCH: % passed, % failed |%', ok, bad, log;
end $$;
