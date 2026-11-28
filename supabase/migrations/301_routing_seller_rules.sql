-- 301 (owner 2026-11-28, supplier study P2-C): the seller settings of 300 take part in routing.
--
-- ONE shared predicate, used identically by notify_suppliers_for_rfq, get_supplier_feed,
-- count_matching_suppliers (→ get_rfq_coverage, preview_rfq_reach, the admin «no supplier» alert)
-- and check_offer_region_eligibility:
--   supplier_base_matches_item(p, r, it, has_geo)   the rules before 301 (role, active, buyer filters,
--                                                    sector, specialty, 297 exclusions, item tiers)
--   supplier_seller_rules_ok(p, r, lat, lng)        not paused + inside his delivery range (HARD)
--   supplier_matches_rfq_item(p, r, it, lat, lng) = both
--
-- Owner decisions:
--  (1) min_order_value is SOFT: when the estimated value of the lines this seller sells is below his
--      minimum he is NOT notified, but the request is recorded for him (rfq_recipients.small) and shows
--      in his feed flagged `small`. No estimate → never excluded. Estimate = quantity × median observed
--      gross unit price (price_observations, 180 days, same product + unit); rfqs.estimated_value when
--      the seller matches every line.
--  (3) the delivery range is HARD with a fallback: when a line matches nobody ONLY because of range or
--      pause, it is sent to the nearest base-matching sellers anyway (non-paused first, max 3 per line),
--      recorded as rfq_recipients.out_of_range and notified with data.out_of_range = true.
--  (4) a paused seller gets nothing new (notify, feed, counts, new offers) but keeps opening/pricing
--      the requests he already received (an rfq_recipients row is the "received" proof).
-- Sellers with no new settings (service_mode null, not paused, min 0) behave exactly as before.

alter table public.rfq_recipients
  add column if not exists small boolean not null default false,
  add column if not exists out_of_range boolean not null default false;

-- ---------------------------------------------------------------- helpers
create or replace function public.parse_geo_point(p_geo text)
returns double precision[] language plpgsql immutable set search_path = public as $$
begin
  if coalesce(p_geo, '') !~ '^\s*-?[0-9.]+\s*,\s*-?[0-9.]+\s*$' then return null; end if;
  return array[split_part(p_geo, ',', 1)::double precision, split_part(p_geo, ',', 2)::double precision];
exception when others then return null;
end $$;

create or replace function public.rfq_geo_point(p_rfq uuid)
returns double precision[] language sql stable security definer set search_path = public as $$
  select public.parse_geo_point(delivery_geo) from public.rfq_private where rfq_id = p_rfq
$$;

create or replace function public.rfq_items_list(r public.rfqs)
returns jsonb language sql immutable as $$
  select case
    when r.items is not null and jsonb_typeof(r.items) = 'array' and jsonb_array_length(r.items) > 0 then r.items
    else jsonb_build_array(jsonb_build_object('sector', r.sector::text, 'sub_category', r.sub_category, 'product_name', r.product_name,
                                              'quantity', r.quantity, 'unit', r.unit))
  end
$$;

-- the rules before 301, factored out of 297's notify/count (identical text)
create or replace function public.supplier_base_matches_item(p public.profiles, r public.rfqs, it jsonb, p_has_geo boolean)
returns boolean language sql stable as $$
  select p.role::text = 'supplier'
    and p.employer_id is null
    and coalesce(p.is_active, true)
    and p.id <> r.contractor_id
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
$$;

create or replace function public.supplier_is_paused(p public.profiles)
returns boolean language sql stable as $$
  select coalesce(p.receiving_paused_until > now(), false)
$$;

-- delivery range (HARD). Unknown request location never excludes on that axis:
-- radius without request geo (or seller without a pin) → same region as the shop or a branch.
create or replace function public.supplier_in_service_range(p public.profiles, r public.rfqs, p_lat double precision, p_lng double precision)
returns boolean language sql stable as $$
  select case coalesce(p.service_mode, '')
    when 'radius' then
      p.service_radius_km is null
      or coalesce(
           case when p_lat is not null and p_lng is not null
                then public.supplier_distance_km(p.id, p_lat, p_lng) <= p.service_radius_km end,
           r.region is null or btrim(r.region) = '' or r.region = any(public.served_regions(p.id)))
    when 'cities' then
      coalesce(cardinality(p.service_cities), 0) = 0 or r.city is null or btrim(r.city) = ''
      or btrim(r.city) = any(p.service_cities)
    when 'regions' then
      coalesce(cardinality(p.service_regions), 0) = 0 or r.region is null or btrim(r.region) = ''
      or btrim(r.region) = any(p.service_regions)
    else true   -- null (default) or 'kingdom'
  end
$$;

create or replace function public.supplier_seller_rules_ok(p public.profiles, r public.rfqs, p_lat double precision, p_lng double precision)
returns boolean language sql stable as $$
  select not public.supplier_is_paused(p) and public.supplier_in_service_range(p, r, p_lat, p_lng)
$$;

create or replace function public.supplier_matches_rfq_item(p public.profiles, r public.rfqs, it jsonb, p_lat double precision, p_lng double precision)
returns boolean language sql stable as $$
  select public.supplier_base_matches_item(p, r, it, p_lat is not null and p_lng is not null)
     and public.supplier_seller_rules_ok(p, r, p_lat, p_lng)
$$;

-- estimated value of one request line (null = unknown)
create or replace function public.rfq_item_estimate(it jsonb)
returns numeric language sql stable as $$
  select case when coalesce(it->>'quantity', '') ~ '^[0-9]+(\.[0-9]+)?$' and (it->>'quantity')::numeric > 0
              and coalesce(it->>'product_name', '') <> '' then
    (it->>'quantity')::numeric * (
      select percentile_cont(0.5) within group (order by o.unit_price_gross)::numeric
        from public.price_observations o
       where o.product_name = it->>'product_name'
         and coalesce(o.unit, '') = coalesce(it->>'unit', '')
         and o.observed_at > now() - interval '180 days'
         and o.unit_price_gross > 0)
  end
$$;

-- estimated value of the lines THIS seller sells (null = unknown → never small)
create or replace function public.supplier_rfq_estimate(p public.profiles, r public.rfqs, p_items jsonb, p_has_geo boolean)
returns numeric language sql stable as $$
  with m as (
    select public.rfq_item_estimate(it) e
      from jsonb_array_elements(p_items) it
     where public.supplier_base_matches_item(p, r, it, p_has_geo)
  )
  select case
    when (select count(*) from m) = 0 then null
    when r.estimated_value is not null and (select count(*) from m) = jsonb_array_length(p_items) then r.estimated_value
    when exists (select 1 from m where e is null) then null
    else (select sum(e) from m)
  end
$$;

create or replace function public.supplier_is_small_for(p public.profiles, r public.rfqs, p_items jsonb, p_has_geo boolean)
returns boolean language sql stable as $$
  select coalesce(p.min_order_value, 0) > 0
     and coalesce(public.supplier_rfq_estimate(p, r, p_items, p_has_geo) < p.min_order_value, false)
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.parse_geo_point(text)',
    'public.rfq_geo_point(uuid)',
    'public.rfq_items_list(public.rfqs)',
    'public.supplier_base_matches_item(public.profiles, public.rfqs, jsonb, boolean)',
    'public.supplier_is_paused(public.profiles)',
    'public.supplier_in_service_range(public.profiles, public.rfqs, double precision, double precision)',
    'public.supplier_seller_rules_ok(public.profiles, public.rfqs, double precision, double precision)',
    'public.supplier_matches_rfq_item(public.profiles, public.rfqs, jsonb, double precision, double precision)',
    'public.rfq_item_estimate(jsonb)',
    'public.supplier_rfq_estimate(public.profiles, public.rfqs, jsonb, boolean)',
    'public.supplier_is_small_for(public.profiles, public.rfqs, jsonb, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- counts (coverage)
-- strict count: every rule incl. pause + range
create or replace function public.count_matching_suppliers_at(r public.rfqs, it jsonb, p_lat double precision, p_lng double precision)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from profiles p
   where p.role::text = 'supplier' and p.employer_id is null
     and public.supplier_matches_rfq_item(p, r, it, p_lat, p_lng)
$$;

-- base count (ignores pause + range): >0 while the strict count is 0 means the line goes out as a fallback
create or replace function public.count_fallback_suppliers_at(r public.rfqs, it jsonb, p_lat double precision, p_lng double precision)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from profiles p
   where p.role::text = 'supplier' and p.employer_id is null
     and public.supplier_base_matches_item(p, r, it, p_lat is not null and p_lng is not null)
$$;

-- same signature as before (153/297): resolves the request's geo itself
create or replace function public.count_matching_suppliers(r public.rfqs, it jsonb)
returns integer language sql stable security definer set search_path = public as $$
  select public.count_matching_suppliers_at(r, it, g[1], g[2]) from (select public.rfq_geo_point(r.id) as g) x
$$;

revoke all on function public.count_matching_suppliers_at(public.rfqs, jsonb, double precision, double precision) from public, anon, authenticated;
revoke all on function public.count_fallback_suppliers_at(public.rfqs, jsonb, double precision, double precision) from public, anon, authenticated;
revoke all on function public.count_matching_suppliers(public.rfqs, jsonb) from public, anon, authenticated;
grant execute on function public.count_matching_suppliers_at(public.rfqs, jsonb, double precision, double precision) to service_role;
grant execute on function public.count_fallback_suppliers_at(public.rfqs, jsonb, double precision, double precision) to service_role;
grant execute on function public.count_matching_suppliers(public.rfqs, jsonb) to service_role;

-- ---------------------------------------------------------------- routing
create or replace function public.notify_suppliers_for_rfq(p_rfq_id uuid, p_only_new boolean default false, p_extra integer default 0)
returns integer language plpgsql security definer set search_path = public as $$
declare r rfqs; v_items jsonb; n integer := 0; n2 integer; v_pt double precision[]; v_lat double precision; v_lng double precision;
  v_has_geo boolean := false; v_limit int; v_target int; v_max int; v_nearby boolean; v_have int; v_it jsonb;
  v_fb_per_item constant int := 3;
begin
  select * into r from rfqs where id = p_rfq_id;
  if r.id is null or r.status <> 'open' then return 0; end if;
  v_items := public.rfq_items_list(r);
  v_pt := public.rfq_geo_point(r.id);
  if v_pt is not null then v_lat := v_pt[1]; v_lng := v_pt[2]; v_has_geo := true; end if;
  select coalesce(rfq_nearby_target, 20), coalesce(rfq_max_recipients, 100) into v_target, v_max from app_config limit 1;
  v_target := coalesce(v_target, 20); v_max := coalesce(v_max, 100);
  v_nearby := coalesce(r.nearby_only, false) and v_has_geo;
  select count(*) into v_have from rfq_recipients where rfq_id = r.id and not small;
  v_limit := greatest(case when v_nearby then v_target else v_max end, v_have + greatest(coalesce(p_extra, 0), 0));

  with matched as (
    select p.id, p.verification_status::text = 'verified' as verified,
           coalesce(round(p.latitude * 10)::text || ',' || round(p.longitude * 10)::text, 'c:' || coalesce(p.city, p.region, '?')) as cell,
           public.supplier_is_small_for(p, r, v_items, v_has_geo) as small,
           case when v_has_geo then public.supplier_distance_km(p.id, v_lat, v_lng) end as d
    from profiles p
    where p.role::text = 'supplier' and p.employer_id is null
      and exists (select 1 from jsonb_array_elements(v_items) it where public.supplier_matches_rfq_item(p, r, it, v_lat, v_lng))
  ), small_saved as (
    -- (1) soft minimum: recorded for the feed («طلبات صغيرة»), never notified
    insert into rfq_recipients (rfq_id, supplier_id, distance_km, small)
    select r.id, m.id, round(m.d::numeric, 1), true from matched m where m.small
    on conflict (rfq_id, supplier_id) do nothing
    returning supplier_id
  ), scored as (
    select m.id, m.verified, m.cell, m.d,
           exists (select 1 from rfq_recipients x where x.rfq_id = r.id and x.supplier_id = m.id and not x.small) as already,
           random() as rnd,
           -- how many requests this supplier received in the last 7 days: fewer = more likely now (rotation)
           (select count(*) from rfq_recipients x7 where x7.supplier_id = m.id and not x7.small and x7.created_at > now() - interval '7 days') as load7
    from matched m
    where not m.small
  ), ranked as (
    select s.*,
           row_number() over (partition by s.cell order by s.load7, s.rnd) as cell_rank,
           row_number() over (order by coalesce(s.d, 1e9)) as near_rank
    from scored s
  ), chosen as (
    -- nearby: the 5 nearest always, then the rest of the nearest pool (2x the target) by rotation
    -- region: one supplier per cell in turn, the least-loaded first inside each cell
    select id, d from ranked
    where not v_nearby or already or near_rank <= greatest(v_limit * 2, v_limit + 10)
    order by already desc,
             case when v_nearby then (case when near_rank <= 5 then 0 else 1 end) else 0 end,
             case when v_nearby then load7 else cell_rank end,
             case when v_nearby then coalesce(d, 1e9) else 0 end,
             rnd
    limit v_limit
  ), saved as (
    insert into rfq_recipients (rfq_id, supplier_id, distance_km)
    select r.id, c.id, round(c.d::numeric, 1) from chosen c
    on conflict (rfq_id, supplier_id) do update set small = false, out_of_range = false
      where rfq_recipients.small or rfq_recipients.out_of_range
    returning supplier_id
  ), targets as (
    select id from chosen
    union
    select cm.user_id from company_members cm join chosen c on c.id = cm.company_id
     where cm.status = 'active' and cm.removed_at is null and cm.user_id <> r.contractor_id
  )
  insert into notifications (user_id, type, title, body, data)
  select t.id, 'new_rfq'::notification_type,
         case when p_only_new then 'أُضيفت مواد تناسبك إلى طلب تسعير' else 'طلب تسعير جديد' end,
         public.rfq_label(r),
         jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id)
  from targets t
  where not exists (select 1 from notifications x where x.user_id = t.id and x.type = 'new_rfq' and x.data->>'rfq_id' = r.id::text)
    and (select count(*) from saved) >= 0 and (select count(*) from small_saved) >= 0;
  get diagnostics n = row_count;

  -- (3) fallback: a line nobody covers only because of range / pause goes to the nearest base matches
  for v_it in select * from jsonb_array_elements(v_items) loop
    continue when public.count_matching_suppliers_at(r, v_it, v_lat, v_lng) > 0;
    -- already served by an earlier fallback round for this request
    continue when exists (select 1 from rfq_recipients x join profiles p on p.id = x.supplier_id
                           where x.rfq_id = r.id and x.out_of_range and public.supplier_base_matches_item(p, r, v_it, v_has_geo));
    with pool as (
      select p.id, public.supplier_is_paused(p) as paused,
             case when v_has_geo then public.supplier_distance_km(p.id, v_lat, v_lng) end as d,
             (select count(*) from rfq_recipients x7 where x7.supplier_id = p.id and not x7.small and x7.created_at > now() - interval '7 days') as load7,
             random() as rnd
      from profiles p
      where p.role::text = 'supplier' and p.employer_id is null
        and public.supplier_base_matches_item(p, r, v_it, v_has_geo)
    ), chosen as (
      select id, d from pool order by paused, coalesce(d, 1e9), load7, rnd limit v_fb_per_item
    ), saved as (
      insert into rfq_recipients (rfq_id, supplier_id, distance_km, out_of_range)
      select r.id, c.id, round(c.d::numeric, 1), true from chosen c
      on conflict (rfq_id, supplier_id) do update set out_of_range = true, small = false
        where rfq_recipients.small
      returning supplier_id
    ), targets as (
      select id from chosen
      union
      select cm.user_id from company_members cm join chosen c on c.id = cm.company_id
       where cm.status = 'active' and cm.removed_at is null and cm.user_id <> r.contractor_id
    )
    insert into notifications (user_id, type, title, body, data)
    select t.id, 'new_rfq'::notification_type, 'طلب تسعير خارج نطاقك المعتاد',
           public.rfq_label(r),
           jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'out_of_range', true)
    from targets t
    where not exists (select 1 from notifications x where x.user_id = t.id and x.type = 'new_rfq' and x.data->>'rfq_id' = r.id::text)
      and (select count(*) from saved) >= 0;
    get diagnostics n2 = row_count;
    n := n + n2;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- feed
-- same signature as 245; each row gains `small`, `out_of_range`, `received`
create or replace function public.get_supplier_feed(p_sectors text[] default null, p_min_value numeric default 0, p_limit integer default 150)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare v_act uuid := public.acting_uid(); me profiles; v_served text[]; v_tier text; v_verified boolean; v_paused boolean;
begin
  if v_act is null then return; end if;
  select * into me from profiles where id = v_act;
  if me.id is null then return; end if;
  v_tier := coalesce(me.supplier_tier, 'shop');
  v_verified := me.verification_status::text = 'verified';
  v_paused := public.supplier_is_paused(me);
  v_served := public.served_regions(v_act);
  return query
  select (to_jsonb(r) - 'contractor_id' - 'delivery_location' - 'delivery_geo' - 'title')
         || jsonb_build_object(
              'contractor', jsonb_build_object('contractor_grade', p.contractor_grade),
              'received', x.supplier_id is not null,
              'out_of_range', coalesce(x.out_of_range, false),
              'small', case when x.supplier_id is not null then x.small
                            else public.supplier_is_small_for(me, r, public.rfq_items_list(r), gg.g is not null) end)
    from rfqs r
    left join profiles p on p.id = r.contractor_id
    left join rfq_recipients x on x.rfq_id = r.id and x.supplier_id = v_act
    left join lateral (select public.rfq_geo_point(r.id) as g) gg on x.supplier_id is null
   where r.status = 'open'
     and (r.expires_at is null or r.expires_at > now())
     and r.contractor_id <> v_act
     and (p_sectors is null or cardinality(p_sectors) = 0 or r.sectors && p_sectors)
     and (coalesce(p_min_value, 0) <= 0 or r.estimated_value is null or r.estimated_value >= p_min_value)
     and (not coalesce(r.verified_only, false) or v_verified)
     and (r.target_tiers is null or cardinality(r.target_tiers) = 0 or v_tier = any(r.target_tiers))
     and (r.target_regions is null or cardinality(r.target_regions) = 0 or v_served && r.target_regions)
     and (
       x.supplier_id is not null   -- received (incl. small / out-of-range): always visible, even while paused
       or (not v_paused
           and not exists (select 1 from rfq_recipients x2 where x2.rfq_id = r.id)
           and (coalesce(r.nearby_only, false) = false or cardinality(v_served) = 0 or r.region = any(v_served))
           and public.supplier_in_service_range(me, r, gg.g[1], gg.g[2]))
     )
     and not exists (select 1 from rfq_dismissals d where d.rfq_id = r.id and d.supplier_id = v_act)
   order by r.created_at desc
   limit least(greatest(coalesce(p_limit, 150), 1), 300);
end $$;

-- ---------------------------------------------------------------- coverage for the buyer / admin
create or replace function public.get_rfq_coverage(p_rfq uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.rfqs; v_items jsonb; g double precision[];
begin
  select * into r from rfqs where id = p_rfq;
  if not found then return null; end if;
  if r.contractor_id <> auth.uid() and not public.is_admin() then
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
end $$;

-- same signature as 288; the request geo now counts for the range rules
create or replace function public.preview_rfq_reach(p_items jsonb, p_region text, p_city text, p_geo text, p_nearby boolean, p_verified_only boolean default false, p_tiers text[] default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r rfqs; it jsonb; c int; v_max int := 0; v_target int; v_cap int; out_items jsonb := '[]'::jsonb; g double precision[];
begin
  if auth.uid() is null then return null; end if;
  if jsonb_typeof(p_items) <> 'array' then return null; end if;
  r.contractor_id := auth.uid();
  r.region := nullif(btrim(coalesce(p_region, '')), '');
  r.city := nullif(btrim(coalesce(p_city, '')), '');
  r.nearby_only := coalesce(p_nearby, false);
  r.verified_only := coalesce(p_verified_only, false);
  r.target_tiers := p_tiers;
  g := public.parse_geo_point(p_geo);
  select coalesce(rfq_nearby_target, 20), coalesce(rfq_max_recipients, 100) into v_target, v_cap from app_config limit 1;
  for it in select * from jsonb_array_elements(p_items) limit 60 loop
    c := public.count_matching_suppliers_at(r, it, g[1], g[2]);
    if c = 0 and public.count_fallback_suppliers_at(r, it, g[1], g[2]) > 0 then c := 1; end if;  -- reached via fallback
    v_max := greatest(v_max, c);
    out_items := out_items || jsonb_build_array(jsonb_build_object('name', left(coalesce(it->>'product_name', ''), 120), 'suppliers', c));
  end loop;
  return jsonb_build_object('reached', least(v_max, case when r.nearby_only then coalesce(v_target, 20) else coalesce(v_cap, 100) end), 'items', out_items);
end $$;

-- admin alert: a line nobody covers under the rules (fallback lines are marked)
create or replace function public.alert_uncovered_rfq_items()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_items jsonb; v_missing text; v_fallback text; g double precision[];
begin
  if new.status <> 'open' then return new; end if;
  v_items := public.rfq_items_list(new);
  g := public.rfq_geo_point(new.id);
  select string_agg(coalesce(nullif(it->>'product_name', ''), it->>'sub_category', '?')
                    || case when public.count_fallback_suppliers_at(new, it, g[1], g[2]) > 0 then ' (أُرسل احتياطاً لأقرب موردين خارج نطاقهم)' else '' end, '، '),
         string_agg(coalesce(nullif(it->>'product_name', ''), it->>'sub_category', '?'), '، ')
           filter (where public.count_fallback_suppliers_at(new, it, g[1], g[2]) > 0)
    into v_missing, v_fallback
  from jsonb_array_elements(v_items) it
  where public.count_matching_suppliers_at(new, it, g[1], g[2]) = 0;

  if v_missing is not null then
    begin
      insert into notifications (user_id, type, title, body, data)
      select a.id, 'new_rfq'::notification_type,
             'طلب بلا مورد مطابق',
             public.rfq_label(new) || ' — لا يوجد مورد لـ: ' || v_missing,
             jsonb_build_object('url', '/admin?tab=rfqs&q=' || coalesce(new.ref_no::text, ''), 'rfq_id', new.id, 'uncovered', v_missing)
               || case when v_fallback is not null then jsonb_build_object('fallback', v_fallback) else '{}'::jsonb end
      from profiles a where a.role::text = 'admin';
    exception when others then
      begin insert into public.system_errors_log (context, message, user_id) values ('alert_uncovered_rfq_items', left(sqlerrm, 500), new.contractor_id); exception when others then null; end;
    end;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- new offers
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
