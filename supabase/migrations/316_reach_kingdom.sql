-- 316 (owner 2026-12-06): the buyer's third reach choice is the whole kingdom, not the region.
--   rfqs.reach = 'kingdom' «كل أنحاء المملكة»: no buyer-side location limit. The seller's own rules still
--   apply (paused, delivery range from «إعدادات البيع»), so a seller who delivers only in his city is not sent
--   requests from other cities. 'region' stays valid for old requests and old app builds.
alter table public.rfqs drop constraint if exists rfqs_reach_chk;
alter table public.rfqs add constraint rfqs_reach_chk check (reach is null or reach in ('near', 'city', 'region', 'kingdom'));

create or replace function public.supplier_buyer_reach_ok(p public.profiles, r public.rfqs, p_lat double precision, p_lng double precision)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_km int; v_d double precision; v_city text := nullif(btrim(coalesce(r.city, '')), ''); v_region text := nullif(btrim(coalesce(r.region, '')), '');
begin
  if r.reach is null or r.reach = 'kingdom' then return true; end if;
  select coalesce(rfq_near_km, 10) into v_km from app_config limit 1;
  v_km := coalesce(v_km, 10);
  if p_lat is not null and p_lng is not null and r.reach in ('near', 'city') then
    v_d := public.supplier_distance_km(p.id, p_lat, p_lng);
    if v_d is not null and v_d <= v_km then return true; end if;
    -- a pinned seller farther than the limit is out for «قريب مني»
    if r.reach = 'near' and v_d is not null then return false; end if;
  end if;
  if r.reach in ('near', 'city') then
    if v_city is not null then return public.supplier_in_city(p, v_city); end if;
    -- no city known: fall back to the region
  end if;
  if v_region is null then return true; end if;
  return p.region = v_region or v_region = any(public.served_regions(p.id));
end $$;

create or replace function public.preview_rfq_reach(p_items jsonb, p_region text, p_city text, p_geo text, p_nearby boolean,
  p_verified_only boolean default false, p_tiers text[] default null, p_reach text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r rfqs; it jsonb; c int; v_max int := 0; v_target int; v_cap int; out_items jsonb := '[]'::jsonb; g double precision[]; v_fb boolean; any_fb boolean := false;
begin
  if auth.uid() is null then return null; end if;
  if jsonb_typeof(p_items) <> 'array' then return null; end if;
  r.contractor_id := auth.uid();
  r.region := nullif(btrim(coalesce(p_region, '')), '');
  r.city := nullif(btrim(coalesce(p_city, '')), '');
  r.nearby_only := coalesce(p_nearby, false);
  r.verified_only := coalesce(p_verified_only, false);
  r.target_tiers := p_tiers;
  r.reach := case when p_reach in ('near', 'city', 'region', 'kingdom') then p_reach end;
  g := public.parse_geo_point(p_geo);
  select coalesce(rfq_nearby_target, 20), coalesce(rfq_max_recipients, 100) into v_target, v_cap from app_config limit 1;
  for it in select * from jsonb_array_elements(p_items) limit 60 loop
    c := public.count_matching_suppliers_at(r, it, g[1], g[2]);
    v_fb := false;
    if c = 0 and public.count_fallback_suppliers_at(r, it, g[1], g[2]) > 0 then c := 1; v_fb := true; any_fb := true; end if;  -- reached via fallback
    v_max := greatest(v_max, c);
    out_items := out_items || jsonb_build_array(jsonb_build_object('name', left(coalesce(it->>'product_name', ''), 120), 'suppliers', c, 'fallback', v_fb));
  end loop;
  return jsonb_build_object('reached', least(v_max, case when r.nearby_only then coalesce(v_target, 20) else coalesce(v_cap, 100) end),
                            'items', out_items, 'fallback', any_fb);
end $$;
revoke all on function public.preview_rfq_reach(jsonb, text, text, text, boolean, boolean, text[], text) from public, anon;
grant execute on function public.preview_rfq_reach(jsonb, text, text, text, boolean, boolean, text[], text) to authenticated;
