-- 335: the accounts list shows which accounts are test accounts and where each one signed up (334).
drop function if exists public.admin_search_accounts(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_search_accounts(p_q text DEFAULT NULL::text, p_role text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, role text, provider_type text, full_name text, company_name_ar text, company_name_en text, email text, phone text, contact_phone text, city text, region text, commercial_registration text, verification_status text, is_active boolean, banned_until timestamp with time zone, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, offers_count bigint, rfqs_count bigint, total_count bigint, is_test boolean, signup_platform text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_like text;
  v_digits text;
  v_core text;
  v_role text := nullif(btrim(coalesce(p_role, '')), '');
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_digits := regexp_replace(v_q, '\D', '', 'g');
    -- 0501234567 / 966501234567 / +966501234567 / 00966501234567 all reduce to 501234567
    v_core := regexp_replace(v_digits, '^(00966|966|0)', '');
    if length(v_core) < 3 then v_core := null; end if;
  end if;

  return query
  with base as (
    select p.id, p.role::text as role, p.provider_type, p.full_name, p.company_name_ar, p.company_name_en,
           case when u.email ilike '%@phone.taseerak.com' then null else u.email::text end as email,
           coalesce(nullif(p.phone, ''), nullif(u.phone::text, '')) as phone,
           p.contact_phone, p.city, p.region, p.commercial_registration,
           p.verification_status::text as verification_status, p.is_active, p.banned_until, p.created_at,
           u.last_sign_in_at, coalesce(p.is_test, false) as is_test, p.signup_platform
    from profiles p
    left join auth.users u on u.id = p.id
    where (v_role is null
           or (v_role = 'contractor' and p.role::text = 'contractor')
           or (v_role = 'supplier' and p.role::text = 'supplier'
               and coalesce(p.provider_type, '') not in ('individual', 'broker', 'price_agent'))
           or (v_role = 'independent' and p.role::text = 'supplier'
               and p.provider_type in ('individual', 'broker', 'price_agent'))
           or (v_role = 'admin' and p.role::text = 'admin'))
      and (v_q is null
           or p.full_name ilike v_like or p.company_name_ar ilike v_like or p.company_name_en ilike v_like
           or p.cr_official_name ilike v_like or p.commercial_registration ilike v_like
           or p.vat_number ilike v_like or p.city ilike v_like
           or (u.email ilike v_like and u.email not ilike '%@phone.taseerak.com')
           or p.id::text ilike v_q || '%'
           or (v_core is not null and (
                 regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || v_core || '%'
              or regexp_replace(coalesce(p.contact_phone, ''), '\D', '', 'g') like '%' || v_core || '%'
              or regexp_replace(coalesce(u.phone::text, ''), '\D', '', 'g') like '%' || v_core || '%'
              or p.commercial_registration like '%' || v_digits || '%'
              or p.vat_number like '%' || v_digits || '%')))
  ), paged as (
    select b.*, count(*) over () as total_count
    from base b
    order by b.created_at desc nulls last
    limit greatest(1, least(coalesce(p_limit, 50), 200)) offset greatest(coalesce(p_offset, 0), 0)
  )
  select pg.id, pg.role, pg.provider_type, pg.full_name, pg.company_name_ar, pg.company_name_en,
         pg.email, pg.phone, pg.contact_phone, pg.city, pg.region, pg.commercial_registration,
         pg.verification_status, pg.is_active, pg.banned_until, pg.created_at, pg.last_sign_in_at,
         (select count(*) from offers o where o.supplier_id = pg.id) as offers_count,
         (select count(*) from rfqs r where r.contractor_id = pg.id) as rfqs_count,
         pg.total_count, pg.is_test, pg.signup_platform
  from paged pg
  order by pg.created_at desc nulls last;
end $function$;
revoke all on function public.admin_search_accounts(text, text, integer, integer) from public, anon;
grant execute on function public.admin_search_accounts(text, text, integer, integer) to authenticated, service_role;
