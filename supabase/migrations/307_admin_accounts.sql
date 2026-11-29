-- 307: «الحسابات» for the admin (owner 2026-11-29: accounts were hard to find and the e-mail could not be
-- searched, because e-mails live in auth.users). Two admin-only reads:
--   admin_search_accounts — one search over name, company names, e-mail, phone (any of 05… / 9665… / +9665…),
--     CR / unified number, VAT number, city and id prefix; role filter; paging with a total count.
--   admin_account_auth    — the sign-in facts of one account for /admin/users/<id>.
-- Internal phone sign-up addresses (…@phone.taseerak.com) are never shown as an e-mail (null instead).
-- Both raise «forbidden» unless is_admin() (admin role + aal2 TOTP session).

create or replace function public.admin_search_accounts(
  p_q text default null, p_role text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, role text, provider_type text, full_name text, company_name_ar text, company_name_en text,
  email text, phone text, contact_phone text, city text, region text, commercial_registration text,
  verification_status text, is_active boolean, banned_until timestamptz, created_at timestamptz,
  last_sign_in_at timestamptz, offers_count bigint, rfqs_count bigint, total_count bigint)
language plpgsql stable security definer set search_path = public, auth as $$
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
           u.last_sign_in_at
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
         pg.total_count
  from paged pg
  order by pg.created_at desc nulls last;
end $$;

revoke all on function public.admin_search_accounts(text, text, int, int) from public, anon;
grant execute on function public.admin_search_accounts(text, text, int, int) to authenticated;

create or replace function public.admin_account_auth(p_user uuid)
returns table (
  email text, phone text, email_confirmed_at timestamptz, phone_confirmed_at timestamptz,
  last_sign_in_at timestamptz, created_at timestamptz, providers text[], placeholder_email boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select case when u.email ilike '%@phone.taseerak.com' then null else u.email::text end,
         nullif(u.phone::text, ''),
         case when u.email ilike '%@phone.taseerak.com' then null else u.email_confirmed_at end,
         u.phone_confirmed_at, u.last_sign_in_at, u.created_at,
         coalesce(array(select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))), '{}'::text[]),
         coalesce(u.email ilike '%@phone.taseerak.com', false)
  from auth.users u
  where u.id = p_user;
end $$;

revoke all on function public.admin_account_auth(uuid) from public, anon;
grant execute on function public.admin_account_auth(uuid) to authenticated;
