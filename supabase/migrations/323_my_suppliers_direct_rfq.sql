-- 323 (owner 2026-12-07 review, week 2 item 6): «موردوني» + «اطلب من نفس المورد».
-- * favorite_suppliers: a buyer's saved sellers (his own rows only).
-- * rfqs.direct_supplier_id: a request sent to ONE chosen seller first. Routing sends it to him only
--   (recipient + «طلب تسعير موجّه إليك»); the automatic widening (auto_expand_rfqs) waits 24 hours for such
--   a request, and the buyer can widen it any time («أرسله لموردين آخرين», request_more_suppliers).
--   An invalid choice (not an active seller, a team member, blocked, himself) is dropped: normal routing.

create table if not exists public.favorite_suppliers (
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  supplier_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (buyer_id, supplier_id)
);
alter table public.favorite_suppliers enable row level security;
drop policy if exists "own favorites read" on public.favorite_suppliers;
create policy "own favorites read" on public.favorite_suppliers for select to authenticated using (buyer_id = (select auth.uid()));
drop policy if exists "own favorites add" on public.favorite_suppliers;
create policy "own favorites add" on public.favorite_suppliers for insert to authenticated
  with check (buyer_id = (select auth.uid()) and supplier_id <> (select auth.uid())
              and exists (select 1 from public.profiles p where p.id = supplier_id and p.role::text = 'supplier' and p.employer_id is null));
drop policy if exists "own favorites remove" on public.favorite_suppliers;
create policy "own favorites remove" on public.favorite_suppliers for delete to authenticated using (buyer_id = (select auth.uid()));
revoke all on public.favorite_suppliers from anon;
grant select, insert, delete on public.favorite_suppliers to authenticated;
create index if not exists favorite_suppliers_supplier_idx on public.favorite_suppliers (supplier_id);

alter table public.rfqs add column if not exists direct_supplier_id uuid references public.profiles(id) on delete set null;

-- runs before routing: keep the direct seller only when he is a valid choice
create or replace function public.check_rfq_direct_supplier()
returns trigger language plpgsql security definer set search_path = public as $$
declare s profiles;
begin
  if new.direct_supplier_id is null then return new; end if;
  select * into s from profiles where id = new.direct_supplier_id;
  if s.id is null or s.role::text <> 'supplier' or s.employer_id is not null or s.closed_at is not null
     or s.id = new.contractor_id or public.is_blocked_between(new.contractor_id, s.id) then
    new.direct_supplier_id := null;
  end if;
  return new;
end $$;
revoke all on function public.check_rfq_direct_supplier() from public, anon, authenticated;
drop trigger if exists a0_check_rfq_direct_supplier on public.rfqs;
create trigger a0_check_rfq_direct_supplier before insert on public.rfqs
  for each row execute function public.check_rfq_direct_supplier();

create or replace function public.notify_suppliers_new_rfq()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_items jsonb; v_params jsonb; g double precision[];
begin
  if new.status <> 'open' then return new; end if;
  if new.direct_supplier_id is not null then
    -- 323: a request to one chosen seller
    v_items := public.rfq_items_list(new);
    g := public.rfq_geo_point(new.id);
    insert into rfq_recipients (rfq_id, supplier_id, distance_km)
    values (new.id, new.direct_supplier_id, case when g is not null then round(public.supplier_distance_km(new.direct_supplier_id, g[1], g[2])::numeric, 1) end)
    on conflict (rfq_id, supplier_id) do update set small = false, out_of_range = false;
    v_params := jsonb_strip_nulls(jsonb_build_object(
      'rfq_ref', new.ref_no,
      'item_name', public.clean_ar_name(nullif(btrim(v_items->0->>'product_name'), '')),
      'item_count', jsonb_array_length(v_items),
      'city', nullif(btrim(new.city), ''),
      'until', new.expires_at));
    insert into notifications (user_id, type, title, body, data)
    select t.uid, 'new_rfq'::notification_type, 'طلب تسعير موجّه إليك', public.rfq_label(new),
           jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.id::text, 'rfq_id', new.id, 'direct', true) || v_params
      from (select new.direct_supplier_id as uid
            union
            select cm.user_id from company_members cm
             where cm.company_id = new.direct_supplier_id and cm.status = 'active' and cm.removed_at is null and cm.user_id <> new.contractor_id) t;
    return new;
  end if;
  perform public.notify_suppliers_for_rfq(new.id, false);
  return new;
end $$;

create or replace function public.auto_expand_rfqs()
returns integer language plpgsql security definer set search_path = public as $$
declare x record; v_after int; v_done int := 0;
begin
  select coalesce(rfq_expand_after_hours, 3) into v_after from app_config limit 1;
  for x in
    select r.id from rfqs r
     where r.status::text = 'open'
       and (r.expires_at is null or r.expires_at > now() + interval '1 hour')
       and exists (select 1 from rfq_recipients rr where rr.rfq_id = r.id)
       and (select count(*) from offers o where o.rfq_id = r.id) < 3
       and (select count(*) from rfq_expansions e where e.rfq_id = r.id and e.source = 'auto') < 3
       -- 323: a request to one chosen seller waits a day before it widens (unless he priced it)
       and (r.direct_supplier_id is null
            or (r.created_at < now() - interval '24 hours'
                and not exists (select 1 from offers o where o.rfq_id = r.id and o.supplier_id = r.direct_supplier_id)))
       and greatest(coalesce((select max(e.created_at) from rfq_expansions e where e.rfq_id = r.id), r.created_at), r.created_at)
           < now() - make_interval(hours => greatest(coalesce(v_after, 3), 1))
     limit 50
  loop
    perform public.expand_rfq_recipients(x.id, 'auto');
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;

-- «موردوني»: saved sellers + sellers the buyer has had a deal with, newest first
create or replace function public.get_my_suppliers()
returns table (supplier_id uuid, name text, supplier_tier text, provider_type text, city text, rating_avg numeric, rating_count int,
               verified boolean, favorite boolean, deals int, last_deal_at timestamptz, last_rfq_id uuid, last_offer_id uuid)
language sql stable security definer set search_path = public as $$
  with mine as (
    select o.supplier_id, count(*)::int as deals, max(o.accepted_at) as last_at,
           (array_agg(o.rfq_id order by o.accepted_at desc))[1] as last_rfq,
           (array_agg(o.id order by o.accepted_at desc))[1] as last_offer
      from offers o join rfqs r on r.id = o.rfq_id
     where r.contractor_id = auth.uid() and o.status = 'accepted' and o.deal_closed_at is null
     group by o.supplier_id
  ), ids as (
    select supplier_id from mine union select f.supplier_id from favorite_suppliers f where f.buyer_id = auth.uid()
  )
  select p.id, coalesce(nullif(btrim(p.company_name_ar), ''), 'مورد')::text, p.supplier_tier::text, p.provider_type::text, p.city::text,
         p.rating_avg, coalesce(p.rating_count, 0)::int, p.verification_status::text = 'verified',
         exists (select 1 from favorite_suppliers f where f.buyer_id = auth.uid() and f.supplier_id = p.id),
         coalesce(m.deals, 0), m.last_at, m.last_rfq, m.last_offer
    from ids join profiles p on p.id = ids.supplier_id
    left join mine m on m.supplier_id = p.id
   where auth.uid() is not null and p.closed_at is null and p.role::text = 'supplier'
   order by exists (select 1 from favorite_suppliers f where f.buyer_id = auth.uid() and f.supplier_id = p.id) desc,
            m.last_at desc nulls last
$$;
revoke all on function public.get_my_suppliers() from public, anon;
grant execute on function public.get_my_suppliers() to authenticated;
