-- 318 (owner 2026-12-07 review, approved «طبّق»): security fixes from docs/REVIEW_2026-12-07.md.
-- 1) Location oracle: supplier_buyer_reach_ok / supplier_in_city were callable by anon and
--    authenticated (security definer). Called repeatedly with crafted points they revealed where any
--    seller is, pricing agents (individuals) included. Only definer code calls them
--    (supplier_matches_rfq_item, check_offer_region_eligibility), so nobody outside needs EXECUTE.
revoke all on function public.supplier_buyer_reach_ok(profiles, rfqs, double precision, double precision) from public, anon, authenticated;
revoke all on function public.supplier_in_city(profiles, text) from public, anon, authenticated;

-- 3) Daily request cap: a project (BOQ) is now ONE request (project/new), so the old 525 bonus for
--    "a project created in the last 30 minutes" only let anyone lift the cap with an empty project row.
--    Flat 25 a day, plus 10 an hour, for unverified buyers (verified and admins: no cap, as before).
create or replace function public.enforce_rfq_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_verified boolean; v_day int; v_hour int;
begin
  select (verification_status = 'verified') into v_verified from public.profiles where id = new.contractor_id;
  if coalesce(v_verified, false) or is_admin() then return new; end if;
  select count(*), count(*) filter (where created_at > now() - interval '1 hour')
    into v_day, v_hour
    from public.rfqs where contractor_id = new.contractor_id and created_at > now() - interval '24 hours';
  if v_day >= 25 or v_hour >= 10 then
    raise exception 'rfq_daily_limit' using errcode = 'P0001';
  end if;
  return new;
end; $$;

-- 7) Account deletion (PDPL): also remove the exact delivery address of the user's requests that have
--    no live deal, e-mail codes, phone hand-off tokens, the OTP language row of the phone, and the
--    source-shop phone numbers on the user's own offers (the shop name stays: it is on invoices).
create or replace function public.delete_my_account()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_phone text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select role::text, nullif(phone, '') into v_role, v_phone from profiles where id = v_uid;
  if v_role = 'admin' then raise exception 'admin_cannot_self_delete'; end if;

  perform set_config('app.bypass_locks', 'on', true);
  delete from user_locations where user_id = v_uid;
  update profiles set signup_country = null, signup_city = null, last_country = null, last_city = null, last_location_at = null where id = v_uid;

  update rfqs set status = 'cancelled' where contractor_id = v_uid and status in ('open', 'draft');
  update offers set status = 'expired' where supplier_id = v_uid and status = 'pending';

  -- 318: exact delivery address, unless a seller still has to deliver
  delete from rfq_private rp using rfqs r
   where rp.rfq_id = r.id and r.contractor_id = v_uid
     and not exists (select 1 from offers o where o.rfq_id = r.id and o.status = 'accepted' and o.supplier_delivered_at is null);
  update offer_sources s set shop_phone = null from offers o where s.offer_id = o.id and o.supplier_id = v_uid;
  delete from email_codes    where user_id = v_uid;
  delete from phone_handoffs where user_id = v_uid;
  delete from otp_language where phone in (v_phone, (select u.phone from auth.users u where u.id = v_uid));

  delete from rfq_drafts            where contractor_id = v_uid;
  delete from notifications         where user_id = v_uid;
  delete from device_tokens         where user_id = v_uid;
  delete from push_subscriptions    where user_id = v_uid;
  delete from profile_sectors       where profile_id = v_uid;
  delete from profile_specialties   where profile_id = v_uid;
  delete from branches              where supplier_id = v_uid;
  delete from live_prices           where supplier_id = v_uid;
  delete from products              where supplier_id = v_uid;
  delete from rfq_dismissals        where supplier_id = v_uid;
  delete from profile_change_requests where user_id = v_uid;
  delete from company_members       where user_id = v_uid or company_id = v_uid;
  delete from company_invites       where company_id = v_uid;
  update profiles set employer_id = null where employer_id = v_uid;

  update profiles set
    company_name_ar = 'حساب محذوف', company_name_en = 'Deleted account', full_name = null,
    phone = '', contact_phone = null,
    national_short_address = null, building_number = null, street_name = null, district = null,
    postal_code = null, additional_number = null, latitude = null, longitude = null,
    license_url = null, cr_url = null, cr_data = null,
    commercial_registration = null,
    approvals = '{}', is_active = false, employer_id = null, updated_at = now(),
    closed_at = now()
  where id = v_uid;

  delete from auth.sessions        where user_id = v_uid;
  delete from auth.identities      where user_id = v_uid;
  delete from auth.mfa_factors     where user_id = v_uid;
  delete from auth.one_time_tokens where user_id = v_uid;
  update auth.users set
    email = 'deleted-' || v_uid || '@deleted.invalid', phone = null,
    encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
    email_change = '', phone_change = '', banned_until = 'infinity', updated_at = now()
  where id = v_uid;

  return jsonb_build_object('ok', true, 'deleted_at', now());
end $$;

-- 9c) Owner checks written as «x <> acting_uid()» pass when acting_uid() is NULL (NULL is not true).
--     Not reachable today (EXECUTE is authenticated-only, and a signed-in user always has a uid), but
--     the guards now use IS DISTINCT FROM so they fail closed. Bodies otherwise unchanged.
CREATE OR REPLACE FUNCTION public.attach_supplier_invoice(p_offer_id uuid, p_url text, p_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers; v_contractor uuid; v_label text; v_ptype text; v_body text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from offers where id = p_offer_id;
  if not found then raise exception 'العرض غير موجود'; end if;
  if v.supplier_id is distinct from public.acting_uid() then raise exception 'فقط المورد يمكنه إرفاق فاتورته'; end if;
  if v.status <> 'accepted' then raise exception 'الصفقة غير نشطة'; end if;
  if coalesce(p_url, '') !~ ('/licenses/' || auth.uid()::text || '/[^/]+$') then raise exception 'رابط الملف غير صالح'; end if;
  perform set_config('app.deal_write', 'on', true);
  update offers set supplier_invoice_url = p_url, supplier_invoice_name = left(coalesce(p_name, 'فاتورة'), 120),
                    supplier_invoice_at = now()
   where id = p_offer_id returning * into v;
  select contractor_id, public.rfq_label(rfqs) into v_contractor, v_label from rfqs where id = v.rfq_id;
  select provider_type into v_ptype from profiles where id = v.supplier_id;
  v_body := case
    when v_ptype in ('individual', 'broker', 'price_agent') then 'أرفق المورد فاتورة المحل المصدر باسمك لصفقة «'
    when coalesce(v.vat_status, 'registered') = 'registered' then 'أرفق المورد فاتورته الضريبية لصفقة «'
    else 'أرفق البائع فاتورته لصفقة «' end
    || coalesce(v_label, 'طلبك') || '». يمكنك تنزيلها من صفحة الصفقة.';
  begin
    insert into notifications (user_id, type, title, body, data)
    values (v_contractor, 'offer_accepted', 'أرفق المورد فاتورته', v_body,
      jsonb_build_object('url', '/contractor/orders/' || p_offer_id::text, 'rfq_id', v.rfq_id, 'offer_id', p_offer_id, 'kind', 'invoice_attached'));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('attach_supplier_invoice.notify', left(sqlerrm, 500), v_contractor); exception when others then null; end;
  end;
  return to_jsonb(v);
end $function$
;
CREATE OR REPLACE FUNCTION public.confirm_delivery(p_offer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers; v_contractor uuid; v_product text; v_ptype text;
begin
  select * into v from offers where id = p_offer_id;
  if not found then raise exception 'العرض غير موجود'; end if;
  if v.supplier_id is distinct from public.acting_uid() then raise exception 'فقط المورّد يمكنه تأكيد التسليم'; end if;
  if v.status <> 'accepted' then raise exception 'الصفقة غير نشطة'; end if;
  if v.supplier_delivered_at is not null then raise exception 'تم تأكيد التسليم مسبقاً'; end if;
  if v.supplier_invoice_url is null then
    select provider_type into v_ptype from profiles where id = v.supplier_id;
    raise exception '%', case
      when v_ptype in ('individual', 'broker', 'price_agent') then 'أرفق فاتورة المحل المصدر باسم المشتري أولاً، ثم أكّد التسليم.'
      when coalesce(v.vat_status, 'registered') = 'registered' then 'أرفق فاتورتك الضريبية أولاً، ثم أكّد التسليم.'
      else 'أرفق فاتورتك أولاً، ثم أكّد التسليم.' end;
  end if;
  perform set_config('app.deal_write', 'on', true);
  update offers set supplier_delivered_at = now() where id = p_offer_id returning * into v;
  select contractor_id, public.rfq_label(rfqs) into v_contractor, v_product from rfqs where id = v.rfq_id;
  begin
    insert into notifications (user_id, type, title, body, data)
    values (v_contractor, 'offer_accepted', 'أكّد المورد التوصيل',
      'أكّد المورد توصيل «' || coalesce(v_product, 'طلبك') || '». يرجى تأكيد الاستلام أو الإبلاغ عن مشكلة.',
      jsonb_build_object('url', '/contractor/orders/' || p_offer_id::text, 'rfq_id', v.rfq_id, 'offer_id', p_offer_id, 'kind', 'delivered'));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('confirm_delivery.notify', left(sqlerrm, 500), v_contractor); exception when others then null; end;
  end;
  return to_jsonb(v);
end $function$
;
CREATE OR REPLACE FUNCTION public.confirm_payment(p_offer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers; r rfqs;
begin
  select * into v from offers where id = p_offer_id;
  if not found then raise exception 'العرض غير موجود'; end if;
  if v.supplier_id is distinct from public.acting_uid() then raise exception 'فقط المورّد يمكنه تأكيد استلام الدفعة'; end if;
  if v.payment_status <> 'paid' then raise exception 'الدفع لم يُؤكَّد بعد'; end if;
  if v.payment_confirmed_at is not null then raise exception 'تم تأكيد استلام الدفعة مسبقاً'; end if;
  perform set_config('app.deal_write', 'on', true);
  update offers set payment_confirmed_at = now() where id = p_offer_id returning * into v;
  select * into r from rfqs where id = v.rfq_id;
  begin
    insert into notifications (user_id, type, title, body, data)
    values (r.contractor_id, 'offer_accepted', 'أكّد المورد استلام الدفعة',
      'اكتملت صفقة «' || public.rfq_label(r) || '». شكراً لاستخدامك تسعيرك.',
      jsonb_build_object('url', '/contractor/orders/' || v.id::text, 'rfq_id', r.id, 'offer_id', v.id,
                         'kind', 'payment_confirmed', 'rfq_ref', r.ref_no));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('confirm_payment.notify', left(sqlerrm, 500), r.contractor_id); exception when others then null; end;
  end;
  return to_jsonb(v);
end $function$
;
CREATE OR REPLACE FUNCTION public.get_rfq_coverage(p_rfq uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.rfqs; v_items jsonb; g double precision[];
begin
  select * into r from rfqs where id = p_rfq;
  if not found then return null; end if;
  if r.contractor_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'not allowed';
  end if;
  v_items := public.rfq_items_list(r);
  g := public.rfq_geo_point(r.id);
  return (
    select jsonb_build_object(
      'items', coalesce(jsonb_agg(jsonb_build_object(
                  'name', it->>'product_name',
                  'suppliers', public.count_matching_suppliers_at(r, it, g[1], g[2]),
                  -- sellers who sell it but are out of range / paused: the line went to them as a fallback
                  'fallback', public.count_matching_suppliers_at(r, it, g[1], g[2]) = 0
                              and public.count_fallback_suppliers_at(r, it, g[1], g[2]) > 0)), '[]'::jsonb),
      'reached', (select count(distinct n.user_id) from notifications n join profiles p on p.id = n.user_id
                  where n.type = 'new_rfq' and n.data->>'rfq_id' = r.id::text
                    and not (n.data ? 'uncovered') and p.role::text = 'supplier')
    )
    from jsonb_array_elements(v_items) it
  );
end $function$
;
CREATE OR REPLACE FUNCTION public.request_more_suppliers(p_rfq_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r rfqs; v_n int; v_last timestamptz; v_cnt int;
begin
  select * into r from rfqs where id = p_rfq_id;
  if r.id is null or r.contractor_id is distinct from auth.uid() then raise exception 'not_owner'; end if;
  if r.status::text <> 'open' or (r.expires_at is not null and r.expires_at <= now()) then
    raise exception 'هذا الطلب لم يعد مفتوحاً.' using hint = 'NOT_OPEN';
  end if;
  select count(*), max(created_at) into v_cnt, v_last from rfq_expansions where rfq_id = p_rfq_id and source = 'buyer';
  if v_cnt >= 3 then raise exception 'وصل طلبك إلى أقصى عدد من الموردين المتاحين لهذه المرة.' using hint = 'MAX_EXPANSIONS'; end if;
  if v_last is not null and v_last > now() - interval '1 hour' then
    raise exception 'أرسلنا طلبك إلى موردين إضافيين قبل قليل. انتظر ساعة ثم حاول مجدداً.' using hint = 'TOO_SOON';
  end if;
  v_n := public.expand_rfq_recipients(p_rfq_id, 'buyer');
  return jsonb_build_object('added', v_n);
end $function$
;
CREATE OR REPLACE FUNCTION public.set_offer_source(p_offer_id uuid, p_shop_name text, p_shop_city text DEFAULT NULL::text, p_shop_area text DEFAULT NULL::text, p_shop_phone text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from offers where id = p_offer_id;
  if not found then raise exception 'العرض غير موجود'; end if;
  if v.supplier_id is distinct from public.acting_uid() then raise exception 'فقط صاحب العرض يمكنه تحديد المحل المصدر'; end if;
  if v.status <> 'pending' then raise exception 'لا يمكن تعديل المحل المصدر بعد اعتماد الصفقة'; end if;
  if length(btrim(coalesce(p_shop_name, ''))) < 2 then raise exception 'اكتب اسم المحل الذي ستشتري منه'; end if;
  insert into offer_sources (offer_id, shop_name, shop_city, shop_area, shop_phone, updated_at)
  values (p_offer_id, left(btrim(p_shop_name), 120), left(nullif(btrim(coalesce(p_shop_city, '')), ''), 60),
          left(nullif(btrim(coalesce(p_shop_area, '')), ''), 120), left(nullif(regexp_replace(coalesce(p_shop_phone, ''), '[^0-9+]', '', 'g'), ''), 30), now())
  on conflict (offer_id) do update set shop_name = excluded.shop_name, shop_city = excluded.shop_city,
    shop_area = excluded.shop_area, shop_phone = excluded.shop_phone, updated_at = now();
end $function$
;
