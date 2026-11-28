-- 300 (owner 2026-11-28, supplier study P2-C): seller settings «إعدادات البيع».
--   * receiving_paused_until : pause new requests until a date ('infinity' = until I resume). Null / past = receiving.
--   * service_mode           : delivery range. NULL = the behaviour before 300 (no range filter, regions only).
--                              'radius' (service_radius_km from the shop or any branch), 'cities', 'regions', 'kingdom'.
--   * min_order_value        : existing column, now a SOFT rule (see 301): a request whose estimated value for
--                              this seller's lines is below it is not notified, but stays in his feed flagged «small».
-- The routing rules live in 301 (supplier_matches_rfq_item & co). Only the account owner edits the settings
-- (team members read them).

alter table public.profiles
  add column if not exists receiving_paused_until timestamptz,
  add column if not exists service_mode text,
  add column if not exists service_radius_km int,
  add column if not exists service_cities text[],
  add column if not exists service_regions text[];

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_service_mode_chk') then
    alter table public.profiles add constraint profiles_service_mode_chk
      check (service_mode is null or service_mode in ('radius', 'cities', 'regions', 'kingdom'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_service_radius_chk') then
    alter table public.profiles add constraint profiles_service_radius_chk
      check (service_radius_km is null or service_radius_km between 1 and 1500);
  end if;
end $$;

-- the seller's own settings (owner or an active team member reads the company's)
create or replace function public.get_seller_settings()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'paused_until', case when p.receiving_paused_until > now() then p.receiving_paused_until end,
    'paused', coalesce(p.receiving_paused_until > now(), false),
    'service_mode', p.service_mode,
    'service_radius_km', p.service_radius_km,
    'service_cities', coalesce(to_jsonb(p.service_cities), '[]'::jsonb),
    'service_regions', coalesce(to_jsonb(p.service_regions), '[]'::jsonb),
    'min_order_value', coalesce(p.min_order_value, 0),
    'has_location', (p.latitude is not null and p.longitude is not null)
                    or exists (select 1 from branches b where b.supplier_id = p.id and b.latitude is not null and b.longitude is not null),
    'home_region', p.region,
    'home_city', p.city,
    'can_edit', p.id = auth.uid()
  )
  from profiles p
  where p.id = public.acting_uid() and p.role::text = 'supplier'
$$;
revoke all on function public.get_seller_settings() from public, anon;
grant execute on function public.get_seller_settings() to authenticated;

-- Save any subset of the settings. Keys present in p are written, missing keys are left as they are:
--   paused_until      timestamptz | 'infinity' | null (null = resume now)
--   service_mode      'radius' | 'cities' | 'regions' | 'kingdom' | null (null = default behaviour)
--   service_radius_km int 1..1500 (required for 'radius', needs the shop or a branch pinned on the map)
--   service_cities    text[] (required for 'cities'; same city names as rfqs.city / CITIES_BY_REGION)
--   service_regions   text[] (required for 'regions'; same names as rfqs.region / REGIONS)
--   min_order_value   numeric >= 0 (0 = none)
create or replace function public.save_seller_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  me profiles;
  v_until timestamptz; v_mode text; v_radius int; v_cities text[]; v_regions text[]; v_min numeric;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public.acting_uid() is distinct from v_uid then
    raise exception 'يعدّل صاحب الحساب إعدادات البيع.' using hint = 'OWNER_ONLY';
  end if;
  select * into me from profiles where id = v_uid;
  if me.id is null or me.role::text <> 'supplier' then raise exception 'إعدادات البيع للبائعين فقط.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad_settings'; end if;

  v_until   := me.receiving_paused_until;
  v_mode    := me.service_mode;
  v_radius  := me.service_radius_km;
  v_cities  := me.service_cities;
  v_regions := me.service_regions;
  v_min     := me.min_order_value;

  if p ? 'paused_until' then
    if jsonb_typeof(p->'paused_until') = 'null' or coalesce(p->>'paused_until', '') = '' then
      v_until := null;
    else
      begin v_until := (p->>'paused_until')::timestamptz;
      exception when others then raise exception 'تاريخ الإيقاف غير صالح.'; end;
      if v_until <= now() then v_until := null;
      elsif v_until <> 'infinity'::timestamptz and v_until > now() + interval '366 days' then
        raise exception 'أقصى مدة للإيقاف سنة واحدة.';
      end if;
    end if;
  end if;

  if p ? 'service_radius_km' then
    v_radius := case when jsonb_typeof(p->'service_radius_km') = 'null' then null else round((p->>'service_radius_km')::numeric)::int end;
    if v_radius is not null and (v_radius < 1 or v_radius > 1500) then raise exception 'نطاق التوصيل بين 1 و1500 كم.'; end if;
  end if;
  if p ? 'service_cities' then
    v_cities := case when jsonb_typeof(p->'service_cities') = 'array'
      then (select array_agg(distinct left(btrim(x), 80)) from jsonb_array_elements_text(p->'service_cities') x where coalesce(btrim(x), '') <> '') end;
    if cardinality(v_cities) > 100 then raise exception 'too_many_cities'; end if;
  end if;
  if p ? 'service_regions' then
    v_regions := case when jsonb_typeof(p->'service_regions') = 'array'
      then (select array_agg(distinct left(btrim(x), 80)) from jsonb_array_elements_text(p->'service_regions') x where coalesce(btrim(x), '') <> '') end;
    if cardinality(v_regions) > 20 then raise exception 'too_many_regions'; end if;
  end if;
  if p ? 'service_mode' then
    v_mode := nullif(btrim(coalesce(p->>'service_mode', '')), '');
    if v_mode is not null and v_mode not in ('radius', 'cities', 'regions', 'kingdom') then raise exception 'bad_service_mode'; end if;
  end if;
  if p ? 'min_order_value' then
    v_min := coalesce(nullif(p->>'min_order_value', '')::numeric, 0);
    if v_min < 0 or v_min > 10000000 then raise exception 'الحد الأدنى للطلب غير صالح.'; end if;
  end if;

  -- the chosen mode must be usable
  if v_mode = 'radius' then
    if v_radius is null then raise exception 'اختر نصف قطر التوصيل بالكيلومتر.'; end if;
    if not ((me.latitude is not null and me.longitude is not null)
            or exists (select 1 from branches b where b.supplier_id = v_uid and b.latitude is not null and b.longitude is not null)) then
      raise exception 'حدّد موقع محلك على الخريطة أولاً (الإعدادات ← الموقع) ليعمل نطاق التوصيل بالكيلومتر.' using hint = 'NEEDS_LOCATION';
    end if;
  elsif v_mode = 'cities' and coalesce(cardinality(v_cities), 0) = 0 then
    raise exception 'اختر مدينة واحدة على الأقل.';
  elsif v_mode = 'regions' and coalesce(cardinality(v_regions), 0) = 0 then
    raise exception 'اختر منطقة واحدة على الأقل.';
  end if;

  update profiles set
    receiving_paused_until = v_until,
    service_mode = v_mode,
    service_radius_km = v_radius,
    service_cities = v_cities,
    service_regions = v_regions,
    min_order_value = v_min
  where id = v_uid;

  return public.get_seller_settings();
end $$;
revoke all on function public.save_seller_settings(jsonb) from public, anon;
grant execute on function public.save_seller_settings(jsonb) to authenticated;
