-- 331: questions the in-app assistant cannot answer are handed to the team (owner 2026-12-15).
-- The assistant files them in contact_messages with topic 'assistant'. The cloud operations
-- monitor answers them every 2 hours and escalates to the admin only what it cannot answer,
-- so these rows do not alert the admins on arrival.
alter table public.contact_messages drop constraint if exists contact_messages_topic_check;
alter table public.contact_messages add constraint contact_messages_topic_check
  check (topic is null or topic = any (array['question','problem','partnership','other','assistant']));

create or replace function public.alert_admins_contact_message()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.topic = 'assistant' then return new; end if;
  perform public.notify_admins('رسالة تواصل جديدة',
    left(btrim(new.name), 60) || ' (' || left(btrim(new.contact), 60) || '): ' || left(btrim(new.body), 150),
    '/admin/contact');
  return new;
end $function$;
