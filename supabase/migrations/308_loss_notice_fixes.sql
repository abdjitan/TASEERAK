-- 308 (full review 2026-11-29, WP-13): loss notices and offer counts.
--
-- #8  An offer the buyer declines while no other offer is chosen yet said «اختار المشتري مورداً آخر».
--     It now gets its own notice, data.kind = 'declined': «لم يقبل المشتري عرضك … ولم يختر عرضاً آخر بعد».
-- #24 An offer declined BEFORE the award never got a rank, a price band or the buyer's reasons, and its
--     seller never heard that another offer was finally chosen. After the award, accept_offer() and
--     finalize_rfq_awards() call notify_prior_declined_losses(): the loss stats are computed for those
--     offers too (offers_loss_stats in "backfill" mode) and they get the usual 'lost' notice.
--     offers.loss_noticed_at marks an offer that already has its loss stats + lost notice (never twice).
-- #50 The new-offer notice counted the priced materials by unit_price (an item priced only with a total
--     counted as unpriced); now total > 0 (else unit_price > 0), like finalize_rfq_awards.
-- #51 submit_price_reduction wrote offers.unit_price = (new total − extras) / qty, which includes
--     installation; now the material unit price is scaled like item_prices (null when unknown).
--
-- Function bodies are the live definitions (pg_get_functiondef, 2026-11-29), only extended.

-- ── marker: the loss stats and the lost notice were done for this offer ─────────────────────────────
alter table public.offers add column if not exists loss_noticed_at timestamptz;

-- existing rejected offers of requests that are no longer open: their lost / declined notice is history
update public.offers o set loss_noticed_at = coalesce(o.accepted_at, now())
 where o.status = 'rejected' and o.loss_noticed_at is null
   and exists (select 1 from public.rfqs r where r.id = o.rfq_id and r.status::text <> 'open');

-- ── the lost notice, shared by the status trigger and the backfill (body = 299's) ───────────────────
create or replace function public.notify_offer_lost(o public.offers)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_label text; v_ref bigint; v_item text; v_count int;
  v_head text; v_reason text; v_price text; v_body text; v_reasons text[];
begin
  select public.rfq_label(rfqs), ref_no,
         case when jsonb_typeof(items) = 'array' then items->0->>'product_name' end,
         case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) else 0 end
    into v_label, v_ref, v_item, v_count
    from rfqs where id = o.rfq_id;
  v_reasons := array(select x from unnest(coalesce(o.loss_reasons, '{}'::text[])) x where x <> 'other'
                     order by array_position(array['price','delivery','quality','design','rating','specs'], x));
  v_head := case when o.loss_rank is not null and o.loss_of is not null
    then 'كان ترتيب عرضك ' || public.ar_ordinal(o.loss_rank) || ' من ' || o.loss_of || ' في «' || coalesce(v_label, 'الطلب') || '».'
    else 'اختار المشتري عرضاً آخر في «' || coalesce(v_label, 'الطلب') || '».' end;
  v_price := case
    when o.loss_gap_band = '20+' then 'سعرك أعلى من العرض المختار بأكثر من 20%.'
    when o.loss_gap_band is not null then 'سعرك أعلى من العرض المختار بنسبة ' || replace(o.loss_gap_band, '-', '–') || '%.'
    else null end;
  if cardinality(v_reasons) > 0 then
    v_reason := 'اختار المشتري عرضاً آخر بسبب: ' || array_to_string(array(
        select case x when 'price' then 'السعر الأقل' when 'delivery' then 'سرعة التوصيل'
          when 'quality' then 'الجودة أو الماركة' when 'design' then 'التصميم'
          when 'rating' then 'تقييم المورد' when 'specs' then 'مطابقة المواصفات' end
        from unnest(v_reasons) x), '، ') || '.';
    v_body := v_head || ' ' || v_reason
      || coalesce(' ' || v_price, case when o.loss_cheaper then ' وكان سعرك أقل من العرض المختار.' else '' end);
  elsif v_price is not null then
    v_body := v_head || ' ' || v_price;
  elsif o.loss_cheaper then
    v_body := v_head || ' كان سعرك أقل، واختار المشتري عرضاً آخر لأسباب غير السعر.';
  elsif o.loss_cheaper is not null then
    v_body := v_head || ' اختار المشتري عرضاً آخر لأسباب غير السعر.';
  else
    v_body := v_head;
  end if;
  insert into notifications (user_id, type, title, body, data)
  values (o.supplier_id, 'offer_rejected', 'لم يُختر عرضك هذه المرة', v_body,
    jsonb_build_object('url', '/supplier/dashboard/rfq/' || o.rfq_id::text, 'offer_id', o.id, 'rfq_id', o.rfq_id,
      'kind', 'lost', 'rfq_ref', v_ref, 'item_name', v_item, 'item_count', v_count,
      'rank', o.loss_rank, 'of', o.loss_of, 'gap_band', o.loss_gap_band,
      'reasons', to_jsonb(v_reasons), 'cheaper', o.loss_cheaper));
end $$;
revoke all on function public.notify_offer_lost(public.offers) from public, anon, authenticated;

-- ── loss stats (299) + backfill mode + the marker ───────────────────────────────────────────────────
create or replace function public.offers_loss_stats()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r rfqs; v_mine numeric; v_chosen numeric; v_pct numeric; v_comparable boolean; v_has_awards boolean;
  v_backfill boolean;
begin
  -- nobody writes these columns directly; they are only computed here
  new.loss_rank := old.loss_rank; new.loss_of := old.loss_of; new.loss_gap_band := old.loss_gap_band;
  new.loss_reasons := old.loss_reasons; new.loss_cheaper := old.loss_cheaper;
  new.loss_noticed_at := old.loss_noticed_at;
  -- 308: notify_prior_declined_losses() recomputes an offer declined before the award
  v_backfill := coalesce(current_setting('app.loss_backfill', true), '') = 'on'
                and new.status = 'rejected' and old.status = 'rejected' and old.loss_noticed_at is null;
  if not ((new.status = 'rejected' and old.status is distinct from 'rejected') or v_backfill) then return new; end if;
  begin
    select * into r from rfqs where id = new.rfq_id;
    if r.id is null or coalesce(r.status::text, '') in ('cancelled', 'expired') then return new; end if;
    -- a real loss only: another offer of the request was chosen (else: declined, no stats yet)
    if not exists (select 1 from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted') then
      return new;
    end if;
    new.loss_noticed_at := now();

    new.loss_reasons := case when r.award_reasons is null or cardinality(r.award_reasons) = 0 then null else r.award_reasons end;

    -- rank among the request's live offers that priced every item
    v_comparable := public.offer_prices_all_items(new, r.items);
    if v_comparable then
      select count(*) filter (where public.offer_buyer_total(o) < public.offer_buyer_total(new)) + 1, count(*)
        into new.loss_rank, new.loss_of
        from offers o
       where o.rfq_id = new.rfq_id
         and o.status in ('pending', 'accepted', 'rejected')
         and o.id <> new.id
         and public.offer_prices_all_items(o, r.items);
      new.loss_of := new.loss_of + 1;  -- this offer itself
    else
      new.loss_rank := null; new.loss_of := null;
    end if;

    -- compare with what was chosen
    v_has_awards := exists (select 1 from rfq_item_awards a join offers w on w.id = a.offer_id
                             where a.rfq_id = new.rfq_id and w.status = 'accepted' and w.id <> new.id);
    if v_has_awards then
      select sum(m.mine), sum(m.chosen) into v_mine, v_chosen
        from (
          select public.offer_item_total(new, a.item_index, a.item_key) * public.offer_vat_factor(new.vat_status, new.vat_included) as mine,
                 a.total * public.offer_vat_factor(w.vat_status, w.vat_included) as chosen
            from rfq_item_awards a join offers w on w.id = a.offer_id
           where a.rfq_id = new.rfq_id and w.status = 'accepted' and w.id <> new.id
        ) m
       where m.mine is not null and m.chosen > 0;
    else
      select public.offer_buyer_total(w) into v_chosen
        from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted'
       order by w.accepted_at desc nulls last limit 1;
      v_mine := case when v_comparable or jsonb_typeof(r.items) <> 'array' or jsonb_array_length(r.items) <= 1
                     then public.offer_buyer_total(new) end;
    end if;

    if v_mine is not null and v_mine > 0 and v_chosen is not null and v_chosen > 0 then
      v_pct := (v_mine - v_chosen) / v_chosen * 100;
      new.loss_cheaper := v_pct < -0.0001;
      new.loss_gap_band := case
        when v_pct <= 0.0001 then null
        when v_pct <= 5 then '0-5'
        when v_pct <= 10 then '5-10'
        when v_pct <= 20 then '10-20'
        else '20+' end;
    else
      new.loss_cheaper := null; new.loss_gap_band := null;
    end if;
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('offers_loss_stats', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
  end;
  return new;
end $$;

-- ── the status notice: 'declined' text of its own (#8); the lost notice through notify_offer_lost ──
create or replace function public.notify_supplier_offer_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_rfq_status text; v_label text; v_ref bigint; v_item text; v_count int; v_lost boolean;
begin
  if new.status is distinct from old.status then
    select status::text, public.rfq_label(rfqs), ref_no,
           case when jsonb_typeof(items) = 'array' then items->0->>'product_name' end,
           case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) else 0 end
      into v_rfq_status, v_label, v_ref, v_item, v_count
      from rfqs where id = new.rfq_id;
    if new.status = 'accepted' then
      begin
        insert into notifications (user_id, type, title, body, data)
        values (new.supplier_id, 'offer_accepted', 'اختار المشتري عرضك',
          'اختار المشتري مواد من عرضك على «' || coalesce(v_label, 'الطلب') || '». راجع الصفقة ونسّق التسليم معه.',
          jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.rfq_id::text, 'offer_id', new.id, 'rfq_id', new.rfq_id));
      exception when others then
        begin insert into public.system_errors_log (context, message, user_id) values ('notify_supplier_offer_status.accepted', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
      end;
    elsif new.status = 'rejected' then
      if coalesce(v_rfq_status, '') in ('cancelled', 'expired') then return new; end if;
      begin
        v_lost := exists (select 1 from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted');
        if not v_lost then
          -- the buyer declined this offer and has chosen no other offer yet (#8)
          insert into notifications (user_id, type, title, body, data)
          values (new.supplier_id, 'offer_rejected', 'لم يقبل المشتري عرضك',
            'لم يقبل المشتري عرضك على «' || coalesce(v_label, 'الطلب') || '»، ولم يختر عرضاً آخر بعد.',
            jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.rfq_id::text, 'offer_id', new.id, 'rfq_id', new.rfq_id,
              'kind', 'declined', 'rfq_ref', v_ref, 'item_name', v_item, 'item_count', v_count));
        else
          perform public.notify_offer_lost(new);
        end if;
      exception when others then
        begin insert into public.system_errors_log (context, message, user_id) values ('notify_supplier_offer_status.rejected', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
      end;
    end if;
  end if;
  return new;
end $$;

-- ── #24: after the award, offers declined before it get their loss stats and the lost notice ────────
create or replace function public.notify_prior_declined_losses(p_rfq uuid)
returns int language plpgsql security definer set search_path = public as $$
declare o public.offers; n int := 0;
begin
  if not exists (select 1 from offers where rfq_id = p_rfq and status = 'accepted') then return 0; end if;
  perform set_config('app.loss_backfill', 'on', true);
  perform set_config('app.deal_write', 'on', true);
  for o in
    update offers set loss_noticed_at = now()   -- offers_loss_stats computes the stats and keeps this stamp
     where rfq_id = p_rfq and status = 'rejected' and loss_noticed_at is null
    returning *
  loop
    if o.loss_noticed_at is not null then
      begin
        perform public.notify_offer_lost(o);
        n := n + 1;
      exception when others then
        begin insert into public.system_errors_log (context, message, user_id) values ('notify_prior_declined_losses', left(sqlerrm, 500), o.supplier_id); exception when others then null; end;
      end;
    end if;
  end loop;
  perform set_config('app.loss_backfill', 'off', true);
  return n;
end $$;
revoke all on function public.notify_prior_declined_losses(uuid) from public, anon, authenticated;

-- accept_offer (177 + live): + the prior-declined losses
create or replace function public.accept_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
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
  update public.offers set status='rejected' where rfq_id = v_rfq and id <> p_offer_id and status='pending';
  update public.rfqs set status='closed' where id = v_rfq;
  perform public.notify_prior_declined_losses(v_rfq);
  insert into public.audit_logs(actor_id, action, entity, entity_id, detail) values (v_caller, 'accept_offer', 'offer', p_offer_id, jsonb_build_object('rfq_id', v_rfq));
end; $$;

-- finalize_rfq_awards (191 + live): + the prior-declined losses
create or replace function public.finalize_rfq_awards(p_rfq_id uuid)
returns void language plpgsql security definer set search_path = public as $$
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
  update offers o set status = 'rejected'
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
end $$;

-- ── #50: the new-offer notice counts a material as priced by its total ──────────────────────────────
create or replace function public.notify_contractor_new_offer()
returns trigger language plpgsql security definer set search_path = public as $$
declare r rfqs; v_n int; v_priced int; v_total numeric;
begin
  select * into r from rfqs where id = new.rfq_id;
  if r.contractor_id is null then return new; end if;
  v_n := case when jsonb_typeof(r.items) = 'array' then greatest(jsonb_array_length(r.items), 1) else 1 end;
  v_priced := case
    when jsonb_typeof(new.item_prices) <> 'array' or jsonb_array_length(new.item_prices) = 0 then v_n
    else (select count(*) from jsonb_array_elements(new.item_prices) it
           where case when jsonb_typeof(it->'total') = 'number' then (it->>'total')::numeric > 0
                      else jsonb_typeof(it->'unit_price') = 'number' and (it->>'unit_price')::numeric > 0 end) end;
  v_total := public.offer_buyer_total(new);
  begin
    insert into notifications (user_id, type, title, body, data)
    values (r.contractor_id, 'rfq_offer', 'عرض سعر جديد',
      'وصلك عرض جديد على «' || public.rfq_label(r) || '»'
        || case when v_n > 1 and v_priced < v_n then ' يسعّر ' || v_priced || ' من ' || v_n || ' مواد' else '' end
        || coalesce(' بإجمالي ' || public.fmt_sar(v_total), '') || '.',
      jsonb_build_object('url', '/contractor/rfq/' || new.rfq_id::text, 'rfq_id', new.rfq_id, 'offer_id', new.id,
                         'rfq_ref', r.ref_no, 'amount', round(v_total), 'item_count', v_n, 'priced_count', v_priced));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('notify_contractor_new_offer', left(sqlerrm, 500), r.contractor_id); exception when others then null; end;
  end;
  return new;
end $$;

-- ── #51: a reduction scales the material unit price, it never folds installation into it ────────────
create or replace function public.submit_price_reduction(p_offer_id uuid, p_new_total numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_rfq uuid; v_supplier uuid; v_contractor uuid; v_qty numeric; v_product text;
        v_old numeric; v_deadline timestamptz; v_ratio numeric; v_extras numeric; v_items int;
        v_vat_status text; v_vat_included boolean;
begin
  select o.rfq_id, o.supplier_id, r.contractor_id, r.quantity, public.rfq_label(r), o.total_price, o.reduction_deadline,
         coalesce((select sum(coalesce(nullif(e->>'amount','')::numeric, 0))
                   from jsonb_array_elements(case when jsonb_typeof(o.extra_charges) = 'array' then o.extra_charges else '[]'::jsonb end) e), 0),
         case when jsonb_typeof(r.items) = 'array' then jsonb_array_length(r.items) else 1 end,
         o.vat_status, o.vat_included
    into v_rfq, v_supplier, v_contractor, v_qty, v_product, v_old, v_deadline, v_extras, v_items, v_vat_status, v_vat_included
  from public.offers o join public.rfqs r on r.id = o.rfq_id where o.id = p_offer_id;
  if v_rfq is null then raise exception 'offer_not_found'; end if;
  if v_supplier is distinct from public.acting_uid() and not is_admin() then raise exception 'forbidden'; end if;
  if v_deadline is null or v_deadline < now() then
    raise exception 'لا يوجد طلب تخفيض مفتوح على هذا العرض.';
  end if;
  if p_new_total is null or p_new_total <= 0 or v_old is null or p_new_total >= v_old then
    raise exception 'السعر الجديد يجب أن يكون أقل من السعر الحالي.';
  end if;
  if p_new_total <= v_extras or v_old <= v_extras then
    raise exception 'السعر الجديد يجب أن يكون أكبر من الرسوم الإضافية.';
  end if;
  v_ratio := (p_new_total - v_extras) / (v_old - v_extras);
  perform set_config('app.deal_write', 'on', true);
  update public.offers
    set total_price = p_new_total,
        -- one material: its unit price scaled like item_prices (installation stays out of it); several: null
        unit_price = case when v_items > 1 then null
                          when unit_price is not null then round(unit_price * v_ratio, 2)
                          when jsonb_typeof(item_prices) = 'array' and jsonb_typeof(item_prices->0->'unit_price') = 'number'
                            then round((item_prices->0->>'unit_price')::numeric * v_ratio, 2)
                          else null end,
        item_prices = case when jsonb_typeof(item_prices) = 'array' then (
          select coalesce(jsonb_agg(
            case when jsonb_typeof(e) <> 'object' then e else e
              || case when jsonb_typeof(e->'unit_price') = 'number'
                      then jsonb_build_object('unit_price', round((e->>'unit_price')::numeric * v_ratio, 2)) else '{}'::jsonb end
              || case when jsonb_typeof(e->'total') = 'number'
                      then jsonb_build_object('total', round((e->>'total')::numeric * v_ratio, 2)) else '{}'::jsonb end
              || case when jsonb_typeof(e->'install_total') = 'number' and jsonb_typeof(e->'total') = 'number'
                      then jsonb_build_object(
                        'install_total', round((e->>'install_total')::numeric * v_ratio, 2),
                        'material_total', round((e->>'total')::numeric * v_ratio, 2) - round((e->>'install_total')::numeric * v_ratio, 2))
                      else '{}'::jsonb end
            end order by i), '[]'::jsonb)
          from jsonb_array_elements(item_prices) with ordinality t(e, i)
        ) else item_prices end,
        reduction_deadline = null
  where id = p_offer_id and status = 'pending';
  if not found then raise exception 'offer_not_pending'; end if;
  update public.rfq_item_awards
    set unit_price = case when unit_price is null then null else round(unit_price * v_ratio, 2) end,
        total = round(coalesce(total, 0) * v_ratio, 2)
  where offer_id = p_offer_id;
  perform set_config('app.deal_write', 'off', true);
  begin
    insert into public.notifications (user_id, type, title, body, data)
    values (v_contractor, 'rfq_offer', 'تم تخفيض السعر',
      'خفّض المورد سعر عرضه على «' || coalesce(v_product, 'طلبك') || '» إلى '
        || public.fmt_sar(p_new_total * public.offer_vat_factor(v_vat_status, v_vat_included)) || '.',
      jsonb_build_object('offer_id', p_offer_id, 'rfq_id', v_rfq, 'kind', 'reduction_response',
                         'url', '/contractor/rfq/' || v_rfq::text || '/offer/' || p_offer_id::text));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('submit_price_reduction.notify', left(sqlerrm, 500), v_contractor); exception when others then null; end;
  end;
end $$;
