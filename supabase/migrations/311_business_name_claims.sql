-- 311: a shop/company name is required and unique, plus «هذا المحل لي» (owner 2026-11-30).
-- The seller wizard now asks for the business name (as on the commercial registration) and the CR number.
-- A Saudi trade name is unique nationally, so a name another active seller already uses is refused
-- (hint NAME_TAKEN); the seller may tell the admin «this shop is mine»: a business_claims row, an in-app
-- notice + email to the admins (notify_admins → notify admin_alert, migration 225). Nothing moves by itself.
-- Existing duplicates are left as they are; the rule fires only when a name is set or changed.

create or replace function public.normalize_biz_name(p text)
returns text language sql immutable set search_path = public as $$
  select nullif(regexp_replace(translate(lower(coalesce(p, '')), 'أإآٱةىـ', 'اااايهي'), '[^[:alnum:]]', '', 'g'), '')
$$;
revoke all on function public.normalize_biz_name(text) from public, anon;
grant execute on function public.normalize_biz_name(text) to authenticated;

create index if not exists profiles_biz_name_norm_idx on public.profiles (public.normalize_biz_name(company_name_ar))
  where role = 'supplier' and closed_at is null;

-- a business account: a seller that is not independent (individual/broker/price agent keep a person's
-- name in company_name_ar) and not an active team member (their name is a person's too)
create or replace function public._is_business_account(p_id uuid, p_provider text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_provider, '') not in ('individual', 'price_agent', 'broker')
     and not exists (select 1 from public.company_members m where m.user_id = p_id and m.status = 'active')
$$;
revoke all on function public._is_business_account(uuid, text) from public, anon, authenticated;

-- the holder of a name (another active business account), or null
create or replace function public._biz_name_holder(p_name text, p_self uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
   where p.role::text = 'supplier' and p.closed_at is null and p.id <> p_self
     and public.normalize_biz_name(p.company_name_ar) = public.normalize_biz_name(p_name)
     and public._is_business_account(p.id, p.provider_type)
   order by p.created_at limit 1
$$;
revoke all on function public._biz_name_holder(text, uuid) from public, anon, authenticated;

-- the guard: a seller cannot take a name another active seller already uses (admins may correct)
create or replace function public.biz_name_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role::text <> 'supplier' or new.closed_at is not null or public.normalize_biz_name(new.company_name_ar) is null then return new; end if;
  if tg_op = 'UPDATE' and public.normalize_biz_name(new.company_name_ar) is not distinct from public.normalize_biz_name(old.company_name_ar) then return new; end if;
  if public.is_admin() or not public._is_business_account(new.id, new.provider_type) then return new; end if;
  if public._biz_name_holder(new.company_name_ar, new.id) is not null then
    raise exception using errcode = 'P0001', message = 'هذا الاسم مسجّل بالفعل لمنشأة أخرى.', hint = 'NAME_TAKEN';
  end if;
  return new;
end $$;
revoke all on function public.biz_name_guard() from public, anon, authenticated;
drop trigger if exists biz_name_guard on public.profiles;
create trigger biz_name_guard before insert or update of company_name_ar, provider_type on public.profiles
  for each row execute function public.biz_name_guard();

-- the wizard's check before saving: booleans only (the holder is never revealed)
create or replace function public.check_business_identity(p_name text, p_cr text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_cr text := public.normalize_cr(p_cr);
begin
  if v_uid is null then raise exception 'auth' using errcode = '42501'; end if;
  return jsonb_build_object(
    'name_taken', public.normalize_biz_name(p_name) is not null and public._biz_name_holder(p_name, v_uid) is not null,
    'cr_taken', v_cr is not null and exists (select 1 from public.profiles p where p.id <> v_uid
                 and p.commercial_registration = v_cr and p.verification_status <> 'rejected'));
end $$;
revoke all on function public.check_business_identity(text, text) from public, anon;
grant execute on function public.check_business_identity(text, text) to authenticated;

create table if not exists public.business_claims (
  id uuid primary key default gen_random_uuid(),
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  business_name text not null check (char_length(btrim(business_name)) between 2 and 120),
  commercial_registration text null,
  holder_id uuid null references public.profiles(id) on delete set null,
  reason text not null check (reason in ('name', 'cr', 'both')),
  note text null check (note is null or char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  admin_note text null check (admin_note is null or char_length(admin_note) <= 1000),
  resolved_by uuid null references auth.users(id) on delete set null,
  resolved_at timestamptz null,
  created_at timestamptz not null default now()
);
create index if not exists business_claims_status_idx on public.business_claims (status, created_at desc);
create index if not exists business_claims_claimant_idx on public.business_claims (claimant_id);
create index if not exists business_claims_holder_idx on public.business_claims (holder_id);
create index if not exists business_claims_resolved_by_idx on public.business_claims (resolved_by);
alter table public.business_claims enable row level security;
revoke all on public.business_claims from anon, authenticated;
grant select on public.business_claims to authenticated;
drop policy if exists business_claims_read on public.business_claims;
create policy business_claims_read on public.business_claims for select to authenticated
  using (claimant_id = (select auth.uid()) or (select public.is_admin()));

-- «هذا المحل لي»: one open claim per claimant and name, 3 a day
create or replace function public.claim_business(p_name text, p_cr text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_cr text := public.normalize_cr(p_cr); v_holder uuid; v_cr_holder uuid;
        v_reason text; v_id uuid; v_who text;
begin
  if v_uid is null then raise exception 'auth' using errcode = '42501'; end if;
  if public.normalize_biz_name(p_name) is null or char_length(btrim(p_name)) < 2 then raise exception 'bad_name'; end if;
  v_holder := public._biz_name_holder(p_name, v_uid);
  if v_cr is not null then
    select id into v_cr_holder from public.profiles where id <> v_uid and commercial_registration = v_cr
       and verification_status <> 'rejected' limit 1;
  end if;
  v_reason := case when v_holder is not null and v_cr_holder is not null then 'both'
                   when v_cr_holder is not null then 'cr' when v_holder is not null then 'name' end;
  if v_reason is null then raise exception 'not_taken' using hint = 'NOT_TAKEN'; end if;
  select id into v_id from public.business_claims
   where claimant_id = v_uid and status = 'open'
     and public.normalize_biz_name(business_name) = public.normalize_biz_name(p_name) limit 1;
  if v_id is not null then return v_id; end if;
  if not public._rate_limit_hit('bizclaim:' || v_uid::text, 3, 86400) then raise exception 'rate' using hint = 'RATE'; end if;
  insert into public.business_claims (claimant_id, business_name, commercial_registration, holder_id, reason, note)
  values (v_uid, left(btrim(p_name), 120), v_cr, coalesce(v_cr_holder, v_holder), v_reason, nullif(left(btrim(coalesce(p_note, '')), 500), ''))
  returning id into v_id;
  select coalesce(nullif(full_name, ''), 'مورّد') into v_who from public.profiles where id = v_uid;
  perform public.notify_admins('مطالبة بملكية منشأة',
    v_who || ' يقول إن «' || left(btrim(p_name), 60) || '»' || coalesce(' (السجل ' || v_cr || ')', '') || ' له، والاسم أو السجل مسجّل بحساب آخر.',
    '/admin/contact?tab=claims');
  return v_id;
end $$;
revoke all on function public.claim_business(text, text, text) from public, anon;
grant execute on function public.claim_business(text, text, text) to authenticated;

-- the admin closes a claim (the account changes themselves are made from the user pages)
create or replace function public.admin_resolve_business_claim(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('open', 'resolved', 'rejected') then raise exception 'bad_status'; end if;
  update public.business_claims set status = p_status,
         admin_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
         resolved_by = case when p_status = 'open' then null else auth.uid() end,
         resolved_at = case when p_status = 'open' then null else now() end
   where id = p_id;
  if not found then raise exception 'not_found'; end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'business_claim_' || p_status, 'business_claim', p_id, jsonb_build_object('note', p_note));
end $$;
revoke all on function public.admin_resolve_business_claim(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_business_claim(uuid, text, text) to authenticated;
