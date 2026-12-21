-- MailPulse production only. Pause with select cron.unschedule('mailpulse-sync-minute');
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
revoke usage on schema net from public, anon, authenticated;
create table if not exists public.mailpulse_sync_ticks (
  ticket uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '55 seconds',
  reconcile boolean not null
);
alter table public.mailpulse_sync_ticks enable row level security;
revoke all on public.mailpulse_sync_ticks from public, anon, authenticated;
grant select, delete on public.mailpulse_sync_ticks to service_role;
select cron.schedule('mailpulse-sync-minute','* * * * *', $job$
  delete from public.mailpulse_sync_ticks where expires_at <= now();
  with issued as (
    insert into public.mailpulse_sync_ticks(reconcile)
    select extract(minute from now())::int % 15 = 0
    where exists (select 1 from public.email_accounts)
    returning ticket
  )
  select net.http_post(
    url := 'https://mailpulse-omega.vercel.app/api/sync/tick',
    headers := jsonb_build_object('Content-Type','application/json','x-mailpulse-tick',ticket::text),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) from issued;
$job$);
commit;
