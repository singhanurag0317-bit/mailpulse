-- =============================================================================
-- MailPulse — Free-Tier Supabase Postgres Schema
-- Designed to stay well under Supabase's 500 MB Free limit by caching only
-- thread metadata, snippets, priority scores, and extracted events. Full email
-- bodies & attachments are fetched on-demand from the Gmail API.
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Connected Gmail / Google Workspace accounts (single user, 2-5+ accounts)
create table if not exists public.email_accounts (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  label text not null,
  color text not null default '#22d3ee',
  provider text not null default 'gmail' check (provider = 'gmail'),
  -- AES-256-GCM encrypted string: iv:authTag:ciphertext (base64)
  encrypted_refresh_token text not null,
  history_id text,
  sync_history_id text,
  watch_expiration timestamptz,
  last_synced_at timestamptz,
  sync_status text not null default 'ok' check (sync_status in ('ok', 'syncing', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Cached Gmail threads (metadata only — no heavy HTML bodies)
create table if not exists public.email_threads (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  gmail_thread_id text not null,
  subject text not null default '(No subject)',
  snippet text not null default '',
  from_name text not null default '',
  from_email text not null default '',
  to_addresses jsonb not null default '[]'::jsonb,
  last_message_at timestamptz not null,
  message_count integer not null default 1,
  is_unread boolean not null default true,
  is_starred boolean not null default false,
  is_gmail_important boolean not null default false,
  is_archived boolean not null default false,
  is_trashed boolean not null default false,
  snoozed_until timestamptz,
  labels jsonb not null default '[]'::jsonb,
  priority_score integer not null default 0 check (priority_score between 0 and 100),
  priority_tier text not null default 'NORMAL' check (priority_tier in ('P1', 'P2', 'NORMAL')),
  category text not null default 'GENERAL',
  priority_reasons jsonb not null default '[]'::jsonb,
  has_attachments boolean not null default false,
  attachments jsonb not null default '[]'::jsonb,
  extracted_events jsonb not null default '[]'::jsonb,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, gmail_thread_id)
);

create index if not exists idx_threads_inbox
  on public.email_threads (is_trashed, is_archived, last_message_at desc);

create index if not exists idx_threads_priority
  on public.email_threads (priority_tier, priority_score desc, last_message_at desc)
  where is_trashed = false;

create index if not exists idx_threads_account
  on public.email_threads (account_id, last_message_at desc);

create index if not exists idx_threads_snoozed
  on public.email_threads (snoozed_until)
  where snoozed_until is not null;

-- Full-text search index across subject, sender, and snippet
create index if not exists idx_threads_fts
  on public.email_threads using gin (
    to_tsvector('english', coalesce(subject, '') || ' ' || coalesce(from_name, '') || ' ' || coalesce(from_email, '') || ' ' || coalesce(snippet, ''))
  );

-- 3. Rule-based priority engine config (VIP senders, domains, keywords)
create table if not exists public.priority_rules (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('vip_sender', 'vip_domain', 'keyword')),
  pattern text not null,
  label text not null,
  category text not null default 'WORK',
  weight integer not null default 25 check (weight between -100 and 100),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Seed sensible defaults for Jobs/Interviews & Work/Clients
insert into public.priority_rules (type, pattern, label, category, weight, enabled)
values
  ('keyword', 'interview|shortlist|technical round|coding round|offer letter|final round|hiring manager', 'Interview / Offer', 'INTERVIEW', 42, true),
  ('keyword', 'application|assessment|hackerrank|codility|take-home|recruiter|talent acquisition|job opportunity|role at', 'Job Application', 'JOB', 28, true),
  ('keyword', 'urgent|asap|action required|deadline|due today|by eod|blocker|production|incident|escalation|approval needed', 'Urgent Work', 'WORK', 30, true),
  ('keyword', 'client|proposal|contract|statement of work|deliverable|sign-off|milestone|invoice attached|feedback on', 'Client / Manager', 'CLIENT', 24, true),
  ('keyword', 'meet.google.com|zoom.us|teams.microsoft.com|calendar invite|reschedule|confirmed for', 'Meeting Link', 'WORK', 20, true)
on conflict do nothing;

-- 4. In-app reminders / extracted deadlines
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid references public.email_threads(id) on delete set null,
  account_email text,
  title text not null,
  due_at timestamptz not null,
  meeting_url text,
  calendar_url text,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_reminders_due
  on public.reminders (completed, due_at asc);

-- 5. Registered Android FCM / Web Push tokens
create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android', 'web')),
  token text unique not null,
  label text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- 6. Automatically keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_email_accounts_updated on public.email_accounts;
create trigger trg_email_accounts_updated
  before update on public.email_accounts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_email_threads_updated on public.email_threads;
create trigger trg_email_threads_updated
  before update on public.email_threads
  for each row execute function public.set_updated_at();

-- 7. Row Level Security — locked down!
-- Server-side Next.js API routes use SUPABASE_SERVICE_ROLE_KEY, bypassing RLS.
-- Direct anon access is denied by default so nobody can read your emails publicly.
alter table public.email_accounts enable row level security;
alter table public.email_threads enable row level security;
alter table public.priority_rules enable row level security;
alter table public.reminders enable row level security;
alter table public.push_devices enable row level security;
