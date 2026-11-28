-- 306: public «تواصل معنا» form (owner 2026-11-28). The WhatsApp contact lines are gone from the public
-- site; anyone (visitor or signed-in user) writes a message at /contact, POST /api/contact stores it with
-- the service role (no anon/authenticated insert), and the admins get an alert (in-app + email through
-- notify's admin_alert, migration 225). Admins read and answer them at /admin/contact.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  contact text not null check (char_length(btrim(contact)) between 5 and 200),
  topic text null check (topic is null or topic in ('question', 'problem', 'partnership', 'other')),
  body text not null check (char_length(btrim(body)) between 10 and 2000),
  ip_hash text null,
  status text not null default 'new' check (status in ('new', 'answered')),
  admin_note text null check (admin_note is null or char_length(admin_note) <= 1000),
  answered_at timestamptz null,
  answered_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists contact_messages_status_created_idx on public.contact_messages (status, created_at desc);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_user_id_idx on public.contact_messages (user_id);
create index if not exists contact_messages_answered_by_idx on public.contact_messages (answered_by);

alter table public.contact_messages enable row level security;

revoke all on public.contact_messages from anon, authenticated;
grant select, update on public.contact_messages to authenticated;   -- RLS below limits both to admins

drop policy if exists contact_messages_admin_select on public.contact_messages;
create policy contact_messages_admin_select on public.contact_messages
  for select to authenticated using ((select public.is_admin()));

drop policy if exists contact_messages_admin_update on public.contact_messages;
create policy contact_messages_admin_update on public.contact_messages
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- only status / admin_note may change from the admin page; answered_at/by are stamped here
create or replace function public.contact_messages_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    new.id := old.id; new.user_id := old.user_id; new.name := old.name; new.contact := old.contact;
    new.topic := old.topic; new.body := old.body; new.ip_hash := old.ip_hash; new.created_at := old.created_at;
  end if;
  new.admin_note := nullif(left(btrim(coalesce(new.admin_note, '')), 1000), '');
  if new.status = 'answered' and old.status is distinct from 'answered' then
    new.answered_at := now(); new.answered_by := auth.uid();
  elsif new.status = 'new' then
    new.answered_at := null; new.answered_by := null;
  else
    new.answered_at := old.answered_at; new.answered_by := old.answered_by;
  end if;
  return new;
end $$;
revoke all on function public.contact_messages_guard() from public, anon, authenticated;
drop trigger if exists contact_messages_guard on public.contact_messages;
create trigger contact_messages_guard before update on public.contact_messages
  for each row execute function public.contact_messages_guard();

-- alert the admins on every new message
create or replace function public.alert_admins_contact_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_admins('رسالة تواصل جديدة',
    left(btrim(new.name), 60) || ' (' || left(btrim(new.contact), 60) || '): ' || left(btrim(new.body), 150),
    '/admin/contact');
  return new;
end $$;
revoke all on function public.alert_admins_contact_message() from public, anon, authenticated;
drop trigger if exists zz_alert_admins_contact on public.contact_messages;
create trigger zz_alert_admins_contact after insert on public.contact_messages
  for each row execute function public.alert_admins_contact_message();
