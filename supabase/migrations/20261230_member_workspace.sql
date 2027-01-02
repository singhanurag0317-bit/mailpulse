-- Staging first. No changes to the owner tables or existing OAuth credentials.
begin;
create table public.member_applications (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  company text not null check (length(trim(company)) between 1 and 120),
  role text not null check (length(trim(role)) between 1 and 160),
  status text not null check (status in ('Applied','Application received','Shortlisted','Assessment','Interview','Offer','Accepted','Rejected','Withdrawn','Delivery failed','Follow-up needed')),
  notes text not null default '' check (length(notes) <= 2000),
  history jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);
create index member_application_page on public.member_applications(owner_id, updated_at desc, id);
create function public.member_status_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = clock_timestamp();
  if tg_op = 'INSERT' then
    new.history = jsonb_build_array(jsonb_build_object('status',new.status,'at',new.updated_at));
  elsif new.status is distinct from old.status then
    new.history = old.history || jsonb_build_array(jsonb_build_object('status',new.status,'at',new.updated_at));
  end if;
  return new;
end $$;
revoke all on function public.member_status_history() from public, anon, authenticated;
create trigger member_history before insert or update on public.member_applications
for each row execute function public.member_status_history();

create table public.member_reminders (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 160),
  due_at timestamptz not null check (isfinite(due_at)),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (owner_id, id)
);
create index member_due on public.member_reminders(owner_id, due_at, id);

alter table public.member_reminders enable row level security;
alter table public.member_applications enable row level security;
alter table public.member_reminders force row level security;
alter table public.member_applications force row level security;
revoke all on public.member_reminders, public.member_applications from public, anon, authenticated;
grant select, delete on public.member_reminders, public.member_applications to authenticated;
grant insert (owner_id,company,role,status,notes), update (company,role,status,notes)
  on public.member_applications to authenticated;
grant insert (owner_id,title,due_at), update (completed) on public.member_reminders to authenticated;
create policy own_tracker on public.member_applications for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_reminders on public.member_reminders for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
commit;
