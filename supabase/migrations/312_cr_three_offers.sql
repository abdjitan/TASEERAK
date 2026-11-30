-- 312 (owner 2026-11-30): the commercial registration is required for a shop/company, but may be added
-- later: during the launch period (cr_enforce off) a CR-kind seller without a valid CR may send 3 offers
-- (offers.pre_cr, counted for ever: cancelled/rejected ones count too), the 4th is refused (hint CR_REQUIRED)
-- until the CR is added. cr_enforce on = strict as before (no offer at all without a CR).
-- The award block stays off in the launch period (cr_pending() false), so a buyer can choose those 3 offers.

create or replace function public.offers_require_company_cr()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_used int;
begin
  new.pre_cr := false;
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' or public.is_admin() then return new; end if;
  if public.supplier_cr_missing(new.supplier_id) then
    if public.cr_enforced() then
      raise exception 'أضف الرقم الوطني الموحد لمنشأتك (الإعدادات ← المستندات) لتتمكن من التسعير.' using hint = 'CR_REQUIRED';
    end if;
    perform pg_advisory_xact_lock(hashtext('pre_cr:' || new.supplier_id::text));
    select count(*) into v_used from public.offers where supplier_id = new.supplier_id and pre_cr;
    if v_used >= 3 then
      raise exception 'أرسلت 3 عروض قبل إضافة سجلك التجاري. أضف الرقم الوطني الموحد لمنشأتك (الإعدادات ← المستندات) لتواصل التسعير.' using hint = 'CR_REQUIRED';
    end if;
    new.pre_cr := true;
  end if;
  return new;
end $$;

create or replace function public.my_pricing_gate()
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select p.id, public.supplier_cr_missing(p.id) as missing, public.cr_enforced() as enforce,
           (select count(*) from public.offers o where o.supplier_id = p.id and o.pre_cr)::int as used
      from public.profiles p where p.id = public.acting_uid())
  select jsonb_build_object(
    'cr_missing', s.missing,
    'cr_required', s.missing and (s.enforce or s.used >= 3),
    'pre_cr_left', case when s.missing and not s.enforce then greatest(3 - s.used, 0) end,
    'enforce', s.enforce)
  from s
$$;
revoke all on function public.my_pricing_gate() from public, anon;
grant execute on function public.my_pricing_gate() to authenticated;
