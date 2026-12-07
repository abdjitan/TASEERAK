-- 320 (owner 2026-12-07 review, ops item 1: no error tracking or uptime alert). A free, self-hosted
-- monitor instead of a paid service: GET /api/health calls system_health() (service role only) and
-- answers 503 when the database is unreachable or a scheduled job failed in the last 24 hours;
-- a GitHub Actions schedule (.github/workflows/uptime.yml) calls it every 30 minutes, and GitHub
-- e-mails the owner when that run fails. Client crashes go to system_errors_log via /api/client-error.
create or replace function public.system_health()
returns jsonb language sql stable security definer set search_path = public, cron as $$
  select jsonb_build_object(
    'db', true,
    'cron_failed_24h', (select count(*) from cron.job_run_details d
                         where d.start_time > now() - interval '24 hours' and d.status = 'failed'),
    'failed_jobs', coalesce((select jsonb_agg(distinct j.jobname) from cron.job_run_details d join cron.job j using (jobid)
                              where d.start_time > now() - interval '24 hours' and d.status = 'failed'), '[]'::jsonb),
    'errors_24h', (select count(*) from system_errors_log where created_at > now() - interval '24 hours'),
    'client_errors_24h', (select count(*) from system_errors_log where created_at > now() - interval '24 hours' and context like 'client:%')
  )
$$;
revoke all on function public.system_health() from public, anon, authenticated;
grant execute on function public.system_health() to service_role;
