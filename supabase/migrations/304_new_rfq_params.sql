-- 304 (supplier study P1-A, owner 2026-11-28): new_rfq notices carry the params the client template
-- (src/lib/notifText.ts new_rfq) reads: rfq_ref, item_name (first material, clean Arabic name), item_count,
-- city (rfqs.city), until (rfqs.expires_at), plus only_new on the «materials added» notice.
-- notify_suppliers_for_rfq is copied from 301 unchanged except for the notification data: matching, limits,
-- small / out_of_range recording and the range / pause fallback are identical. The stored Arabic title and
-- body are unchanged (WhatsApp and Arabic readers keep them).

create or replace function public.notify_suppliers_for_rfq(p_rfq_id uuid, p_only_new boolean default false, p_extra integer default 0)
returns integer language plpgsql security definer set search_path = public as $$
declare r rfqs; v_items jsonb; n integer := 0; n2 integer; v_pt double precision[]; v_lat double precision; v_lng double precision;
  v_has_geo boolean := false; v_limit int; v_target int; v_max int; v_nearby boolean; v_have int; v_it jsonb;
  v_fb_per_item constant int := 3;
  v_params jsonb;
begin
  select * into r from rfqs where id = p_rfq_id;
  if r.id is null or r.status <> 'open' then return 0; end if;
  v_items := public.rfq_items_list(r);
  -- 304: params for the client template (src/lib/notifText.ts new_rfq); null values are dropped
  v_params := jsonb_strip_nulls(jsonb_build_object(
    'rfq_ref', r.ref_no,
    'item_name', public.clean_ar_name(nullif(btrim(v_items->0->>'product_name'), '')),
    'item_count', jsonb_array_length(v_items),
    'city', nullif(btrim(r.city), ''),
    'until', r.expires_at));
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
           || v_params || case when p_only_new then jsonb_build_object('only_new', true) else '{}'::jsonb end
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
           jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'out_of_range', true) || v_params
    from targets t
    where not exists (select 1 from notifications x where x.user_id = t.id and x.type = 'new_rfq' and x.data->>'rfq_id' = r.id::text)
      and (select count(*) from saved) >= 0;
    get diagnostics n2 = row_count;
    n := n + n2;
  end loop;
  return n;
end $$;
