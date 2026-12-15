-- 330: memory for the cloud operations monitor (owner 2026-12-15: «بدي اتكون متذكرة»).
-- Each run of the scheduled cloud task reads the standing instructions and the recent runs,
-- then appends a short summary of what it saw and did. Admin-only; the task reaches it
-- through the Supabase connector (service level).
create table if not exists public.ops_journal (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('run','note','instruction')),
  body text not null check (char_length(body) <= 4000),
  data jsonb not null default '{}'::jsonb
);
create index if not exists ops_journal_kind_created on public.ops_journal (kind, created_at desc);

alter table public.ops_journal enable row level security;
drop policy if exists ops_journal_admin on public.ops_journal;
create policy ops_journal_admin on public.ops_journal
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.ops_journal from anon;

insert into public.ops_journal (kind, body) values
('instruction', 'Standing rules: reply in Modern Standard Arabic, sign as the Taseerak team, never write a team member''s personal name. Test messages (e.g. "Test 123") and messages that already carry an admin note are not answered. Supplier outreach is never sent without the owner''s explicit go-ahead.');
