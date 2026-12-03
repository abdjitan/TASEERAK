-- 313 (owner 2026-12-03): «تجاوز توثيق الجوال» on the admin account page. For a person whose SMS code never
-- arrives (or a test account) the admin marks the profile's current mobile as verified by hand.
--   * admin only (is_admin() = admin + aal2 TOTP), never for an admin's own account
--   * the profile must have a mobile, and no other account may already hold it verified (same rule as
--     /api/phone/confirm), so the override can't hand one number to two accounts
--   * a reason is required and written to audit_logs; the person gets a notice
--   * p_verified false clears the verification (undo)
-- The phone guard (207) is passed with app.bypass_locks, like the other admin setters.

create or replace function public.admin_set_phone_verified(p_user uuid, p_verified boolean, p_reason text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_phone text; v_role text; v_at timestamptz; v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 300), '');
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'لا يمكن تجاوز توثيق حسابك أنت.' using errcode = '42501'; end if;
  select phone, role::text into v_phone, v_role from profiles where id = p_user;
  if not found then raise exception 'الحساب غير موجود'; end if;
  if v_role = 'admin' then raise exception 'لا يُستخدم هذا مع حساب إدارة.' using errcode = '42501'; end if;

  if p_verified then
    if v_reason is null then raise exception 'اكتب سبب التجاوز.'; end if;
    if coalesce(regexp_replace(v_phone, '\D', '', 'g'), '') = '' then
      raise exception 'لا يوجد رقم جوال في هذا الحساب.';
    end if;
    if exists (select 1 from profiles o where o.id <> p_user and o.phone_verified_at is not null
                 and regexp_replace(coalesce(o.phone, ''), '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g')) then
      raise exception 'هذا الرقم موثّق في حساب آخر.';
    end if;
  end if;

  perform set_config('app.bypass_locks', 'on', true);
  update profiles set phone_verified_at = case when p_verified then coalesce(phone_verified_at, now()) else null end
   where id = p_user returning phone_verified_at into v_at;

  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), case when p_verified then 'admin_phone_override' else 'admin_phone_override_undo' end,
          'profile', p_user, jsonb_build_object('reason', v_reason, 'phone', v_phone));

  if p_verified then
    begin
      insert into public.notifications (user_id, title, body, type)
      values (p_user, 'تم توثيق رقم جوالك', 'وثّقت إدارة تسعيرك رقم جوالك، ويمكنك الآن استخدام حسابك كاملاً.', 'account_verified');
    exception when others then null;  -- a notice is a courtesy, never blocks the override
    end;
  end if;
  return v_at;
end $$;
revoke all on function public.admin_set_phone_verified(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_phone_verified(uuid, boolean, text) to authenticated;
