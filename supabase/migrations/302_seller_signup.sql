-- 302: seller sign-up with the phone code (owner 2026-11-28, supplier study P2-A / P2-B).
-- (301 is left for 301_routing_seller_rules named in the plan; 300 is seller settings.)
--
-- 1. A verified mobile counts as contact-verified for every role. Until now a seller also needed a
--    verified email (require_verified_phone → EMAIL_NOT_VERIFIED), which blocks a seller who signed up
--    with the phone code only (/api/auth/phone-session role 'supplier': placeholder auth email, no
--    profiles.email_verified_at). The client rule (src/components/shared/verifyRule.ts) says the same.
--    The SMS-down fallback is unchanged: phone_verify_required() (282) is false for an email-verified user
--    while sms_down is on, so the email still lets a seller act then.
-- 2. Two new company activities: 'workshop' (ورشة أو حِرفي) and 'online_store' (متجر إلكتروني أو مستودع).
--    Both derive the 'shop' tier (never 'company', which stays for verified factories / distributors /
--    trading companies).
-- 3. The seller kind (independent ⇄ company) can be changed by the seller himself until his first deal
--    (an accepted offer or a per-item award); after it, support changes it (KIND_LOCKED as before).
--
-- NOT here (owned by the pricing-gate migration): offers_require_company_cr / my_pricing_gate (244) list
-- the company activities; add 'workshop' and 'online_store' to those lists when the «up to 3 offers before
-- the CR» rule is written, or these two activities skip the CR gate entirely.

-- ── 1. phone = contact-verified ─────────────────────────────────────────────────────────────────
create or replace function public.require_verified_phone()
returns void language plpgsql stable security definer set search_path = public as $$
declare v_phone timestamptz; v_ban timestamptz;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'role', '') = 'service_role' or public.is_admin() then return; end if;
  select phone_verified_at, banned_until into v_phone, v_ban from profiles where id = auth.uid();
  if v_ban is not null and v_ban > now() then
    raise exception 'حسابك موقوف. راجع رسالة الإدارة أو تواصل مع الدعم.' using hint = 'ACCOUNT_SUSPENDED';
  end if;
  if not public.phone_verify_required() then return; end if;
  if v_phone is null then
    raise exception 'وثّق رقم جوالك أولاً من الإعدادات (يصلك رمز برسالة نصية)، ثم أعد المحاولة.' using hint = 'PHONE_NOT_VERIFIED';
  end if;
end $$;

-- ── 2. new activities ────────────────────────────────────────────────────────────────────────────
alter table public.profiles drop constraint if exists profiles_provider_type_check;
alter table public.profiles add constraint profiles_provider_type_check
  check (provider_type in ('manufacturer','distributor','trading_company','retail_shop','dealer','company',
                           'workshop','online_store','individual','broker','price_agent'));

create or replace function public.derive_supplier_tier()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.role::text <> 'supplier' then
    new.supplier_tier := null;
  elsif new.provider_type in ('individual','broker','price_agent') then
    new.supplier_tier := 'independent';
  elsif (new.verification_status::text = 'verified' or coalesce(new.cr_verification_source, '') = 'wathq')
        and coalesce(new.provider_type, 'company') not in ('retail_shop','dealer','workshop','online_store') then
    new.supplier_tier := 'company';
  else
    new.supplier_tier := 'shop';
  end if;
  return new;
end $$;

-- ── 3. set_seller_kind: new activities; kind changeable until the first deal ─────────────────────
create or replace function public.set_seller_kind(p_kind text, p_activity text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_ptype text; v_cur text; v_dealt boolean;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select provider_type into v_cur from public.profiles where id = auth.uid() and role::text = 'supplier';
  if not found then raise exception 'not_supplier'; end if;
  if p_kind = 'independent' then v_ptype := 'individual';
  elsif p_kind = 'company' then
    v_ptype := coalesce(nullif(p_activity, ''), 'company');
    if v_ptype not in ('manufacturer','distributor','trading_company','retail_shop','company','workshop','online_store') then
      raise exception 'bad_activity';
    end if;
  else raise exception 'bad_kind'; end if;
  if v_cur is not null
     and (v_cur in ('individual','broker','price_agent')) <> (v_ptype in ('individual','broker','price_agent')) then
    v_dealt := exists (select 1 from public.offers o where o.supplier_id = auth.uid() and o.status = 'accepted')
            or exists (select 1 from public.rfq_item_awards a where a.supplier_id = auth.uid());
    if v_dealt then
      raise exception 'لا يمكن تغيير نوع الحساب بعد أول صفقة. تواصل مع الدعم لتغييره.' using hint = 'KIND_LOCKED';
    end if;
  end if;
  perform set_config('app.bypass_locks', 'on', true);
  update public.profiles set provider_type = v_ptype where id = auth.uid();
  return v_ptype;
end $$;
revoke all on function public.set_seller_kind(text, text) from public, anon;
grant execute on function public.set_seller_kind(text, text) to authenticated;
