-- 334 (owner 2026-12-17): before the supplier invites go out
--  1. every account that exists now is a test account (they keep working; test buyers and test sellers
--     still reach each other, migration 327), so the admin sees who is new and real.
--  2. where each account signed up and what it uses: web, iPhone (App Store) or Android (Google Play).
--  3. supplier-first phase: a seller who joins gets a welcome notice (requests start at launch) and the
--     «مورد مؤسس» badge (approvals 'founding').
--  4. is_test could be changed by the account itself (no lock): now only an admin / the server can.

-- 1 ── the pre-launch cohort ─────────────────────────────────────────────────────────────────────────
update public.profiles set is_test = true where role::text <> 'admin' and not coalesce(is_test, false);

-- 2 ── platform ──────────────────────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists signup_platform text;
alter table public.profiles add column if not exists last_platform text;
alter table public.profiles add column if not exists last_seen_at timestamptz;
do $$ begin
  alter table public.profiles add constraint profiles_signup_platform_chk check (signup_platform in ('web', 'ios', 'android'));
  alter table public.profiles add constraint profiles_last_platform_chk check (last_platform in ('web', 'ios', 'android'));
exception when duplicate_object then null; end $$;

-- called by the site and the app once per session: the first call after sign-up is the sign-up platform
create or replace function public.note_client_platform(p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_platform not in ('web', 'ios', 'android') then return; end if;
  perform set_config('app.bypass_locks', 'on', true);
  update profiles
     set signup_platform = coalesce(signup_platform, p_platform),
         last_platform = p_platform,
         last_seen_at = now()
   where id = auth.uid()
     and (last_platform is distinct from p_platform or last_seen_at is null or last_seen_at < now() - interval '10 minutes'
          or signup_platform is null);
  perform set_config('app.bypass_locks', 'off', true);
end $$;
revoke all on function public.note_client_platform(text) from public, anon;
grant execute on function public.note_client_platform(text) to authenticated;

-- 4 ── lock is_test and the platform columns ─────────────────────────────────────────────────────────
create or replace function public.lock_test_and_platform()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_admin() or current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(current_setting('app.bypass_locks', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.is_test := false; new.signup_platform := null; new.last_platform := null; new.last_seen_at := null;
  else
    new.is_test := old.is_test; new.signup_platform := old.signup_platform;
    new.last_platform := old.last_platform; new.last_seen_at := old.last_seen_at;
  end if;
  return new;
end $$;
drop trigger if exists ac_lock_test_and_platform on public.profiles;
create trigger ac_lock_test_and_platform before insert or update on public.profiles
  for each row execute function public.lock_test_and_platform();

-- 3 ── supplier-first phase: welcome + founding badge ────────────────────────────────────────────────
create or replace function public.welcome_founding_supplier()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role::text <> 'supplier' or coalesce(new.is_test, false) or new.employer_id is not null then return new; end if;
  if tg_op = 'UPDATE' and old.role::text = 'supplier' then return new; end if;
  if public.get_launch_phase() <> 'suppliers' then return new; end if;
  if not ('founding' = any(coalesce(new.approvals, '{}'))) then
    perform set_config('app.bypass_locks', 'on', true);
    update profiles set approvals = array_append(coalesce(approvals, '{}'), 'founding') where id = new.id;
    perform set_config('app.bypass_locks', 'off', true);
  end if;
  insert into notifications (user_id, type, title, body, data)
  values (new.id, 'announcement', 'أهلاً بك في تسعيرك، مورداً مؤسساً',
    'اكتمل تسجيلك. نحن الآن في مرحلة تسجيل الموردين في كل التخصصات، وتبدأ طلبات التسعير بالوصول إليك عند إطلاق المنصة للمشترين، وسنبلغك بموعده. حتى ذلك الحين أكمل ملفك وتخصصاتك ونطاق التوصيل لتكون جاهزاً من أول يوم.',
    jsonb_build_object('kind', 'founding_welcome', 'url', '/supplier/dashboard'));
  return new;
exception when others then
  begin insert into system_errors_log (context, message, user_id) values ('welcome_founding_supplier', sqlerrm, new.id); exception when others then null; end;
  return new;
end $$;
drop trigger if exists zz_welcome_founding_supplier on public.profiles;
create trigger zz_welcome_founding_supplier after insert or update of role on public.profiles
  for each row execute function public.welcome_founding_supplier();

-- ── admin statistics ────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_signup_stats(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object(
    'totals', (select jsonb_agg(t) from (
        select role::text as role, coalesce(is_test, false) as is_test, coalesce(signup_platform, 'unknown') as platform, count(*) as n
          from profiles where role::text <> 'admin' group by 1, 2, 3 order by 1, 2, 3) t),
    'active_7d', (select jsonb_agg(t) from (
        select coalesce(last_platform, 'unknown') as platform, count(*) as n from profiles
         where role::text <> 'admin' and not coalesce(is_test, false) and last_seen_at > now() - interval '7 days' group by 1) t),
    'daily', (select jsonb_agg(t order by t.day) from (
        select created_at::date as day, role::text as role, count(*) as n from profiles
         where role::text <> 'admin' and not coalesce(is_test, false) and created_at > now() - make_interval(days => greatest(1, least(p_days, 365)))
         group by 1, 2) t),
    'recent', (select jsonb_agg(t) from (
        select id, role::text as role, coalesce(nullif(company_name_ar, ''), nullif(full_name, ''), '—') as name,
               signup_platform, last_platform, last_seen_at, created_at, ('founding' = any(coalesce(approvals, '{}'))) as founding
          from profiles where role::text <> 'admin' and not coalesce(is_test, false)
         order by created_at desc limit 100) t)
  ) into v;
  return v;
end $$;
revoke all on function public.admin_signup_stats(int) from public, anon;
grant execute on function public.admin_signup_stats(int) to authenticated;
