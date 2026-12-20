-- Opt-in scheduled notifications. One durable claim per reminder or digest day.
-- A claimed/uncertain job is not automatically retried: a provider may have
-- accepted the message before a request timed out. No message contents stored.
create table if not exists public.mailpulse_job_runs (
  job_key text primary key check (length(job_key) between 1 and 100),
  kind text not null check (kind in ('reminder', 'digest')),
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'skipped', 'uncertain')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
alter table public.mailpulse_job_runs enable row level security;
revoke all on public.mailpulse_job_runs from anon, authenticated;
grant select, insert, update on public.mailpulse_job_runs to service_role;

-- Only currently due, not-yet-claimed reminders from the last 24 hours.
-- Avoid starving new jobs behind already processed rows in a bounded batch.
create or replace function public.mailpulse_due_reminder_jobs(batch_size integer default 20)
returns table (id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id
  from public.reminders r
  where r.completed = false
    and r.due_at <= now()
    and r.due_at >= now() - interval '24 hours'
    and not exists (
      select 1 from public.mailpulse_job_runs j
      where j.job_key = 'reminder:' || r.id::text
    )
  order by r.due_at, r.id
  limit greatest(1, least(coalesce(batch_size, 20), 100));
$$;
revoke all on function public.mailpulse_due_reminder_jobs(integer) from public, anon, authenticated;
grant execute on function public.mailpulse_due_reminder_jobs(integer) to service_role;
