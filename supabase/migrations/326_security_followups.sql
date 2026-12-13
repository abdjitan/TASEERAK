-- 326: security follow-ups to the 2026-12-13 review of the code added since 2026-12-07.
--  1. A cancelled deal (offers.deal_closed_at set by cancel_deal/admin_close_deal; the offer keeps
--     status 'accepted') no longer counts as a live deal: no contact/profile access, buyer identity,
--     delivery location, chat files or unlimited chat. Stops accept→read contacts→cancel harvesting.
--  2. check_rate_limit: a signed-in user can no longer shorten the window of his own daily buckets
--     ("<name>-day:<uid>") to reset his daily AI share every hour.
--  3. join_buyer_waitlist: rate limit by client_ip() (not the spoofable leftmost x-forwarded-for),
--     a global daily cap, and an existing phone row is never overwritten (no tampering).

CREATE OR REPLACE FUNCTION public.shares_deal_with(p_other uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(
    select 1 from offers o join rfqs r on r.id = o.rfq_id
    where o.status = 'accepted' and o.deal_closed_at is null and (
      (o.supplier_id = p_other and r.contractor_id = auth.uid()) or
      (o.supplier_id = auth.uid() and r.contractor_id = p_other))
  )
$function$;

CREATE OR REPLACE FUNCTION public.can_see_rfq_location(p_rfq_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin()
      or exists (select 1 from rfqs r where r.id = p_rfq_id and r.contractor_id = (select auth.uid()))
      or exists (select 1 from offers o where o.rfq_id = p_rfq_id and o.supplier_id = public.acting_uid() and o.status = 'accepted' and o.deal_closed_at is null)
$function$;

CREATE OR REPLACE FUNCTION public.get_rfq_contractor(p_rfq_id uuid)
 RETURNS TABLE(company_name_ar text, company_name_en text, city text, region text, revealed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_contractor uuid; v_hide boolean; v_reveal boolean;
begin
  select r.contractor_id, coalesce(r.hide_identity, true) into v_contractor, v_hide from rfqs r where r.id = p_rfq_id;
  if v_contractor is null then return; end if;
  v_reveal := (
    auth.uid() = v_contractor
    or is_admin()
    or exists (select 1 from offers o where o.rfq_id = p_rfq_id and o.supplier_id = public.acting_uid() and o.status = 'accepted' and o.deal_closed_at is null)
    or not v_hide
  );
  return query
    select case when v_reveal then coalesce(nullif(btrim(p.company_name_ar), ''), nullif(btrim(p.full_name), '')) end,
           case when v_reveal then p.company_name_en end,
           p.city, p.region, v_reveal
    from profiles p where p.id = v_contractor;
end $function$;

CREATE OR REPLACE FUNCTION public.send_message(p_conversation_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_c record; v_other uuid; v_id uuid; v_sender_name text; v_awarded boolean; v_count int;
begin
  select * into v_c from conversations where id = p_conversation_id;
  if v_c.id is null then raise exception 'Conversation not found'; end if;
  if auth.uid() <> v_c.contractor_id and auth.uid() <> v_c.supplier_id then raise exception 'Not authorized'; end if;
  perform public.require_verified_phone();
  if coalesce(btrim(p_body),'') = '' then raise exception 'Empty message'; end if;
  v_other := case when auth.uid() = v_c.contractor_id then v_c.supplier_id else v_c.contractor_id end;
  if public.is_blocked_between(auth.uid(), v_other) then
    raise exception 'لا يمكن إرسال الرسالة: المحادثة محظورة.';
  end if;
  v_awarded := exists (
    select 1 from offers o where o.rfq_id = v_c.rfq_id and o.supplier_id = v_c.supplier_id and o.status = 'accepted' and o.deal_closed_at is null
  );
  if not v_awarded then
    select count(*) into v_count from messages where conversation_id = p_conversation_id;
    if v_count >= 20 then
      raise exception 'بلغت الحد الأقصى للرسائل قبل اختيار العرض (20 رسالة). يكتمل التواصل بعد اختيار العرض.';
    end if;
    p_body := public.mask_contact_digits(p_body);
  end if;
  insert into messages (conversation_id, sender_id, body) values (p_conversation_id, auth.uid(), btrim(p_body)) returning id into v_id;
  update conversations set last_message = left(btrim(p_body), 140), last_message_at = now() where id = p_conversation_id;
  if auth.uid() = v_c.contractor_id and not v_awarded then
    v_sender_name := 'مشتري';
  else
    select coalesce(nullif(btrim(company_name_ar), ''), nullif(btrim(full_name), '')) into v_sender_name from profiles where id = auth.uid();
    v_sender_name := coalesce(v_sender_name, case when auth.uid() = v_c.contractor_id then 'المشتري' else 'المورد' end);
  end if;
  begin
    insert into notifications (user_id, type, title, body, data)
    values (v_other, 'new_message', 'رسالة جديدة من ' || v_sender_name, left(btrim(p_body), 80),
            jsonb_build_object('url', '/messages?c=' || p_conversation_id::text, 'conversation_id', p_conversation_id));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('send_message.notify', left(sqlerrm, 500), v_other); exception when others then null; end;
  end;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.send_message_file(p_conversation_id uuid, p_path text, p_name text, p_caption text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_c record; v_other uuid; v_id uuid; v_name text; v_text text; v_sender_name text;
begin
  select * into v_c from conversations where id = p_conversation_id;
  if v_c.id is null then raise exception 'Conversation not found'; end if;
  if auth.uid() is distinct from v_c.contractor_id and auth.uid() is distinct from v_c.supplier_id then raise exception 'Not authorized'; end if;
  perform public.require_verified_phone();
  v_other := case when auth.uid() = v_c.contractor_id then v_c.supplier_id else v_c.contractor_id end;
  if public.is_blocked_between(auth.uid(), v_other) then
    raise exception 'لا يمكن إرسال الرسالة: المحادثة محظورة.';
  end if;
  if not exists (select 1 from offers o where o.rfq_id = v_c.rfq_id and o.supplier_id = v_c.supplier_id and o.status = 'accepted' and o.deal_closed_at is null) then
    raise exception 'chat_files_after_award: يمكن إرسال الملفات بعد اختيار العرض.';
  end if;
  if p_path is null or p_path like '%..%' or p_path not like auth.uid()::text || '/chat/' || p_conversation_id::text || '/%' then
    raise exception 'Bad file path';
  end if;
  if not exists (select 1 from storage.objects so where so.bucket_id = 'licenses' and so.name = p_path) then
    raise exception 'File not found';
  end if;
  v_name := left(coalesce(nullif(btrim(p_name), ''), 'مرفق'), 120);
  v_text := coalesce(nullif(left(btrim(coalesce(p_caption, '')), 500), ''), v_name);
  insert into messages (conversation_id, sender_id, type, body, content, file_url)
  values (p_conversation_id, auth.uid(), 'file', v_text, v_name, p_path) returning id into v_id;
  update conversations set last_message = left('مرفق: ' || v_name, 140), last_message_at = now() where id = p_conversation_id;
  select coalesce(nullif(btrim(company_name_ar), ''), nullif(btrim(full_name), '')) into v_sender_name from profiles where id = auth.uid();
  v_sender_name := coalesce(v_sender_name, case when auth.uid() = v_c.contractor_id then 'المشتري' else 'المورد' end);
  begin
    insert into notifications (user_id, type, title, body, data)
    values (v_other, 'new_message', 'رسالة جديدة من ' || v_sender_name, left('مرفق: ' || v_name, 80),
            jsonb_build_object('url', '/messages?c=' || p_conversation_id::text, 'conversation_id', p_conversation_id));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('send_message_file.notify', left(sqlerrm, 500), v_other); exception when others then null; end;
  end;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.get_rfq_for_viewer(p_rfq_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r rfqs; v_owner boolean; v_award boolean; v_see boolean; v_served text[]; result jsonb; v_act uuid := public.acting_uid(); p rfq_private;
begin
  select * into r from rfqs where id = p_rfq_id;
  if r.id is null then return null; end if;
  v_served := public.served_regions(v_act);
  v_owner := (r.contractor_id = auth.uid()) or public.is_admin();
  v_award := v_owner
    or exists (select 1 from offers o where o.rfq_id = p_rfq_id and o.supplier_id = v_act and o.status = 'accepted' and o.deal_closed_at is null)
    or exists (select 1 from rfq_item_awards a join offers o on o.id = a.offer_id
               where a.rfq_id = p_rfq_id and a.supplier_id = v_act and o.status in ('pending', 'accepted') and o.deal_closed_at is null);
  v_see := v_award
    or exists (select 1 from offers o where o.rfq_id = p_rfq_id and o.supplier_id = v_act)
    or (
      (coalesce(r.nearby_only, false) = false or cardinality(v_served) = 0 or r.region = any(v_served))
      and (r.target_regions is null or cardinality(r.target_regions) = 0 or v_served && r.target_regions)
    );
  if not v_see then return null; end if;
  result := to_jsonb(r);
  if v_award then
    select * into p from rfq_private where rfq_id = p_rfq_id;
    result := result || jsonb_build_object('delivery_location', p.delivery_location, 'delivery_geo', p.delivery_geo);
  else
    result := result - 'delivery_geo' - 'delivery_location';
  end if;
  if not v_owner then result := result - 'contractor_id' - 'title'; end if;
  result := result || jsonb_build_object('buyer_is_home', coalesce((select buyer_type = 'individual' from profiles where id = r.contractor_id), false));
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.get_offer_source(p_offer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v offers; s offer_sources; v_buyer uuid; v_deal boolean;
begin
  select * into v from offers where id = p_offer_id;
  if not found then return null; end if;
  select * into s from offer_sources where offer_id = p_offer_id;
  if not found then return null; end if;
  select contractor_id into v_buyer from rfqs where id = v.rfq_id;
  if v.supplier_id = public.acting_uid() or public.is_admin() then
    return jsonb_build_object('city', s.shop_city, 'area', s.shop_area, 'revealed', true, 'name', s.shop_name, 'phone', s.shop_phone, 'viewer', 'seller');
  elsif v_buyer = auth.uid() then
    v_deal := v.status::text = 'accepted' and v.deal_closed_at is null;
    return jsonb_build_object('city', s.shop_city, 'area', s.shop_area, 'revealed', v_deal,
      'name', case when v_deal then s.shop_name end, 'phone', null, 'viewer', 'buyer');
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.check_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text := coalesce(auth.role(), ''); v_window int := p_window_seconds;
begin
  if v_role = 'anon' then return false; end if;
  if v_role = 'authenticated' then
    if auth.uid() is null or p_bucket is null or p_bucket not like '%:' || auth.uid()::text then
      return false;
    end if;
    -- daily buckets keep a full day, whatever window the caller passes
    if p_bucket like '%-day:%' then v_window := greatest(coalesce(p_window_seconds, 0), 86400); end if;
  end if;
  return public._rate_limit_hit(p_bucket, p_max, v_window);
end $function$;

create or replace function public.join_buyer_waitlist(p_name text, p_phone text, p_city text default null, p_needs text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_name text := left(trim(coalesce(p_name, '')), 80);
begin
  -- Saudi mobile: 05xxxxxxxx / 9665xxxxxxxx / 5xxxxxxxx → 05xxxxxxxx
  if v_phone like '9665%' and length(v_phone) = 12 then v_phone := '0' || substr(v_phone, 4);
  elsif v_phone like '5%' and length(v_phone) = 9 then v_phone := '0' || v_phone; end if;
  if v_phone !~ '^05[0-9]{8}$' then raise exception 'رقم الجوال غير صحيح: اكتبه بصيغة 05xxxxxxxx.' using hint = 'WAITLIST_PHONE'; end if;
  if length(v_name) < 2 then raise exception 'اكتب اسمك.' using hint = 'WAITLIST_NAME'; end if;
  if not public._rate_limit_hit('waitlist:' || public.client_ip(), 5, 3600)
     or not public._rate_limit_hit('waitlist:global', 500, 86400) then
    raise exception 'محاولات كثيرة، حاول لاحقاً.' using hint = 'RATE_LIMIT';
  end if;
  -- the first entry for a phone stays as it is: nobody can rewrite someone else's row
  insert into buyer_waitlist (name, phone, city, needs, user_id)
  values (v_name, v_phone, nullif(left(trim(coalesce(p_city, '')), 60), ''), nullif(left(trim(coalesce(p_needs, '')), 500), ''), auth.uid())
  on conflict (phone) do nothing;
  return true;
end $$;
revoke all on function public.join_buyer_waitlist(text, text, text, text) from public;
grant execute on function public.join_buyer_waitlist(text, text, text, text) to anon, authenticated;
