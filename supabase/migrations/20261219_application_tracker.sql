-- Optional additive single-owner tracker migration. Apply in a staging project first.
-- Does not read or change email content. Authenticated access is through the existing
-- owner-gated server API; no browser or anonymous DB access.
begin;
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  company text not null check (char_length(trim(company)) between 1 and 120),
  role text not null check (char_length(trim(role)) between 1 and 160),
  status text not null check (status in ('Applied','Application received','Shortlisted','Assessment','Interview','Offer','Accepted','Rejected','Withdrawn','Delivery failed','Follow-up needed')),
  source_thread_id uuid unique references public.email_threads(id) on delete set null,
  evidence text check (char_length(evidence) <= 160),
  notes text not null default '' check (char_length(notes) <= 2000),
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.applications enable row level security;
revoke all on public.applications from anon, authenticated;
grant select, insert, update, delete on public.applications to service_role;

-- DB-owned audit history is atomic with a status change. It is never accepted from the client.
create or replace function public.track_application_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  if tg_op = 'INSERT' then
    new.history = jsonb_build_array(jsonb_build_object('status', new.status, 'at', new.updated_at));
  else
    new.history = old.history;
    if new.status is distinct from old.status then
      new.history = old.history || jsonb_build_array(jsonb_build_object('status', new.status, 'at', new.updated_at));
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists applications_history on public.applications;
create trigger applications_history before insert or update on public.applications
for each row execute function public.track_application_status();
create index if not exists applications_updated on public.applications(updated_at desc);
commit;
