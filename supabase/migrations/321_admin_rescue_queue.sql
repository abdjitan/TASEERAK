-- 321 (owner 2026-12-07 review, week-1 item 3, approved «طبّق وابدا بخطة الأسبوع الأول»):
-- the owner had no way to rescue a request that gets no offers. /admin/rescue lists open requests
-- with fewer than 3 offers (no offer first, oldest first), suggests sellers for each (base match on
-- what they sell, nearest first, with their phone so the owner can call), and sends the request to a
-- chosen seller: he becomes a recipient (so he may price it even outside his range) and is notified
-- like any new request. Admin only (is_admin(): admin role + 2FA session).

alter table public.rfq_expansions drop constraint if exists rfq_expansions_source_check;
alter table public.rfq_expansions add constraint rfq_expansions_source_check check (source in ('auto', 'buyer', 'admin'));

create or replace function public.admin_rfqs_needing_help()
returns table (
  id uuid, ref_no text, label text, city text, region text, sectors text[], item_count int, items text[],
  created_at timestamptz, expires_at timestamptz, recipients int, offers int,
  buyer_id uuid, buyer_name text, buyer_phone text, buyer_type text
) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  return query
  select r.id, r.ref_no::text, public.rfq_label(r), r.city::text, r.region::text, r.sectors::text[],
         jsonb_array_length(public.rfq_items_list(r))::int,
         array(select coalesce(nullif(btrim(it->>'product_name'), ''), '?') from jsonb_array_elements(public.rfq_items_list(r)) it limit 6),
         r.created_at, r.expires_at,
         (select count(*) from rfq_recipients x where x.rfq_id = r.id and not x.small)::int,
         (select count(*) from offers o where o.rfq_id = r.id)::int,
         p.id, coalesce(nullif(btrim(p.full_name), ''), p.company_name_ar)::text,
         coalesce(nullif(btrim(p.contact_phone), ''), nullif(btrim(p.phone), ''))::text,
         p.buyer_type::text
    from rfqs r
    join profiles p on p.id = r.contractor_id
   where r.status = 'open'
     and (r.expires_at is null or r.expires_at > now())
     and (select count(*) from offers o where o.rfq_id = r.id) < 3
   order by ((select count(*) from offers o where o.rfq_id = r.id) > 0), r.created_at asc
   limit 200;
end $$;
revoke all on function public.admin_rfqs_needing_help() from public, anon;
grant execute on function public.admin_rfqs_needing_help() to authenticated;

create or replace function public.admin_rfq_supplier_candidates(p_rfq_id uuid, p_search text default null)
returns table (
  id uuid, name text, provider_type text, supplier_tier text, city text, region text, phone text,
  verified boolean, matches int, is_recipient boolean, has_offer boolean, distance_km numeric, paused boolean
) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare r rfqs; v_items jsonb; g double precision[]; v_geo boolean; q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into r from rfqs x where x.id = p_rfq_id;
  if r.id is null then raise exception 'not_found'; end if;
  v_items := public.rfq_items_list(r);
  g := public.rfq_geo_point(r.id);
  v_geo := g is not null;
  return query
  with s as (
    select p.*, public.supplier_is_paused(p) as is_paused,
           (select count(*) from jsonb_array_elements(v_items) it where public.supplier_base_matches_item(p, r, it, v_geo))::int as m
      from profiles p
     where p.role::text = 'supplier' and p.employer_id is null and p.closed_at is null and coalesce(p.is_active, true)
       and p.id <> r.contractor_id
       and (q is null or p.company_name_ar ilike '%' || q || '%' or p.full_name ilike '%' || q || '%'
            or p.phone ilike '%' || q || '%' or p.city ilike '%' || q || '%')
  )
  select s.id, coalesce(nullif(btrim(s.company_name_ar), ''), s.full_name)::text, s.provider_type::text, s.supplier_tier::text,
         s.city::text, s.region::text,
         coalesce(nullif(btrim(s.contact_phone), ''), nullif(btrim(s.phone), ''))::text,
         s.verification_status::text = 'verified', s.m,
         exists (select 1 from rfq_recipients x where x.rfq_id = r.id and x.supplier_id = s.id and not x.small),
         exists (select 1 from offers o where o.rfq_id = r.id and o.supplier_id = s.id),
         case when v_geo then round(public.supplier_distance_km(s.id, g[1], g[2])::numeric, 1) end,
         s.is_paused
    from s
   where q is not null or s.m > 0 or (r.region is not null and s.region = r.region)
   order by (s.m > 0) desc, s.m desc,
            case when v_geo then public.supplier_distance_km(s.id, g[1], g[2]) end nulls last,
            (s.region = r.region) desc nulls last
   limit 60;
end $$;
revoke all on function public.admin_rfq_supplier_candidates(uuid, text) from public, anon;
grant execute on function public.admin_rfq_supplier_candidates(uuid, text) to authenticated;

create or replace function public.admin_send_rfq_to_supplier(p_rfq_id uuid, p_supplier_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfqs; s profiles; v_items jsonb; g double precision[]; v_new boolean; v_params jsonb; n int;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into r from rfqs where id = p_rfq_id;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status <> 'open' or (r.expires_at is not null and r.expires_at <= now()) then
    raise exception 'هذا الطلب لم يعد مفتوحاً.';
  end if;
  select * into s from profiles where id = p_supplier_id;
  if s.id is null or s.role::text <> 'supplier' or s.employer_id is not null or s.closed_at is not null then
    raise exception 'هذا الحساب ليس مورداً نشطاً.';
  end if;
  if s.id = r.contractor_id then raise exception 'لا يمكن إرسال الطلب إلى صاحبه.'; end if;
  if public.is_blocked_between(r.contractor_id, s.id) then raise exception 'أحد الطرفين حظر الآخر.'; end if;
  if exists (select 1 from offers o where o.rfq_id = r.id and o.supplier_id = s.id) then
    raise exception 'قدّم هذا المورد عرضاً على الطلب مسبقاً.';
  end if;

  v_items := public.rfq_items_list(r);
  g := public.rfq_geo_point(r.id);
  v_new := not exists (select 1 from rfq_recipients x where x.rfq_id = r.id and x.supplier_id = s.id and not x.small);
  insert into rfq_recipients (rfq_id, supplier_id, distance_km)
  values (r.id, s.id, case when g is not null then round(public.supplier_distance_km(s.id, g[1], g[2])::numeric, 1) end)
  on conflict (rfq_id, supplier_id) do update set small = false, out_of_range = false;
  delete from rfq_dismissals where rfq_id = r.id and supplier_id = s.id;

  v_params := jsonb_strip_nulls(jsonb_build_object(
    'rfq_ref', r.ref_no,
    'item_name', public.clean_ar_name(nullif(btrim(v_items->0->>'product_name'), '')),
    'item_count', jsonb_array_length(v_items),
    'city', nullif(btrim(r.city), ''),
    'until', r.expires_at));
  insert into notifications (user_id, type, title, body, data)
  select t.uid, 'new_rfq'::notification_type, 'طلب تسعير جديد', public.rfq_label(r),
         jsonb_build_object('url', '/supplier/dashboard/rfq/' || r.id::text, 'rfq_id', r.id, 'by_team', true) || v_params
    from (select s.id as uid
          union
          select cm.user_id from company_members cm
           where cm.company_id = s.id and cm.status = 'active' and cm.removed_at is null and cm.user_id <> r.contractor_id) t
   where not exists (select 1 from notifications x where x.user_id = t.uid and x.type = 'new_rfq' and x.data->>'rfq_id' = r.id::text);
  get diagnostics n = row_count;
  insert into rfq_expansions (rfq_id, source, added) values (r.id, 'admin', case when v_new then 1 else 0 end);
  return jsonb_build_object('ok', true, 'new_recipient', v_new, 'notified', n);
end $$;
revoke all on function public.admin_send_rfq_to_supplier(uuid, uuid) from public, anon;
grant execute on function public.admin_send_rfq_to_supplier(uuid, uuid) to authenticated;
