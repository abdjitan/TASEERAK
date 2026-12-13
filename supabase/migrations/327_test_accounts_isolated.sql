-- 327: test accounts stay out of real deals (R&D review 2026-12-13). Every real request since
-- 2026-11-21 went only to test seller accounts, and the coverage counts included them, so an item no
-- real seller covers looked covered (no rescue, no uncovered alert). The rule sits in
-- supplier_base_matches_item, which every matcher, counter and estimate uses.
create or replace function public.is_test_account(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_test from public.profiles where id = p_id), false)
$$;
revoke all on function public.is_test_account(uuid) from public, anon;
grant execute on function public.is_test_account(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.supplier_base_matches_item(p profiles, r rfqs, it jsonb, p_has_geo boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select p.role::text = 'supplier'
    and p.employer_id is null
    and coalesce(p.is_active, true)
    and p.id <> r.contractor_id
    -- test sellers only get test buyers' requests, real sellers only real ones (327)
    and coalesce(p.is_test, false) = public.is_test_account(r.contractor_id)
    and (not coalesce(r.verified_only, false) or p.verification_status::text = 'verified')
    and (r.target_tiers is null or coalesce(p.supplier_tier, 'shop') = any(r.target_tiers))
    and (r.target_regions is null or p.region = any(r.target_regions)
         or exists (select 1 from public.branches b where b.supplier_id = p.id and b.region = any(r.target_regions)))
    and (not coalesce(r.nearby_only, false) or coalesce(p_has_geo, false) or p.region = r.region
         or exists (select 1 from public.branches b where b.supplier_id = p.id and b.region = r.region))
    and exists (select 1 from public.profile_sectors ps where ps.profile_id = p.id and ps.sector::text = (it->>'sector'))
    and (not exists (select 1 from public.profile_specialties psp where psp.profile_id = p.id)
         or coalesce(it->>'sub_category', '') = ''
         or exists (select 1 from public.profile_specialties psp where psp.profile_id = p.id and psp.specialty = (it->>'sub_category')))
    and not exists (select 1 from public.supplier_excluded_products x where x.profile_id = p.id and x.product_name = (it->>'product_name'))
    and (it->'supplier_tiers' is null or jsonb_typeof(it->'supplier_tiers') <> 'array'
         or jsonb_array_length(it->'supplier_tiers') = 0
         or coalesce(p.supplier_tier, 'shop') in (select jsonb_array_elements_text(it->'supplier_tiers')))
$function$;
