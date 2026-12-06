-- 317 (owner 2026-12-06, supplier audit item 1): a seller who joins, or changes what he sells, used to see
-- only open requests that nobody had been sent (get_supplier_feed), so a new seller usually saw «0 requests».
-- catch_up_supplier_rfqs(): after save_supplier_specialties, he becomes a recipient of the open requests of
-- the last 14 days that he matches under the normal rules (supplier_matches_rfq_item: base + seller rules
-- + buyer reach) and that still have fewer than 3 offers; at most 20, newest first. No notification: he is
-- in the app at that moment and the requests show in his feed (received). The soft minimum order is kept
-- (small = true → «طلبات صغيرة», as in notify_suppliers_for_rfq).
create or replace function public.catch_up_supplier_rfqs(p_supplier uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare me profiles; r rfqs; v_items jsonb; g double precision[]; n int := 0;
begin
  select * into me from profiles where id = p_supplier;
  if me.id is null or me.role::text <> 'supplier' or me.employer_id is not null then return 0; end if;
  for r in
    select x.* from rfqs x
     where x.status = 'open'
       and (x.expires_at is null or x.expires_at > now())
       and x.created_at > now() - interval '14 days'
       and x.contractor_id <> me.id
       and not exists (select 1 from rfq_recipients rr where rr.rfq_id = x.id and rr.supplier_id = me.id)
       and not exists (select 1 from rfq_dismissals d where d.rfq_id = x.id and d.supplier_id = me.id)
       and (select count(*) from offers o where o.rfq_id = x.id) < 3
     order by x.created_at desc
     limit 60
  loop
    exit when n >= 20;
    v_items := public.rfq_items_list(r);
    g := public.rfq_geo_point(r.id);
    continue when not exists (select 1 from jsonb_array_elements(v_items) it
                               where public.supplier_matches_rfq_item(me, r, it, g[1], g[2]));
    insert into rfq_recipients (rfq_id, supplier_id, distance_km, small)
    values (r.id, me.id,
            case when g is not null then round(public.supplier_distance_km(me.id, g[1], g[2])::numeric, 1) end,
            coalesce(public.supplier_is_small_for(me, r, v_items, g is not null), false))
    on conflict (rfq_id, supplier_id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.catch_up_supplier_rfqs(uuid) from public, anon, authenticated;

create or replace function public.save_supplier_specialties(p_sectors text[], p_specialties text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from profile_sectors where profile_id = auth.uid();
  delete from profile_specialties where profile_id = auth.uid();
  if p_sectors is not null and cardinality(p_sectors) > 0 then
    insert into profile_sectors(profile_id, sector)
    select auth.uid(), unnest(p_sectors)::sector;
  end if;
  if p_specialties is not null and cardinality(p_specialties) > 0 then
    insert into profile_specialties(profile_id, specialty)
    select auth.uid(), unnest(p_specialties);
  end if;
  -- 317: the open requests he now matches reach him too (never fails the save)
  begin
    perform public.catch_up_supplier_rfqs(auth.uid());
  exception when others then null;
  end;
end;
$$;
