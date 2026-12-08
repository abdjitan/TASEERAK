-- 322 (owner 2026-12-07 review, week 2 item 5, approved «كمل المرحلة التانية»): a chosen deal had no way
-- back except a dispute. Now, before the seller confirms delivery and while nothing is paid:
--   * the buyer may cancel the deal (cancel_deal, side 'buyer'), with a reason;
--   * the seller (account owner) may say «لا أستطيع التوريد» (side 'supplier'), with a reason.
-- The deal is closed the same way the admin closes one (deal_closed_at/_reason, + deal_closed_by), the other
-- party is told, and when the request has no live deal left it REOPENS: the offers that were rejected only
-- because another one was chosen (auto_rejected) come back as pending if their price is still valid, the
-- awards are cleared, and the pricing deadline is at least 48 hours away. The buyer picks the next offer.

alter table public.offers add column if not exists deal_closed_by text;
alter table public.offers drop constraint if exists offers_deal_closed_by_check;
alter table public.offers add constraint offers_deal_closed_by_check check (deal_closed_by is null or deal_closed_by in ('admin', 'buyer', 'supplier'));
alter table public.offers add column if not exists auto_rejected boolean not null default false;
update public.offers set deal_closed_by = 'admin' where deal_closed_at is not null and deal_closed_by is null;

CREATE OR REPLACE FUNCTION public.accept_offer(p_offer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rfq uuid; v_caller uuid := auth.uid(); v_status text; v_items int;
begin
  perform set_config('app.deal_write', 'on', true);
  select rfq_id into v_rfq from public.offers where id = p_offer_id for update;
  if v_rfq is null then raise exception 'offer_not_found'; end if;
  select status::text, case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) else 0 end
    into v_status, v_items from public.rfqs where id = v_rfq;
  if not is_admin() and not exists (select 1 from public.rfqs where id = v_rfq and contractor_id = v_caller) then
    raise exception 'forbidden';
  end if;
  if v_status <> 'open' then raise exception 'لا يمكن قبول عرض على طلب مغلق.'; end if;
  if v_items > 1 or exists (select 1 from public.rfq_item_awards where rfq_id = v_rfq) then
    raise exception 'هذا الطلب متعدد المواد: اعتمد الترسية لكل مادة من صفحة الطلب.';
  end if;
  perform public.require_verified_phone();
  perform public.broker_guard(p_offer_id, (select total_price from public.offers where id = p_offer_id));
  update public.offers set status='accepted', accepted_at=now() where id = p_offer_id and status='pending';
  if not found then raise exception 'offer_not_pending'; end if;
  update public.offers
    set invoice_number = 'INV-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.invoice_seq')::text, 6, '0')
    where id = p_offer_id and invoice_number is null;
  update public.offers set status='rejected', auto_rejected = true where rfq_id = v_rfq and id <> p_offer_id and status='pending';
  update public.rfqs set status='closed' where id = v_rfq;
  perform public.notify_prior_declined_losses(v_rfq);
  insert into public.audit_logs(actor_id, action, entity, entity_id, detail) values (v_caller, 'accept_offer', 'offer', p_offer_id, jsonb_build_object('rfq_id', v_rfq));
end; $function$
;
CREATE OR REPLACE FUNCTION public.finalize_rfq_awards(p_rfq_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_contractor uuid; v_status text; px record; v_label text;
begin
  perform set_config('app.deal_write', 'on', true);
  select contractor_id, status::text into v_contractor, v_status from rfqs where id = p_rfq_id for update;
  if v_contractor is null then raise exception 'RFQ not found'; end if;
  if v_contractor is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  perform public.require_verified_phone();
  if v_status <> 'open' then raise exception 'الطلب غير مفتوح، فلا يمكن تأكيد الاختيار'; end if;
  if not exists (select 1 from rfq_item_awards a join offers o on o.id = a.offer_id
                 where a.rfq_id = p_rfq_id and o.status in ('pending', 'accepted')) then
    raise exception 'No awards to finalize';
  end if;
  perform public.broker_guard(g.offer_id, g.total)
     from (select a.offer_id, sum(a.total) as total from rfq_item_awards a where a.rfq_id = p_rfq_id group by a.offer_id) g;
  update offers o set status = 'accepted', accepted_at = coalesce(o.accepted_at, now())
  where o.rfq_id = p_rfq_id and o.status = 'pending'
    and exists (select 1 from rfq_item_awards a where a.offer_id = o.id);
  update offers set invoice_number = 'INV-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.invoice_seq')::text, 6, '0')
  where rfq_id = p_rfq_id and status = 'accepted' and invoice_number is null;
  update offers o set status = 'rejected', auto_rejected = true
  where o.rfq_id = p_rfq_id and o.status = 'pending'
    and not exists (select 1 from rfq_item_awards a where a.offer_id = o.id);

  -- partial award + extra charges → the supplier confirms the charges for what they won
  select public.rfq_label(r) into v_label from rfqs r where r.id = p_rfq_id;
  for px in
    select x.id, x.supplier_id, x.extra_charges,
           (select count(*) from rfq_item_awards a where a.offer_id = x.id) as won,
           (select count(*) from jsonb_array_elements(case when jsonb_typeof(x.item_prices) = 'array' then x.item_prices else '[]'::jsonb end) it
             where coalesce((it->>'total')::numeric, 0) > 0) as priced
      from offers x
     where x.rfq_id = p_rfq_id and x.status = 'accepted' and not x.extras_pending and x.extras_confirmed_at is null
       and jsonb_typeof(x.extra_charges) = 'array'
       and (select coalesce(sum((e->>'amount')::numeric), 0) from jsonb_array_elements(x.extra_charges) e
             where jsonb_typeof(e->'amount') in ('number', 'string') and (e->>'amount') ~ '^[0-9.]+$') > 0
  loop
    if px.won < px.priced then
      update offers set extras_pending = true, extras_original = px.extra_charges where id = px.id;
      insert into notifications (user_id, type, title, body, data)
      values (px.supplier_id, 'offer_accepted', 'أكّد رسوم التوصيل للمواد التي فزت بها',
              'اختارك المشتري لـ' || px.won || ' من ' || px.priced || ' مواد سعّرتها في «' || coalesce(v_label, 'الطلب') || '». أكّد رسوم التوصيل والرسوم الإضافية لهذه المواد أو خفّضها.',
              jsonb_build_object('url', '/supplier/dashboard/rfq/' || p_rfq_id::text, 'rfq_id', p_rfq_id, 'offer_id', px.id, 'kind', 'extras_confirm'));
    end if;
  end loop;

  update rfqs set status = 'closed' where id = p_rfq_id and status = 'open';
  perform public.notify_prior_declined_losses(p_rfq_id);
end $function$
;
CREATE OR REPLACE FUNCTION public.admin_close_deal(p_offer_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers; r rfqs; v_label text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'سبب الإلغاء مطلوب'; end if;
  select * into v from offers where id = p_offer_id for update;
  if not found then raise exception 'العرض غير موجود'; end if;
  if v.status <> 'accepted' then raise exception 'الصفقة غير نشطة'; end if;
  if v.deal_closed_at is not null then raise exception 'أُلغيت هذه الصفقة مسبقاً'; end if;
  perform set_config('app.deal_write', 'on', true);
  update offers set deal_closed_by = 'admin', deal_closed_at = now(), deal_closed_reason = left(rtrim(btrim(p_reason), '.،;:!؟ '), 500),
                    dispute_status = case when dispute_status = 'open' then 'resolved' else dispute_status end
   where id = p_offer_id returning * into v;
  select * into r from rfqs where id = v.rfq_id;
  v_label := public.rfq_label(r);
  begin
    insert into notifications (user_id, type, title, body, data) values
      (v.supplier_id, 'offer_accepted', 'أُلغيت الصفقة بقرار فريق تسعيرك',
       'أُلغيت صفقة «' || v_label || '» بقرار فريق تسعيرك: ' || left(rtrim(btrim(p_reason), '.،;:!؟ '), 300) || '. لا تسلّم بضاعة هذه الصفقة.',
       jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'offer_id', v.id, 'kind', 'deal_closed', 'reason', left(rtrim(btrim(p_reason), '.،;:!؟ '), 300), 'rfq_ref', r.ref_no)),
      (r.contractor_id, 'offer_accepted', 'أُلغيت الصفقة بقرار فريق تسعيرك',
       'أُلغيت صفقة «' || v_label || '» بقرار فريق تسعيرك: ' || left(rtrim(btrim(p_reason), '.،;:!؟ '), 300) || '.',
       jsonb_build_object('url', '/contractor/orders/' || v.id::text, 'rfq_id', r.id, 'offer_id', v.id, 'kind', 'deal_closed', 'reason', left(rtrim(btrim(p_reason), '.،;:!؟ '), 300), 'rfq_ref', r.ref_no));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('admin_close_deal.notify', left(sqlerrm, 500), auth.uid()); exception when others then null; end;
  end;
  return to_jsonb(v);
end $function$
;
CREATE OR REPLACE FUNCTION public.award_rfq_item(p_rfq_id uuid, p_item_index integer, p_offer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_contractor uuid;
  v_status text;
  v_pname text;
  v_entry jsonb;
  v_supplier uuid;
begin
  select contractor_id, status::text, (items -> p_item_index ->> 'product_name')
    into v_contractor, v_status, v_pname
  from rfqs where id = p_rfq_id;
  if v_contractor is null then raise exception 'RFQ not found'; end if;
  if v_contractor is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  perform public.require_verified_phone();
  if v_status <> 'open' or exists (select 1 from offers where rfq_id = p_rfq_id and status = 'accepted' and deal_closed_at is null) then
    raise exception 'لا يمكن تعديل الترسية بعد اعتماد الصفقة أو إغلاق الطلب.';
  end if;
  if v_pname is null then raise exception 'Item not found'; end if;

  select o.supplier_id, ip into v_supplier, v_entry
  from offers o
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(o.item_prices) = 'array' then o.item_prices else '[]'::jsonb end
  ) ip
  where o.id = p_offer_id and o.rfq_id = p_rfq_id and o.status = 'pending'
    and (ip->>'item_index')::int = p_item_index
  limit 1;

  if v_entry is null then
    select o.supplier_id, ip into v_supplier, v_entry
    from offers o
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(o.item_prices) = 'array' then o.item_prices else '[]'::jsonb end
    ) ip
    where o.id = p_offer_id and o.rfq_id = p_rfq_id and o.status = 'pending'
      and ip->>'item_index' is null and ip->>'product_name' = v_pname
    limit 1;
  end if;

  if v_entry is null then raise exception 'Offer does not price this item'; end if;
  perform public.broker_guard(p_offer_id,
    coalesce((select sum(a.total) from rfq_item_awards a where a.rfq_id = p_rfq_id and a.offer_id = p_offer_id and a.item_index <> p_item_index), 0)
    + coalesce(nullif(v_entry->>'total','')::numeric, 0));

  insert into rfq_item_awards (rfq_id, item_index, item_key, offer_id, supplier_id, unit_price, total, quantity, unit)
  values (p_rfq_id, p_item_index, v_pname, p_offer_id, v_supplier,
          nullif(v_entry->>'unit_price','')::numeric,
          coalesce(nullif(v_entry->>'total','')::numeric, 0),
          nullif(v_entry->>'quantity','')::numeric,
          v_entry->>'unit')
  on conflict (rfq_id, item_index)
  do update set offer_id = excluded.offer_id, supplier_id = excluded.supplier_id,
                unit_price = excluded.unit_price, total = excluded.total,
                quantity = excluded.quantity, unit = excluded.unit, awarded_at = now();
end $function$
;

create or replace function public.cancel_deal(p_offer_id uuid, p_side text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v offers; r rfqs; v_uid uuid := auth.uid(); v_reason text; v_label text; v_revived int := 0; v_reopen boolean := false; x record;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_side not in ('buyer', 'supplier') then raise exception 'bad_side'; end if;
  v_reason := left(rtrim(btrim(coalesce(p_reason, '')), '.،;:!؟ '), 300);
  if v_reason = '' then raise exception 'اختر سبب الإلغاء.'; end if;
  select * into v from offers where id = p_offer_id for update;
  if not found then raise exception 'العرض غير موجود'; end if;
  select * into r from rfqs where id = v.rfq_id for update;
  if p_side = 'buyer' and r.contractor_id is distinct from v_uid then raise exception 'غير مصرّح'; end if;
  -- the seller's own account (deals stay with the company owner, not team members)
  if p_side = 'supplier' and v.supplier_id is distinct from v_uid then raise exception 'غير مصرّح'; end if;
  if v.status <> 'accepted' then raise exception 'الصفقة غير نشطة'; end if;
  if v.deal_closed_at is not null then raise exception 'أُلغيت هذه الصفقة مسبقاً'; end if;
  if v.supplier_delivered_at is not null or v.received_at is not null then
    raise exception 'لا يمكن الإلغاء بعد تأكيد التسليم أو الاستلام. أبلغ عن مشكلة بدلاً من ذلك.';
  end if;
  if v.payment_status <> 'unpaid' then
    raise exception 'لا يمكن الإلغاء بعد تسجيل دفعة. أبلغ عن مشكلة ليتابعها فريق تسعيرك.';
  end if;
  if v.dispute_status = 'open' then raise exception 'يوجد بلاغ مفتوح على هذه الصفقة، ويتابعه فريق تسعيرك.'; end if;

  perform set_config('app.deal_write', 'on', true);
  update offers set deal_closed_at = now(), deal_closed_reason = v_reason, deal_closed_by = p_side
   where id = p_offer_id returning * into v;
  v_label := public.rfq_label(r);

  -- reopen when no live deal is left on the request
  if not exists (select 1 from offers o where o.rfq_id = r.id and o.status = 'accepted' and o.deal_closed_at is null) then
    v_reopen := true;
    delete from rfq_item_awards where rfq_id = r.id;
    for x in
      update offers o set status = 'pending', auto_rejected = false
       where o.rfq_id = r.id and o.status = 'rejected' and o.auto_rejected
         and (o.price_valid_until is null or o.price_valid_until > now())
         and not public.is_blocked_between(r.contractor_id, o.supplier_id)
      returning o.id, o.supplier_id
    loop
      v_revived := v_revived + 1;
      begin
        insert into notifications (user_id, type, title, body, data)
        values (x.supplier_id, 'offer_accepted', 'عاد عرضك قابلاً للاختيار',
          'أُلغيت الصفقة التي اختارها المشتري في «' || v_label || '»، فعاد عرضك ضمن العروض التي يختار منها.',
          jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'offer_id', x.id, 'kind', 'offer_revived', 'rfq_ref', r.ref_no));
      exception when others then null;
      end;
    end loop;
    update rfqs set status = 'open',
                    expires_at = greatest(coalesce(expires_at, now()), now() + interval '48 hours')
     where id = r.id;
  end if;

  begin
    if p_side = 'buyer' then
      insert into notifications (user_id, type, title, body, data)
      values (v.supplier_id, 'offer_accepted', 'ألغى المشتري الصفقة',
        'ألغى المشتري صفقة «' || v_label || '»: ' || v_reason || '. لا تسلّم بضاعة هذه الصفقة.',
        jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'offer_id', v.id,
                           'kind', 'deal_cancelled_by_buyer', 'reason', v_reason, 'rfq_ref', r.ref_no));
    else
      insert into notifications (user_id, type, title, body, data)
      values (r.contractor_id, 'offer_accepted', 'اعتذر المورد عن التوريد',
        'اعتذر المورد عن توريد «' || v_label || '»: ' || v_reason || '.'
          || case when v_reopen and v_revived > 0 then ' أعدنا فتح طلبك، فاختر عرضاً آخر.'
                  when v_reopen then ' أعدنا فتح طلبك ليصلك عروض جديدة.' else '' end,
        jsonb_build_object('url', case when v_reopen then '/contractor/rfq/' || r.id::text else '/contractor/orders/' || v.id::text end,
                           'rfq_id', r.id, 'offer_id', v.id, 'kind', 'deal_declined_by_supplier', 'reason', v_reason,
                           'reopened', v_reopen, 'revived', v_revived, 'rfq_ref', r.ref_no));
    end if;
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('cancel_deal.notify', left(sqlerrm, 500), v_uid); exception when others then null; end;
  end;
  insert into audit_logs(actor_id, action, entity, entity_id, detail)
  values (v_uid, 'cancel_deal', 'offer', p_offer_id, jsonb_build_object('side', p_side, 'reason', v_reason, 'reopened', v_reopen, 'revived', v_revived));
  return jsonb_build_object('ok', true, 'reopened', v_reopen, 'revived', v_revived, 'rfq_id', r.id);
end $$;
revoke all on function public.cancel_deal(uuid, text, text) from public, anon;
grant execute on function public.cancel_deal(uuid, text, text) to authenticated;

-- the closed-deal guard no longer says «بقرار الإدارة»: a buyer or a seller may have cancelled it
create or replace function public.offers_block_closed_deal()
returns trigger language plpgsql as $$
begin
  if old.deal_closed_at is not null and (
       new.supplier_invoice_url is distinct from old.supplier_invoice_url
    or new.supplier_delivered_at is distinct from old.supplier_delivered_at
    or new.received_at is distinct from old.received_at
    or new.payment_status is distinct from old.payment_status
    or new.payment_confirmed_at is distinct from old.payment_confirmed_at) then
    raise exception 'أُلغيت هذه الصفقة، فلا يمكن متابعة خطواتها.';
  end if;
  return new;
end $$;
