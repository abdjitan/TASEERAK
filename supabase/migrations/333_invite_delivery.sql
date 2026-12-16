-- 333: record WhatsApp delivery for supplier invites (Meta status webhooks: delivered / read / failed + error code).
-- Until now only phone checks were tracked, so an invite Meta accepted but never delivered looked "sent".
alter table public.invite_sends add column if not exists delivery text;
alter table public.invite_sends add column if not exists delivery_error text;
alter table public.invite_sends add column if not exists delivery_at timestamptz;
