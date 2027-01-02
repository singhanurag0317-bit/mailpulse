begin;
create table public.member_snoozes (
owner_id uuid references auth.users(id) on delete cascade,
message_id text check (length(message_id) between 1 and 128),
until_at timestamptz not null,
primary key(owner_id,message_id)
);
alter table public.member_snoozes enable row level security;
revoke all on public.member_snoozes from public, anon, authenticated;
grant select, insert, update, delete on public.member_snoozes to authenticated;
create policy own_snoozes on public.member_snoozes for all to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
commit;
