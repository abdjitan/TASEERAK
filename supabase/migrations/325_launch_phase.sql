-- 325: launch phase switch (owner 2026-12-08: «الفترة الأولى أوقف تسجيل المشترين وافتح للموردين… مع خيار أرجع الوضع كما كان»).
--
-- notify_config.launch_phase:
--   'full'      = today's behaviour (default). Nothing changes anywhere.
--   'suppliers' = supplier-first phase:
--       * Sellers sign up and price as usual.
--       * A buyer can browse and build a request, but SENDING one needs buyer access.
--       * Buyer access is granted to every buyer who existed when the phase was switched on,
--         to anyone who opens an admin invite link (redeem_buyer_invite), and by an admin.
--       * Everyone else joins the buyer waitlist (join_buyer_waitlist, open to visitors).
-- Switching back to 'full' lifts every limit at once.
-- The admin flips the phase with admin_set_launch_phase (admin panel → مفاتيح التشغيل).

alter table public.notify_config add column if not exists launch_phase text not null default 'full';
do $$ begin
  alter table public.notify_config add constraint notify_config_launch_phase_chk check (launch_phase in ('full', 'suppliers'));
exception when duplicate_object then null; end $$;

-- public read: the site and the app show the right home / request page before sign-in
create or replace function public.get_launch_phase()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select launch_phase from notify_config where id = true), 'full')
$$;
revoke all on function public.get_launch_phase() from public;
grant execute on function public.get_launch_phase() to anon, authenticated, service_role;

-- ── buyer access ────────────────────────────────────────────────────────────────────────────────
create table if not exists public.buyer_access (
  buyer_id uuid primary key references public.profiles(id) on delete cascade,
  granted_at timestamptz not null default now(),
  via text not null check (via in ('existing', 'invite', 'admin')),
  invite_token text
);
alter table public.buyer_access enable row level security;
drop policy if exists buyer_access_own on public.buyer_access;
create policy buyer_access_own on public.buyer_access for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());
-- no insert/update/delete policy: written only by the SECURITY DEFINER functions below

create or replace function public.buyer_can_send()
returns boolean language sql stable security definer set search_path = public as $$
  select public.get_launch_phase() = 'full'
      or public.is_admin()
      or exists (select 1 from buyer_access where buyer_id = auth.uid())
$$;
revoke all on function public.buyer_can_send() from public, anon;
grant execute on function public.buyer_can_send() to authenticated;

-- ── invites ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.buyer_invites (
  token text primary key default encode(extensions.gen_random_bytes(9), 'hex'),
  note text,
  max_uses int not null default 25 check (max_uses between 1 and 1000),
  uses int not null default 0,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.buyer_invites enable row level security;
drop policy if exists buyer_invites_admin on public.buyer_invites;
create policy buyer_invites_admin on public.buyer_invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.check_buyer_invite(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from buyer_invites where token = p_token and active and uses < max_uses)
$$;
revoke all on function public.check_buyer_invite(text) from public;
grant execute on function public.check_buyer_invite(text) to anon, authenticated;

create or replace function public.redeem_buyer_invite(p_token text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from buyer_access where buyer_id = v_uid) then return true; end if;
  update buyer_invites set uses = uses + 1
   where token = p_token and active and uses < max_uses;
  if not found then return false; end if;
  insert into buyer_access (buyer_id, via, invite_token) values (v_uid, 'invite', p_token)
  on conflict (buyer_id) do nothing;
  return true;
end $$;
revoke all on function public.redeem_buyer_invite(text) from public, anon;
grant execute on function public.redeem_buyer_invite(text) to authenticated;

create or replace function public.admin_create_buyer_invite(p_note text default null, p_max_uses int default 25)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into buyer_invites (note, max_uses, created_by)
  values (nullif(left(trim(coalesce(p_note, '')), 120), ''), greatest(1, least(coalesce(p_max_uses, 25), 1000)), auth.uid())
  returning token into v_token;
  return v_token;
end $$;
revoke all on function public.admin_create_buyer_invite(text, int) from public, anon;
grant execute on function public.admin_create_buyer_invite(text, int) to authenticated;

-- ── waitlist ────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.buyer_waitlist (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  city text,
  needs text,
  user_id uuid references public.profiles(id) on delete set null,
  contacted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists buyer_waitlist_phone_uq on public.buyer_waitlist (phone);
alter table public.buyer_waitlist enable row level security;
drop policy if exists buyer_waitlist_admin on public.buyer_waitlist;
create policy buyer_waitlist_admin on public.buyer_waitlist for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.join_buyer_waitlist(p_name text, p_phone text, p_city text default null, p_needs text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_name text := left(trim(coalesce(p_name, '')), 80);
  v_ip text;
begin
  -- Saudi mobile: 05xxxxxxxx / 9665xxxxxxxx / 5xxxxxxxx → 05xxxxxxxx
  if v_phone like '9665%' and length(v_phone) = 12 then v_phone := '0' || substr(v_phone, 4);
  elsif v_phone like '5%' and length(v_phone) = 9 then v_phone := '0' || v_phone; end if;
  if v_phone !~ '^05[0-9]{8}$' then raise exception 'رقم الجوال غير صحيح: اكتبه بصيغة 05xxxxxxxx.' using hint = 'WAITLIST_PHONE'; end if;
  if length(v_name) < 2 then raise exception 'اكتب اسمك.' using hint = 'WAITLIST_NAME'; end if;
  begin
    v_ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then v_ip := ''; end;
  if not public._rate_limit_hit('waitlist:' || coalesce(nullif(trim(v_ip), ''), 'noip'), 5, 3600) then
    raise exception 'محاولات كثيرة، حاول لاحقاً.' using hint = 'RATE_LIMIT';
  end if;
  insert into buyer_waitlist (name, phone, city, needs, user_id)
  values (v_name, v_phone, nullif(left(trim(coalesce(p_city, '')), 60), ''), nullif(left(trim(coalesce(p_needs, '')), 500), ''), auth.uid())
  on conflict (phone) do update set
    name = excluded.name,
    city = coalesce(excluded.city, buyer_waitlist.city),
    needs = coalesce(excluded.needs, buyer_waitlist.needs),
    user_id = coalesce(excluded.user_id, buyer_waitlist.user_id);
  return true;
end $$;
revoke all on function public.join_buyer_waitlist(text, text, text, text) from public;
grant execute on function public.join_buyer_waitlist(text, text, text, text) to anon, authenticated;

-- ── the switch ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_set_launch_phase(p_phase text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_phase not in ('full', 'suppliers') then raise exception 'bad phase'; end if;
  if p_phase = 'suppliers' then
    -- every buyer who could send requests until now keeps that right
    insert into buyer_access (buyer_id, via)
    select id, 'existing' from profiles where role = 'contractor'
    on conflict (buyer_id) do nothing;
  end if;
  update notify_config set launch_phase = p_phase where id = true;
  return p_phase;
end $$;
revoke all on function public.admin_set_launch_phase(text) from public, anon;
grant execute on function public.admin_set_launch_phase(text) to authenticated;

create or replace function public.admin_grant_buyer_access(p_buyer uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into buyer_access (buyer_id, via) values (p_buyer, 'admin') on conflict (buyer_id) do nothing;
  return true;
end $$;
revoke all on function public.admin_grant_buyer_access(uuid) from public, anon;
grant execute on function public.admin_grant_buyer_access(uuid) to authenticated;

-- ── enforcement: a new request needs buyer access in the supplier phase ─────────────────────────
create or replace function public.rfqs_require_buyer_access()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then return new; end if;
  if public.get_launch_phase() = 'suppliers'
     and not public.is_admin()
     and not exists (select 1 from buyer_access where buyer_id = new.contractor_id) then
    raise exception 'buyer_waitlist: نستقبل الطلبات حالياً من المشترين المدعوّين فقط. انضم إلى قائمة الانتظار وسنبلغك فور الافتتاح.' using hint = 'BUYER_WAITLIST';
  end if;
  return new;
end $$;
drop trigger if exists a1_rfqs_buyer_access on public.rfqs;
create trigger a1_rfqs_buyer_access before insert on public.rfqs
  for each row execute function public.rfqs_require_buyer_access();
