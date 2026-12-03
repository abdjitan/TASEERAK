-- 314 (owner batch 1 item 8, approved 2026-12-03): the buyer picks how far the request goes.
--   rfqs.reach = 'near'   «قريب مني»       sellers within app_config.rfq_near_km (10 km) of the delivery pin;
--                                           a seller with no map pin counts when he is in the same city
--              = 'city'   «داخل المدينة»   sellers (shop or a branch) in the request's city, or within 10 km
--              = 'region' «المنطقة كلها»   sellers (shop, a branch or declared service region) in the region
--              = null     the rules before 314 (nearby_only alone), so old requests and old app builds are unchanged
-- An unknown location never excludes on that axis (no pin → city; no city → region; no region → everyone).
--
-- The buyer's reach is a THIRD layer of supplier_matches_rfq_item (base rules + seller rules + buyer reach),
-- so notify / feed / counts / preview / coverage all follow it. The fallback of 301 is unchanged: a line
-- that nobody inside the reach sells goes to the nearest base-matching sellers (max 3, out_of_range),
-- so a buyer never gets zero offers because he chose «قريب مني».
-- nearby_only stays the "nearest first" ordering switch; the client sends nearby_only = (reach = 'near').

alter table public.rfqs add column if not exists reach text;
alter table public.rfqs drop constraint if exists rfqs_reach_chk;
alter table public.rfqs add constraint rfqs_reach_chk check (reach is null or reach in ('near', 'city', 'region'));
grant select (reach), insert (reach), update (reach) on public.rfqs to authenticated;

alter table public.app_config add column if not exists rfq_near_km int not null default 10;

-- seller (shop or a branch) is in this city
create or replace function public.supplier_in_city(p public.profiles, p_city text)
returns boolean language sql stable security definer set search_path = public as $$
  select btrim(coalesce(p.city, '')) = btrim(p_city)
      or exists (select 1 from public.branches b where b.supplier_id = p.id and btrim(coalesce(b.city, '')) = btrim(p_city))
$$;

create or replace function public.supplier_buyer_reach_ok(p public.profiles, r public.rfqs, p_lat double precision, p_lng double precision)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_km int; v_d double precision; v_city text := nullif(btrim(coalesce(r.city, '')), ''); v_region text := nullif(btrim(coalesce(r.region, '')), '');
begin
  if r.reach is null then return true; end if;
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

create or replace function public.supplier_matches_rfq_item(p public.profiles, r public.rfqs, it jsonb, p_lat double precision, p_lng double precision)
returns boolean language sql stable as $$
  select public.supplier_base_matches_item(p, r, it, p_lat is not null and p_lng is not null)
     and public.supplier_seller_rules_ok(p, r, p_lat, p_lng)
     and public.supplier_buyer_reach_ok(p, r, p_lat, p_lng)
$$;

-- preview before sending: the same reach (old signature dropped; p_reach defaults to null = old behaviour)
drop function if exists public.preview_rfq_reach(jsonb, text, text, text, boolean, boolean, text[]);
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
  r.reach := case when p_reach in ('near', 'city', 'region') then p_reach end;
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

-- a seller who did not receive the request can't price it from outside the buyer's reach
create or replace function public.check_offer_region_eligibility()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; rr rfqs; me profiles; v_served text[]; eligible boolean; v_ver text; v_tier text; v_recv boolean; g double precision[];
begin
  select region, coalesce(nearby_only, false) as nearby, target_regions,
         coalesce(verified_only, false) as verified_only, target_tiers
    into r from rfqs where id = new.rfq_id;
  select verification_status::text, supplier_tier into v_ver, v_tier from profiles where id = new.supplier_id;
  if r.verified_only and coalesce(v_ver, '') <> 'verified' then
    raise exception 'هذا الطلب للموردين الموثّقين فقط';
  end if;
  if r.target_tiers is not null and cardinality(r.target_tiers) > 0
     and not (coalesce(v_tier, 'shop') = any(r.target_tiers)) then
    raise exception 'هذا الطلب موجّه لنوع آخر من الموردين';
  end if;
  -- received requests (incl. small / out-of-range fallback) stay priceable while paused or out of range
  v_recv := exists (select 1 from rfq_recipients x where x.rfq_id = new.rfq_id and x.supplier_id = new.supplier_id);
  if not v_recv then
    select * into me from profiles where id = new.supplier_id;
    if public.supplier_is_paused(me) then
      raise exception 'استقبال الطلبات موقوف لديك. أعد تشغيله من «إعدادات البيع» لتسعير طلبات جديدة.' using hint = 'RECEIVING_PAUSED';
    end if;
    select * into rr from rfqs where id = new.rfq_id;
    g := public.rfq_geo_point(new.rfq_id);
    if not public.supplier_in_service_range(me, rr, g[1], g[2]) then
      raise exception 'هذا الطلب خارج نطاق التوصيل الذي حدّدته. وسّع نطاقك من «إعدادات البيع» لتسعيره.' using hint = 'OUT_OF_SERVICE_RANGE';
    end if;
    if not public.supplier_buyer_reach_ok(me, rr, g[1], g[2]) then
      raise exception 'هذا الطلب خارج النطاق الذي حدّده المشتري.' using hint = 'OUT_OF_BUYER_REACH';
    end if;
  end if;
  if r.region is null then return new; end if;
  v_served := public.served_regions(new.supplier_id);
  eligible := (r.nearby = false or v_recv or cardinality(v_served) = 0 or r.region = any(v_served))
          and (r.target_regions is null or cardinality(r.target_regions) = 0 or v_served && r.target_regions);
  if not eligible then
    raise exception 'هذا الطلب خارج نطاق مناطق تغطيتك';
  end if;
  return new;
end $$;
