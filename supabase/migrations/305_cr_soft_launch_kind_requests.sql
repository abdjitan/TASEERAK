-- 305 (owner decisions 2026-11-28), replaces 303's behaviour.
--
-- A) Commercial registration during the launch period: a switch, notify_config.cr_enforce (default off).
--    * off (launch): a shop/company seller without a valid CR prices NORMALLY — no 3-offer cap, no award
--      block, and the buyer never sees an offer he cannot choose (cr_pending() is always false). The seller
--      is warned instead (my_pricing_gate().cr_missing with enforce=false → «أضف سجلك التجاري، فبدونه
--      سيتوقف حسابك عن التسعير قريباً»). offers.pre_cr is still stamped for reporting.
--    * on (later): strict, like 244 before 303 — a CR-kind seller without a valid CR sees requests but
--      cannot send any offer (hint CR_REQUIRED); my_pricing_gate().cr_required = true. The award block
--      (CR_PENDING_AWARD) stays as a safety net for pre_cr offers sent during the launch period.
--    Switched by an admin with admin_set_cr_enforce(boolean) (admin panel → الإحصائيات → مفاتيح الإطلاق).
--
-- B) Seller kind switch (independent ⇄ company/shop): self-service (302) only until the seller's first
--    offer. After any offer (or deal) set_seller_kind raises KIND_NEEDS_APPROVAL; the seller sends
--    request_seller_kind_change(p_to, p_reason) and an admin decides with admin_decide_seller_kind().
--    A change of activity inside the company kind (e.g. retail_shop → distributor) stays self-service.

-- ── A. the CR switch ────────────────────────────────────────────────────────────────────────────
alter table public.notify_config add column if not exists cr_enforce boolean not null default false;

create or replace function public.cr_enforced()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cr_enforce from notify_config where id = true), false)
$$;
revoke all on function public.cr_enforced() from public, anon;
grant execute on function public.cr_enforced() to authenticated, service_role;

create or replace function public.admin_set_cr_enforce(p_on boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update notify_config set cr_enforce = coalesce(p_on, false) where id = true;
  return coalesce(p_on, false);
end $$;
revoke all on function public.admin_set_cr_enforce(boolean) from public, anon;
grant execute on function public.admin_set_cr_enforce(boolean) to authenticated;

-- offers: launch = never blocks (pre_cr stamped for reporting); enforced = refused without a CR
create or replace function public.offers_require_company_cr()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.pre_cr := false;
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' or public.is_admin() then return new; end if;
  if public.supplier_cr_missing(new.supplier_id) then
    if public.cr_enforced() then
      raise exception 'أضف الرقم الوطني الموحد لمنشأتك (الإعدادات ← المستندات) لتتمكن من التسعير.' using hint = 'CR_REQUIRED';
    end if;
    new.pre_cr := true;
  end if;
  return new;
end $$;

-- the offer still waits for the seller's CR: only while enforcement is on (safety net for launch-period
-- offers). Off = always false, so the buyer never sees a blocked offer and the award guards never fire.
create or replace function public.cr_pending(o public.offers)
returns boolean language sql stable security definer set search_path = public as $$
  select public.cr_enforced()
     and o.pre_cr
     and coalesce((select coalesce(p.commercial_registration, '') !~ '^7[0-9]{9}$' from profiles p where p.id = o.supplier_id), true)
$$;
revoke all on function public.cr_pending(public.offers) from public, anon;
grant execute on function public.cr_pending(public.offers) to authenticated, service_role;

-- pricing gate for the UI (reads the company for a team member through acting_uid)
create or replace function public.my_pricing_gate()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cr_missing', public.supplier_cr_missing(p.id),
    'cr_required', public.supplier_cr_missing(p.id) and public.cr_enforced(),
    'pre_cr_left', null,
    'enforce', public.cr_enforced())
  from profiles p where p.id = public.acting_uid()
$$;
revoke all on function public.my_pricing_gate() from public, anon;
grant execute on function public.my_pricing_gate() to authenticated;

-- ── B. kind change requests ─────────────────────────────────────────────────────────────────────
create table if not exists public.seller_kind_requests (
  id               uuid primary key default gen_random_uuid(),
  supplier_id      uuid not null references public.profiles(id) on delete cascade,
  from_kind        text not null check (from_kind in ('independent', 'company')),
  to_provider_type text not null check (to_provider_type in ('individual','manufacturer','distributor','trading_company',
                                                              'retail_shop','company','workshop','online_store')),
  reason           text not null check (char_length(btrim(reason)) between 5 and 500),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note       text check (admin_note is null or char_length(admin_note) <= 500),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  decided_by       uuid references public.profiles(id) on delete set null
);
create unique index if not exists seller_kind_requests_one_pending on public.seller_kind_requests (supplier_id) where status = 'pending';
create index if not exists seller_kind_requests_supplier on public.seller_kind_requests (supplier_id, created_at desc);
create index if not exists seller_kind_requests_status on public.seller_kind_requests (status, created_at desc);

alter table public.seller_kind_requests enable row level security;
drop policy if exists "skr own or admin read" on public.seller_kind_requests;
create policy "skr own or admin read" on public.seller_kind_requests for select to authenticated
  using (supplier_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.seller_kind_requests from public, anon, authenticated;
grant select on public.seller_kind_requests to authenticated;

-- the kind group of a provider_type
create or replace function public.seller_kind_of(p_ptype text)
returns text language sql immutable set search_path = public as $$
  select case when p_ptype in ('individual','broker','price_agent') then 'independent'
              when p_ptype is null then null else 'company' end
$$;

-- set_seller_kind (302): after any offer (or deal) the kind switch needs an admin's approval
create or replace function public.set_seller_kind(p_kind text, p_activity text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_ptype text; v_cur text;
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
  if v_cur is not null and public.seller_kind_of(v_cur) <> public.seller_kind_of(v_ptype)
     and (exists (select 1 from public.offers o where o.supplier_id = auth.uid())
          or exists (select 1 from public.rfq_item_awards a where a.supplier_id = auth.uid())) then
    raise exception 'أرسلت عروضاً من قبل، لذا يحتاج تغيير نوع الحساب إلى موافقة الإدارة. أرسل طلباً تذكر فيه السبب.' using hint = 'KIND_NEEDS_APPROVAL';
  end if;
  perform set_config('app.bypass_locks', 'on', true);
  update public.profiles set provider_type = v_ptype where id = auth.uid();
  perform set_config('app.bypass_locks', 'off', true);
  return v_ptype;
end $$;
revoke all on function public.set_seller_kind(text, text) from public, anon;
grant execute on function public.set_seller_kind(text, text) to authenticated;

-- the seller asks; p_to = 'independent' | 'company' | a company activity
create or replace function public.request_seller_kind_change(p_to text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cur text; v_to text; v_name text; v_id uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform public.require_verified_phone();
  select provider_type, coalesce(nullif(company_name_ar, ''), full_name, 'مورّد')
    into v_cur, v_name from public.profiles where id = auth.uid() and role::text = 'supplier';
  if not found then raise exception 'not_supplier'; end if;
  v_to := case p_to when 'independent' then 'individual' else nullif(p_to, '') end;
  if v_to is null or v_to not in ('individual','manufacturer','distributor','trading_company','retail_shop','company','workshop','online_store') then
    raise exception 'bad_kind';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'اكتب سبب التغيير (من 5 إلى 500 حرف).' using hint = 'BAD_REASON';
  end if;
  if v_cur is null or public.seller_kind_of(v_cur) = public.seller_kind_of(v_to) then
    raise exception 'يمكنك تغيير هذا بنفسك من الإعدادات.' using hint = 'KIND_SELF_SERVICE';
  end if;
  if exists (select 1 from public.seller_kind_requests where supplier_id = auth.uid() and status = 'pending') then
    raise exception 'لديك طلب تغيير قيد المراجعة، وسيصلك إشعار بالقرار.' using hint = 'KIND_REQUEST_PENDING';
  end if;
  insert into public.seller_kind_requests (supplier_id, from_kind, to_provider_type, reason)
  values (auth.uid(), public.seller_kind_of(v_cur), v_to, v_reason)
  returning id into v_id;
  perform public.notify_admins('طلب تغيير نوع حساب بائع',
    v_name || ' — ' || case when v_to = 'individual' then 'إلى بائع مستقل' else 'إلى منشأة' end || ': ' || left(v_reason, 160),
    '/admin?tab=changereqs');
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $$;
revoke all on function public.request_seller_kind_change(text, text) from public, anon;
grant execute on function public.request_seller_kind_change(text, text) to authenticated;

-- the admin decides; approve applies the change (bypassing the kind lock) and tells the seller
create or replace function public.admin_decide_seller_kind(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.seller_kind_requests; v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.seller_kind_requests where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'pending' then raise exception 'already_decided' using hint = 'ALREADY_DECIDED'; end if;
  if p_approve then
    perform set_config('app.bypass_locks', 'on', true);
    update public.profiles set provider_type = r.to_provider_type where id = r.supplier_id and role::text = 'supplier';
    perform set_config('app.bypass_locks', 'off', true);
  end if;
  update public.seller_kind_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         admin_note = v_note, decided_at = now(), decided_by = auth.uid()
   where id = p_id;
  insert into notifications (user_id, type, title, body, data)
  values (r.supplier_id, 'announcement',
          case when p_approve then 'تمت الموافقة على تغيير نوع حسابك' else 'لم تتم الموافقة على تغيير نوع حسابك' end,
          coalesce(v_note, case when p_approve
                                then case when r.to_provider_type = 'individual' then 'أصبح حسابك حساب بائع مستقل.' else 'أصبح حسابك حساب منشأة.' end
                                else 'يبقى نوع حسابك كما هو.' end),
          jsonb_build_object('url', '/settings', 'kind', 'seller_kind', 'request_id', p_id));
  return jsonb_build_object('ok', true, 'status', case when p_approve then 'approved' else 'rejected' end);
end $$;
revoke all on function public.admin_decide_seller_kind(uuid, boolean, text) from public, anon;
grant execute on function public.admin_decide_seller_kind(uuid, boolean, text) to authenticated;
