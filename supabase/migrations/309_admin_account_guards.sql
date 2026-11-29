-- 309 (full review 2026-11-29, WP-13): admin account guards and seller-kind administration.
--
-- #2  profiles.closed_at: stamped by delete_my_account() and admin_close_account(), so the admin pages and
--     /api/admin/* can tell a closed account from a suspended one (no «تفعيل الحساب», no password tools).
--     Accounts closed before this migration are found by their deleted.invalid sign-in address.
--     The column has no UPDATE grant for clients (profiles uses column grants), so only these RPCs set it.
-- #25 admin_close_account() refuses an admin account with a clear error (admin_target, 42501), and is audited.
-- #29 admin_set_seller_kind(p_user, p_kind, p_activity, p_note): the admin changes a seller's kind directly
--     (admin + aal2 through is_admin()), with an audit row, a notice to the seller, and the seller's pending
--     kind request closed (approved when it asked for that kind, else rejected) so it never stays stale.
-- #48 admin_set_sms_down / admin_set_cr_enforce write an audit row.
-- #35 The kind-change notices use the UI labels: «وسيط تسعير» / «محل أو شركة» (not «بائع مستقل / منشأة»),
--     and carry data.status + data.to (+ data.note) so notifText can write them in en/ur.
--
-- Function bodies are the live definitions (pg_get_functiondef, 2026-11-29), only extended.

alter table public.profiles add column if not exists closed_at timestamptz;

-- accounts closed before 309
update public.profiles p set closed_at = coalesce(p.updated_at, now())
  from auth.users u
 where u.id = p.id and p.closed_at is null and u.email like 'deleted-%@deleted.invalid';

-- the UI label of a provider_type's kind (Arabic notices)
create or replace function public.seller_kind_label_ar(p_ptype text)
returns text language sql immutable set search_path = public as $$
  select case public.seller_kind_of(p_ptype) when 'independent' then 'وسيط تسعير' when 'company' then 'محل أو شركة' end
$$;

-- ── #2: delete_my_account stamps closed_at ──────────────────────────────────────────────────────────
create or replace function public.delete_my_account()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select role::text into v_role from profiles where id = v_uid;
  if v_role = 'admin' then raise exception 'admin_cannot_self_delete'; end if;

  perform set_config('app.bypass_locks', 'on', true);
  delete from user_locations where user_id = v_uid;
  update profiles set signup_country = null, signup_city = null, last_country = null, last_city = null, last_location_at = null where id = v_uid;

  update rfqs set status = 'cancelled' where contractor_id = v_uid and status in ('open', 'draft');
  update offers set status = 'expired' where supplier_id = v_uid and status = 'pending';

  delete from rfq_drafts            where contractor_id = v_uid;
  delete from notifications         where user_id = v_uid;
  delete from device_tokens         where user_id = v_uid;
  delete from push_subscriptions    where user_id = v_uid;
  delete from profile_sectors       where profile_id = v_uid;
  delete from profile_specialties   where profile_id = v_uid;
  delete from branches              where supplier_id = v_uid;
  delete from live_prices           where supplier_id = v_uid;
  delete from products              where supplier_id = v_uid;
  delete from rfq_dismissals        where supplier_id = v_uid;
  delete from profile_change_requests where user_id = v_uid;
  delete from company_members       where user_id = v_uid or company_id = v_uid;
  delete from company_invites       where company_id = v_uid;
  update profiles set employer_id = null where employer_id = v_uid;

  update profiles set
    company_name_ar = 'حساب محذوف', company_name_en = 'Deleted account', full_name = null,
    phone = '', contact_phone = null,
    national_short_address = null, building_number = null, street_name = null, district = null,
    postal_code = null, additional_number = null, latitude = null, longitude = null,
    license_url = null, cr_url = null, cr_data = null,
    commercial_registration = null,
    approvals = '{}', is_active = false, employer_id = null, updated_at = now(),
    closed_at = now()
  where id = v_uid;

  delete from auth.sessions        where user_id = v_uid;
  delete from auth.identities      where user_id = v_uid;
  delete from auth.mfa_factors     where user_id = v_uid;
  delete from auth.one_time_tokens where user_id = v_uid;
  update auth.users set
    email = 'deleted-' || v_uid || '@deleted.invalid', phone = null,
    encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
    email_change = '', phone_change = '', banned_until = 'infinity', updated_at = now()
  where id = v_uid;

  return jsonb_build_object('ok', true, 'deleted_at', now());
end $$;

-- ── #2 + #25: admin_close_account stamps closed_at, refuses an admin account, audits ────────────────
create or replace function public.admin_close_account(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := p_user;
  v_role text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_uid is null or v_uid = auth.uid() then raise exception 'bad_user'; end if;
  select role::text into v_role from profiles where id = v_uid;
  if not found then raise exception 'not_found'; end if;
  if v_role = 'admin' then raise exception 'admin_target' using errcode = '42501', hint = 'ADMIN_TARGET'; end if;

  perform set_config('app.bypass_locks', 'on', true);
  delete from user_locations where user_id = v_uid;
  update profiles set signup_country = null, signup_city = null, last_country = null, last_city = null, last_location_at = null where id = v_uid;

  update rfqs set status = 'cancelled' where contractor_id = v_uid and status in ('open', 'draft');
  update offers set status = 'expired' where supplier_id = v_uid and status = 'pending';

  delete from rfq_drafts            where contractor_id = v_uid;
  delete from notifications         where user_id = v_uid;
  delete from device_tokens         where user_id = v_uid;
  delete from push_subscriptions    where user_id = v_uid;
  delete from profile_sectors       where profile_id = v_uid;
  delete from profile_specialties   where profile_id = v_uid;
  delete from branches              where supplier_id = v_uid;
  delete from live_prices           where supplier_id = v_uid;
  delete from products              where supplier_id = v_uid;
  delete from rfq_dismissals        where supplier_id = v_uid;
  delete from profile_change_requests where user_id = v_uid;
  delete from company_members       where user_id = v_uid or company_id = v_uid;
  delete from company_invites       where company_id = v_uid;
  update profiles set employer_id = null where employer_id = v_uid;

  update profiles set
    company_name_ar = 'حساب محذوف', company_name_en = 'Deleted account', full_name = null,
    phone = '', contact_phone = null,
    national_short_address = null, building_number = null, street_name = null, district = null,
    postal_code = null, additional_number = null, latitude = null, longitude = null,
    license_url = null, cr_url = null, cr_data = null,
    commercial_registration = null,
    approvals = '{}', is_active = false, employer_id = null, updated_at = now(),
    closed_at = now()
  where id = v_uid;

  delete from auth.sessions        where user_id = v_uid;
  delete from auth.identities      where user_id = v_uid;
  delete from auth.mfa_factors     where user_id = v_uid;
  delete from auth.one_time_tokens where user_id = v_uid;
  update auth.users set
    email = 'deleted-' || v_uid || '@deleted.invalid', phone = null,
    encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
    email_change = '', phone_change = '', banned_until = 'infinity', updated_at = now()
  where id = v_uid;

  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin_close_account', 'profile', v_uid, jsonb_build_object('role', v_role));

  return jsonb_build_object('ok', true, 'deleted_at', now());
end $$;

-- ── #48: the launch switches are audited ────────────────────────────────────────────────────────────
create or replace function public.admin_set_sms_down(p_down boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update notify_config set sms_down = coalesce(p_down, false) where id = true;
  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin_set_sms_down', 'notify_config', null, jsonb_build_object('sms_down', coalesce(p_down, false)));
  return coalesce(p_down, false);
end $$;

create or replace function public.admin_set_cr_enforce(p_on boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update notify_config set cr_enforce = coalesce(p_on, false) where id = true;
  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin_set_cr_enforce', 'notify_config', null, jsonb_build_object('cr_enforce', coalesce(p_on, false)));
  return coalesce(p_on, false);
end $$;

-- ── #35: the seller's request, as the admins read it, uses the UI labels ────────────────────────────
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
    v_name || ' — إلى ' || public.seller_kind_label_ar(v_to) || ': ' || left(v_reason, 160),
    '/admin?tab=changereqs');
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $$;

-- ── #35: the admin's decision (305) with the UI labels, parameters for notifText, and an audit row ──
create or replace function public.admin_decide_seller_kind(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.seller_kind_requests; v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
        v_to text;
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
  v_to := public.seller_kind_of(r.to_provider_type);
  insert into notifications (user_id, type, title, body, data)
  values (r.supplier_id, 'announcement',
          case when p_approve then 'تمت الموافقة على تغيير نوع حسابك' else 'لم تتم الموافقة على تغيير نوع حسابك' end,
          case when p_approve then 'أصبح حسابك حساب ' || public.seller_kind_label_ar(r.to_provider_type) || '.'
               else 'يبقى نوع حسابك كما هو.' end
            || coalesce(' ' || v_note, ''),
          jsonb_build_object('url', '/settings', 'kind', 'seller_kind', 'request_id', p_id,
                             'status', case when p_approve then 'approved' else 'rejected' end,
                             'to', v_to, 'note', v_note));
  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin_decide_seller_kind', 'profile', r.supplier_id,
          jsonb_build_object('request_id', p_id, 'approve', p_approve, 'to', r.to_provider_type, 'note', v_note));
  return jsonb_build_object('ok', true, 'status', case when p_approve then 'approved' else 'rejected' end);
end $$;

-- ── #29: the admin sets a seller's kind directly ────────────────────────────────────────────────────
-- p_kind: 'independent' | 'company'; p_activity (company only): manufacturer | distributor | trading_company
-- | retail_shop | company (default: keeps the current company activity, else retail_shop).
-- An independent seller keeps his subtype (broker / price_agent) when he already is independent.
create or replace function public.admin_set_seller_kind(p_user uuid, p_kind text, p_activity text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cur text; v_ptype text; v_closed timestamptz; v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
        v_req public.seller_kind_requests; v_req_status text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select provider_type, closed_at into v_cur, v_closed from public.profiles where id = p_user and role::text = 'supplier';
  if not found then raise exception 'not_supplier'; end if;
  if v_closed is not null then raise exception 'account_closed' using hint = 'ACCOUNT_CLOSED'; end if;
  if p_kind = 'independent' then
    v_ptype := case when public.seller_kind_of(v_cur) = 'independent' then v_cur else 'individual' end;
  elsif p_kind = 'company' then
    v_ptype := coalesce(nullif(p_activity, ''),
                        case when public.seller_kind_of(v_cur) = 'company' and v_cur not in ('workshop', 'online_store') then v_cur end,
                        'retail_shop');
    if v_ptype not in ('manufacturer','distributor','trading_company','retail_shop','company') then
      raise exception 'bad_activity';
    end if;
  else raise exception 'bad_kind'; end if;

  if v_ptype is distinct from v_cur then
    perform set_config('app.bypass_locks', 'on', true);
    update public.profiles set provider_type = v_ptype where id = p_user;
    perform set_config('app.bypass_locks', 'off', true);
  end if;

  -- the seller's pending request is answered by this decision
  select * into v_req from public.seller_kind_requests where supplier_id = p_user and status = 'pending' for update;
  if found then
    v_req_status := case when public.seller_kind_of(v_req.to_provider_type) = public.seller_kind_of(v_ptype) then 'approved' else 'rejected' end;
    update public.seller_kind_requests
       set status = v_req_status, admin_note = v_note, decided_at = now(), decided_by = auth.uid()
     where id = v_req.id;
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin_set_seller_kind', 'profile', p_user,
          jsonb_build_object('from', v_cur, 'to', v_ptype, 'note', v_note, 'request_id', v_req.id, 'request_status', v_req_status));

  if v_ptype is distinct from v_cur or v_req.id is not null then
    insert into notifications (user_id, type, title, body, data)
    values (p_user, 'announcement', 'غيّر فريق تسعيرك نوع حسابك',
            'أصبح حسابك حساب ' || public.seller_kind_label_ar(v_ptype) || '.' || coalesce(' ' || v_note, ''),
            jsonb_build_object('url', '/settings', 'kind', 'seller_kind', 'status', 'set',
                               'to', public.seller_kind_of(v_ptype), 'note', v_note, 'request_id', v_req.id));
  end if;
  return jsonb_build_object('ok', true, 'provider_type', v_ptype, 'from', v_cur, 'request_status', v_req_status);
end $$;
revoke all on function public.admin_set_seller_kind(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_seller_kind(uuid, text, text, text) to authenticated;
