-- 303 (owner 2026-11-28, supplier study 4.3 / decision 2): a shop without a commercial registration may
-- send up to 3 offers (shown to the buyer with an «غير موثّق» badge); the CR is required before the
-- buyer can choose such an offer.
--
-- Before 303 (244): a seller of a CR kind (manufacturer, distributor, trading_company, retail_shop,
-- dealer, company — all of tier `shop` until verified) with no valid unified number (7xxxxxxxxx) could
-- not insert any offer (offers_require_company_cr), and the pricing page hid the form (my_pricing_gate).
-- After 303:
--   * such a seller may insert offers while he has fewer than 3 pre-CR offers in total (withdrawn /
--     rejected ones count, so cancelling does not refill the quota); each is stamped offers.pre_cr = true.
--   * the 4th is refused (hint CR_REQUIRED, same as before).
--   * choosing a pre_cr offer (accept_offer, award_rfq_item, finalize_rfq_awards — any path that sets
--     status 'accepted' or writes rfq_item_awards) is refused (hint CR_PENDING_AWARD) until the seller
--     has a valid unified CR number on file (the same bar that allows unlimited offers today; cr_guard
--     already enforces format + uniqueness). Switch cr_pending() to "verified" if the owner wants
--     admin/Wathq verification instead.
--   * sellers that already had a CR number are untouched (pre_cr stays false).

alter table public.offers add column if not exists pre_cr boolean not null default false;

create or replace function public.supplier_cr_missing(p_supplier uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p.provider_type in ('manufacturer','distributor','trading_company','retail_shop','dealer','company','workshop','online_store')
                  and coalesce(p.commercial_registration, '') !~ '^7[0-9]{9}$', false)
  from profiles p where p.id = p_supplier
$$;
revoke all on function public.supplier_cr_missing(uuid) from public, anon, authenticated;
grant execute on function public.supplier_cr_missing(uuid) to service_role;

-- the offer still waits for the seller's CR (buyer badge + award block). Usable as a PostgREST computed
-- column: offers?select=*,cr_pending
create or replace function public.cr_pending(o public.offers)
returns boolean language sql stable security definer set search_path = public as $$
  -- kind-independent on purpose: switching to an independent kind (302 set_seller_kind) does not release
  -- an offer that was sent as a shop without a CR
  select o.pre_cr and coalesce((select coalesce(p.commercial_registration, '') !~ '^7[0-9]{9}$' from profiles p where p.id = o.supplier_id), true)
$$;
revoke all on function public.cr_pending(public.offers) from public, anon;
grant execute on function public.cr_pending(public.offers) to authenticated, service_role;

create or replace function public.offers_require_company_cr()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_used int;
begin
  new.pre_cr := false;
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' or public.is_admin() then return new; end if;
  if public.supplier_cr_missing(new.supplier_id) then
    perform pg_advisory_xact_lock(hashtext('pre_cr:' || new.supplier_id::text));
    select count(*) into v_used from offers where supplier_id = new.supplier_id and pre_cr;
    if v_used >= 3 then
      raise exception 'أرسلت 3 عروض قبل إضافة سجلك التجاري. أضف الرقم الوطني الموحد لمنشأتك (الإعدادات ← المستندات) لتواصل التسعير.' using hint = 'CR_REQUIRED';
    end if;
    new.pre_cr := true;
  end if;
  return new;
end $$;

-- pre_cr is set by the server only; choosing a pre-CR offer needs the CR first
create or replace function public.offers_pre_cr_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.pre_cr := old.pre_cr;
  if new.status::text = 'accepted' and old.status::text is distinct from 'accepted' and public.cr_pending(new) then
    raise exception 'لا يمكن اختيار هذا العرض قبل أن يضيف المورد سجله التجاري. اطلب منه إضافته عبر الرسائل، أو اختر عرضاً آخر.' using hint = 'CR_PENDING_AWARD';
  end if;
  return new;
end $$;
drop trigger if exists ab_offers_pre_cr_guard on public.offers;
create trigger ab_offers_pre_cr_guard before update on public.offers
  for each row execute function public.offers_pre_cr_guard();

create or replace function public.awards_pre_cr_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare o offers;
begin
  select * into o from offers where id = new.offer_id;
  if o.id is not null and public.cr_pending(o) then
    -- (a notice to the seller here would be rolled back with the refused award; the seller sees
    -- the pending state on his offer page via cr_pending / my_pricing_gate instead)
    raise exception 'لا يمكن اختيار هذا العرض قبل أن يضيف المورد سجله التجاري. اطلب منه إضافته عبر الرسائل، أو اختر عرضاً آخر.' using hint = 'CR_PENDING_AWARD';
  end if;
  return new;
end $$;
drop trigger if exists ab_awards_pre_cr_guard on public.rfq_item_awards;
create trigger ab_awards_pre_cr_guard before insert or update of offer_id on public.rfq_item_awards
  for each row execute function public.awards_pre_cr_guard();

-- pricing page gate (244): the form opens while pre-CR offers are left
create or replace function public.my_pricing_gate()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cr_missing', public.supplier_cr_missing(p.id),
    'pre_cr_left', case when public.supplier_cr_missing(p.id)
                        then greatest(3 - (select count(*) from offers o where o.supplier_id = p.id and o.pre_cr), 0) end,
    'cr_required', public.supplier_cr_missing(p.id)
                   and (select count(*) from offers o where o.supplier_id = p.id and o.pre_cr) >= 3)
  from profiles p where p.id = public.acting_uid()
$$;
