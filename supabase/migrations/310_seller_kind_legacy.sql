-- 310 (full review 2026-11-29, WP-13 #23): workshops and online stores are not a feature (owner 2026-11-29,
-- three seller situations only). A seller saved as 'workshop' / 'online_store' showed an empty activity
-- («مطلوب: اختر»). Those rows become 'retail_shop' (the same tier, 'shop'), and set_seller_kind /
-- request_seller_kind_change no longer accept the two values. The profiles check constraint keeps them
-- (302) so nothing old breaks; nothing writes them any more.
--
-- Function bodies are the live definitions (305 / 309), only the activity lists change.

do $$
begin
  perform set_config('app.bypass_locks', 'on', true);
  update public.profiles set provider_type = 'retail_shop' where provider_type in ('workshop', 'online_store');
  update public.seller_kind_requests set to_provider_type = 'retail_shop'
   where status = 'pending' and to_provider_type in ('workshop', 'online_store');
  perform set_config('app.bypass_locks', 'off', true);
end $$;

create or replace function public.set_seller_kind(p_kind text, p_activity text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_ptype text; v_cur text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select provider_type into v_cur from public.profiles where id = auth.uid() and role::text = 'supplier';
  if not found then raise exception 'not_supplier'; end if;
  if p_kind = 'independent' then v_ptype := 'individual';
  elsif p_kind = 'company' then
    v_ptype := coalesce(nullif(p_activity, ''), 'company');
    if v_ptype not in ('manufacturer','distributor','trading_company','retail_shop','company') then
      raise exception 'bad_activity';
    end if;
  else raise exception 'bad_kind'; end if;
  if v_cur is not null and public.seller_kind_of(v_cur) <> public.seller_kind_of(v_ptype)
     and (exists (select 1 from public.offers o where o.supplier_id = auth.uid())
          or exists (select 1 from public.rfq_item_awards a where a.supplier_id = auth.uid())) then
    raise exception 'أرسلت عروضاً من قبل، لذا يحتاج تغيير نوع الحساب إلى موافقة الإدارة. أرسل طلباً تذكر فيه السبب.' using hint = 'KIND_NEEDS_APPROVAL';
  end if;
  perform set_config('app.bypass_locks', 'on', true);
  update public.profiles set provider_type = v_ptype where id = auth.uid();
  perform set_config('app.bypass_locks', 'off', true);
  return v_ptype;
end $$;

create or replace function public.request_seller_kind_change(p_to text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cur text; v_to text; v_name text; v_id uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform public.require_verified_phone();
  select provider_type, coalesce(nullif(company_name_ar, ''), full_name, 'مورّد')
    into v_cur, v_name from public.profiles where id = auth.uid() and role::text = 'supplier';
  if not found then raise exception 'not_supplier'; end if;
  v_to := case p_to when 'independent' then 'individual' else nullif(p_to, '') end;
  if v_to is null or v_to not in ('individual','manufacturer','distributor','trading_company','retail_shop','company') then
    raise exception 'bad_kind';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'اكتب سبب التغيير (من 5 إلى 500 حرف).' using hint = 'BAD_REASON';
  end if;
  if v_cur is null or public.seller_kind_of(v_cur) = public.seller_kind_of(v_to) then
    raise exception 'يمكنك تغيير هذا بنفسك من الإعدادات.' using hint = 'KIND_SELF_SERVICE';
  end if;
  if exists (select 1 from public.seller_kind_requests where supplier_id = auth.uid() and status = 'pending') then
    raise exception 'لديك طلب تغيير قيد المراجعة، وسيصلك إشعار بالقرار.' using hint = 'KIND_REQUEST_PENDING';
  end if;
  insert into public.seller_kind_requests (supplier_id, from_kind, to_provider_type, reason)
  values (auth.uid(), public.seller_kind_of(v_cur), v_to, v_reason)
  returning id into v_id;
  perform public.notify_admins('طلب تغيير نوع حساب بائع',
    v_name || ' — إلى ' || public.seller_kind_label_ar(v_to) || ': ' || left(v_reason, 160),
    '/admin?tab=changereqs');
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $$;
