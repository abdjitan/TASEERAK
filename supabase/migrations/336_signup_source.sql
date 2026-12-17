-- 336: where did each new account come from?
--  * heard_from     : the person's own answer at sign-up («كيف عرفت عن تسعيرك؟»), optional
--  * signup_source  : captured automatically on first visit (utm_source, referring site, or 'direct')
--  * signup_platform: now filled at account creation from the sign-up metadata (web / ios / android)
-- All three are read from auth.users.raw_user_meta_data by an AFTER INSERT trigger on auth.users
-- (runs after handle_new_user, so the profile row exists). Clients cannot change them later
-- (lock_test_and_platform from 334 guards signup_platform; extended here to the two new columns).

alter table public.profiles add column if not exists heard_from text;
alter table public.profiles add column if not exists signup_source text;

do $$ begin
  alter table public.profiles add constraint profiles_heard_from_chk
    check (heard_from is null or heard_from in ('google','whatsapp','friend','social','invite','other'));
exception when duplicate_object then null; end $$;

create or replace function public.lock_test_and_platform()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_admin() or current_user in ('service_role','postgres','supabase_admin')
     or coalesce(current_setting('app.bypass_locks', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_test := false;
    new.signup_platform := null;
    new.last_platform := null;
    new.last_seen_at := null;
    new.heard_from := null;
    new.signup_source := null;
  else
    new.is_test := old.is_test;
    new.signup_platform := old.signup_platform;
    new.last_platform := old.last_platform;
    new.last_seen_at := old.last_seen_at;
    new.heard_from := old.heard_from;
    new.signup_source := old.signup_source;
  end if;
  return new;
end $$;

create or replace function public.record_signup_source()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_client text := m->>'client';
  v_os text := lower(coalesce(m->>'platform', ''));
  v_platform text;
  v_heard text := nullif(lower(btrim(coalesce(m->>'heard_from', ''))), '');
  v_src text := nullif(left(regexp_replace(lower(btrim(coalesce(m->>'signup_source', ''))), '[^a-z0-9._:/-]', '', 'g'), 80), '');
begin
  v_platform := case
    when v_client = 'web' then 'web'
    when v_client = 'app' and v_os in ('ios', 'android') then v_os
    else null end;
  if v_heard is not null and v_heard not in ('google','whatsapp','friend','social','invite','other') then
    v_heard := 'other';
  end if;
  begin
    update public.profiles
       set signup_platform = coalesce(signup_platform, v_platform),
           heard_from = coalesce(heard_from, v_heard),
           signup_source = coalesce(signup_source, v_src)
     where id = new.id;
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('record_signup_source', sqlerrm, new.id); exception when others then null; end;
  end;
  return new;
end $$;

drop trigger if exists zz_record_signup_source on auth.users;
create trigger zz_record_signup_source after insert on auth.users
  for each row execute function public.record_signup_source();

-- backfill the platform for existing accounts from their sign-up metadata
update public.profiles p set signup_platform = 'web'
  from auth.users u
 where u.id = p.id and p.signup_platform is null and u.raw_user_meta_data->>'client' = 'web';

-- stats: add heard_from + source breakdowns and per-account fields
create or replace function public.admin_signup_stats(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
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
    'heard', (select jsonb_agg(t) from (
        select coalesce(heard_from, 'unknown') as key, count(*) as n from profiles
         where role::text <> 'admin' and not coalesce(is_test, false) group by 1 order by 2 desc) t),
    'sources', (select jsonb_agg(t) from (
        select coalesce(signup_source, 'unknown') as key, count(*) as n from profiles
         where role::text <> 'admin' and not coalesce(is_test, false) group by 1 order by 2 desc limit 20) t),
    'daily', (select jsonb_agg(t order by t.day) from (
        select created_at::date as day, role::text as role, count(*) as n from profiles
         where role::text <> 'admin' and not coalesce(is_test, false) and created_at > now() - make_interval(days => greatest(1, least(p_days, 365)))
         group by 1, 2) t),
    'recent', (select jsonb_agg(t) from (
        select id, role::text as role, coalesce(nullif(company_name_ar, ''), nullif(full_name, ''), '—') as name,
               signup_platform, last_platform, heard_from, signup_source, last_seen_at, created_at,
               ('founding' = any(coalesce(approvals, '{}'))) as founding
          from profiles where role::text <> 'admin' and not coalesce(is_test, false)
         order by created_at desc limit 100) t)
  ) into v;
  return v;
end $function$;
