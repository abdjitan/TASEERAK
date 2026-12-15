-- 329: the admin's reply to a «تواصل معنا» message is kept with it (owner 2026-12-15: «شو الخطة للرد؟»).
-- /admin/contact sends it by WhatsApp (wa.me from the admin's phone), by email (Resend, /api/admin/contact-reply)
-- and, for a registered sender, as an in-app notification.
alter table public.contact_messages
  add column if not exists reply text check (reply is null or char_length(reply) <= 2000),
  add column if not exists replied_via text[] check (replied_via is null or replied_via <@ array['whatsapp','email','app']::text[]);
