begin;
create table public.member_priority_rules (
owner_id uuid primary key references auth.users(id) on delete cascade,
rules jsonb not null check (jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=200 and octet_length(rules::text)<=131072)
);
alter table public.member_priority_rules enable row level security;
revoke all on public.member_priority_rules from public, anon, authenticated;
grant select, insert, update on public.member_priority_rules to authenticated;
create policy own_rules on public.member_priority_rules for all to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
commit;
