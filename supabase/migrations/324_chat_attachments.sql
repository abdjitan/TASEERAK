-- 324 (owner 2026-12-07 review, week 2 item 7): files in the internal chat.
-- * send_message_file: a party sends a file already uploaded to the private 'licenses' bucket at
--   <uid>/chat/<conversation>/<name>. Only after an offer is chosen (contact details open at the same
--   time; before that the request's own attachments carry the specs, and the 20-message pre-award cap stays).
-- * can_access_shared_file: the two parties of the conversation can open it through /api/file.

create or replace function public.send_message_file(p_conversation_id uuid, p_path text, p_name text, p_caption text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_c record; v_other uuid; v_id uuid; v_name text; v_text text; v_sender_name text;
begin
  select * into v_c from conversations where id = p_conversation_id;
  if v_c.id is null then raise exception 'Conversation not found'; end if;
  if auth.uid() is distinct from v_c.contractor_id and auth.uid() is distinct from v_c.supplier_id then raise exception 'Not authorized'; end if;
  perform public.require_verified_phone();
  v_other := case when auth.uid() = v_c.contractor_id then v_c.supplier_id else v_c.contractor_id end;
  if public.is_blocked_between(auth.uid(), v_other) then
    raise exception 'لا يمكن إرسال الرسالة: المحادثة محظورة.';
  end if;
  if not exists (select 1 from offers o where o.rfq_id = v_c.rfq_id and o.supplier_id = v_c.supplier_id and o.status = 'accepted') then
    raise exception 'chat_files_after_award: يمكن إرسال الملفات بعد اختيار العرض.';
  end if;
  if p_path is null or p_path like '%..%' or p_path not like auth.uid()::text || '/chat/' || p_conversation_id::text || '/%' then
    raise exception 'Bad file path';
  end if;
  if not exists (select 1 from storage.objects so where so.bucket_id = 'licenses' and so.name = p_path) then
    raise exception 'File not found';
  end if;
  v_name := left(coalesce(nullif(btrim(p_name), ''), 'مرفق'), 120);
  v_text := coalesce(nullif(left(btrim(coalesce(p_caption, '')), 500), ''), v_name);
  insert into messages (conversation_id, sender_id, type, body, content, file_url)
  values (p_conversation_id, auth.uid(), 'file', v_text, v_name, p_path) returning id into v_id;
  update conversations set last_message = left('مرفق: ' || v_name, 140), last_message_at = now() where id = p_conversation_id;
  select coalesce(nullif(btrim(company_name_ar), ''), nullif(btrim(full_name), '')) into v_sender_name from profiles where id = auth.uid();
  v_sender_name := coalesce(v_sender_name, case when auth.uid() = v_c.contractor_id then 'المشتري' else 'المورد' end);
  begin
    insert into notifications (user_id, type, title, body, data)
    values (v_other, 'new_message', 'رسالة جديدة من ' || v_sender_name, left('مرفق: ' || v_name, 80),
            jsonb_build_object('url', '/messages?c=' || p_conversation_id::text, 'conversation_id', p_conversation_id));
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('send_message_file.notify', left(sqlerrm, 500), v_other); exception when others then null; end;
  end;
  return v_id;
end $$;
revoke all on function public.send_message_file(uuid, text, text, text) from public, anon;
grant execute on function public.send_message_file(uuid, text, text, text) to authenticated;

CREATE OR REPLACE FUNCTION public.can_access_shared_file(p_path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_act uuid := public.acting_uid(); v_owner uuid; v_owner_co uuid;
        v_served text[]; v_is_supplier boolean;
begin
  if v_uid is null then return false; end if;
  if length(coalesce(p_path,'')) < 20 then return false; end if;
  if p_path like '%..%' then return false; end if;
  if public.is_admin() then return true; end if;
  -- 324: a file sent in a conversation is readable by its two parties
  if p_path like '%/chat/%' and exists (
    select 1 from messages m join conversations c on c.id = m.conversation_id
     where m.file_url = p_path and (c.contractor_id = v_uid or c.supplier_id = v_uid)
  ) then return true; end if;
  begin
    if p_path like 'material-requests/%' then
      v_owner := split_part(p_path, '/', 2)::uuid;
    else
      v_owner := split_part(p_path, '/', 1)::uuid;
    end if;
  exception when others then return false; end;
  if v_owner is null then return false; end if;
  if v_owner = v_uid then return true; end if;
  select employer_id into v_owner_co from profiles where id = v_owner;
  if exists (
    select 1 from offers o join rfqs r on r.id = o.rfq_id
    where o.supplier_id in (v_owner, v_owner_co)
      and (r.contractor_id = v_uid or o.supplier_id = v_act)
      and (position(p_path in coalesce(o.attachment_url,'')) > 0
        or position(p_path in coalesce(o.item_prices::text,'')) > 0
        or position(p_path in coalesce(o.supplier_invoice_url,'')) > 0)
  ) then return true; end if;
  select (role = 'supplier') into v_is_supplier from profiles where id = v_uid;
  if not coalesce(v_is_supplier, false) then return false; end if;
  v_served := public.served_regions(v_act);
  if exists (
    select 1 from rfqs r
    where r.contractor_id = v_owner
      and (position(p_path in coalesce(r.items::text,'')) > 0
        or position(p_path in coalesce(r.notes,'')) > 0)
      and (
        exists (select 1 from offers o2 where o2.rfq_id = r.id and o2.supplier_id = v_act)
        or (
          r.status = 'open'
          and (coalesce(r.nearby_only,false) = false or cardinality(v_served) = 0 or r.region = any(v_served))
          and (r.target_regions is null or cardinality(r.target_regions) = 0 or v_served && r.target_regions)
        )
      )
  ) then return true; end if;
  return false;
end; $function$;
