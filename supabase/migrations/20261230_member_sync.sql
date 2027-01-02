-- Beta project only. No browser role can read, write, or claim sync credentials.
begin;
create table public.member_sync (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version uuid not null default gen_random_uuid(),
  sealed text not null,
  endpoint_hash text unique,
  cursor_id text not null,
  checked_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  paused boolean not null default false
);
alter table public.member_sync enable row level security;
revoke all on public.member_sync from public, anon, authenticated;
grant select, insert, update, delete on public.member_sync to service_role;
create index member_sync_due on public.member_sync(due_at) where not paused;
create function public.claim_member_sync() returns setof public.member_sync
language sql security invoker set search_path='' as $$
  update public.member_sync s set due_at=now()+interval '55 seconds', version=gen_random_uuid()
  where s.owner_id in (select owner_id from public.member_sync where not paused and due_at<=now()
    order by due_at limit 10 for update skip locked)
  returning s.*;
$$;
revoke all on function public.claim_member_sync() from public, anon, authenticated;
grant execute on function public.claim_member_sync() to service_role;
commit;
