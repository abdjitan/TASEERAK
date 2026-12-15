-- 328: a new request reaches the seller on WhatsApp at once, at any hour (owner 2026-12-15:
-- «أي طلب بينبعت بأي وقت على طول إيميل ورسالة واتساب للمورد»).
--  * new_rfq: no waiting time and no night hold; it is sent the moment the notification is created
--    (an AFTER INSERT trigger calls the notify function, like trg_deliver_notification does).
--  * Other kinds (offers, award, messages) keep the wait-if-unread and the 23:00–07:00 hold.
update public.notify_config set wa_delay = coalesce(wa_delay, '{}'::jsonb) || '{"new_rfq": 0}'::jsonb where id = true;

create or replace function public.notifications_send_wa_now()
returns trigger language plpgsql security definer set search_path = public as $$
declare cfg record;
begin
  if new.wa_status = 'pending' and new.type::text = 'new_rfq' then
    select function_url, notify_secret, whatsapp_enabled into cfg from notify_config where id = true;
    if cfg.function_url is not null and cfg.whatsapp_enabled then
      update notifications set wa_status = 'queued' where id = new.id;
      perform net.http_post(
        url := cfg.function_url,
        body := jsonb_build_object('notification_id', new.id, 'channel', 'whatsapp'),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', cfg.notify_secret)
      );
    end if;
  end if;
  return null;
exception when others then
  -- never block the request itself; the 5-minute queue picks it up
  begin insert into system_errors_log(context, message) values ('notifications_send_wa_now', left(sqlerrm, 500));
  exception when others then null; end;
  return null;
end $$;
revoke all on function public.notifications_send_wa_now() from public, anon, authenticated;

drop trigger if exists trg_notifications_send_wa_now on public.notifications;
create trigger trg_notifications_send_wa_now after insert on public.notifications
  for each row when (new.wa_status = 'pending' and new.type::text = 'new_rfq')
  execute function public.notifications_send_wa_now();

-- the queue (fallback): new_rfq is never held at night
create or replace function public.process_whatsapp_queue()
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare cfg record; r record; n int := 0; h int; v_night boolean;
begin
  select function_url, notify_secret, whatsapp_enabled, wa_delay, wa_quiet_start, wa_quiet_end
    into cfg from notify_config where id = true;
  if cfg.function_url is null or not cfg.whatsapp_enabled then return 0; end if;

  -- old or already-read ones are dropped
  update notifications set wa_status = 'skipped'
   where wa_status = 'pending' and (is_read or created_at < now() - interval '24 hours');

  h := extract(hour from (now() at time zone 'Asia/Riyadh'))::int;
  v_night := (cfg.wa_quiet_start > cfg.wa_quiet_end and (h >= cfg.wa_quiet_start or h < cfg.wa_quiet_end))
     or (cfg.wa_quiet_start < cfg.wa_quiet_end and h >= cfg.wa_quiet_start and h < cfg.wa_quiet_end);

  for r in
    select id from notifications
     where wa_status = 'pending'
       and created_at <= now() - make_interval(mins => coalesce((cfg.wa_delay->>type::text)::int, 60))
       and (not v_night or type::text = 'new_rfq')  -- night: only new requests go out
     order by created_at
     limit 100
  loop
    update notifications set wa_status = 'queued' where id = r.id;
    perform net.http_post(
      url := cfg.function_url,
      body := jsonb_build_object('notification_id', r.id, 'channel', 'whatsapp'),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', cfg.notify_secret)
    );
    n := n + 1;
  end loop;
  return n;
exception when others then
  begin insert into system_errors_log(context, message) values ('process_whatsapp_queue', left(sqlerrm, 500));
  exception when others then null; end;
  return n;
end $function$;
