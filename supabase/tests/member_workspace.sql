-- Disposable PostgreSQL database only. Simulate Supabase's verified identity.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
insert into auth.users values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
\ir ../migrations/20261230_member_workspace.sql
\ir ../migrations/20270102_member_priority_rules.sql
\ir ../migrations/20270102_member_snoozes.sql
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
insert into public.member_priority_rules values(auth.uid(),'[]');
insert into public.member_snoozes values(auth.uid(),'m1',now());
insert into public.member_applications(company, role, status) values ('First','Engineer','Applied');
insert into public.member_reminders(title, due_at) values ('Private', now());
update public.member_applications set status='Interview';
do $$ begin
  if (select count(*) from public.member_applications where jsonb_array_length(history)=2) <> 1
     or (select count(*) from public.member_reminders) <> 1 then raise exception 'Owner access failed'; end if;
end $$;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select from public.member_priority_rules) or exists(select from public.member_snoozes)
    then raise exception 'Cross-member mail preference read'; end if;
  update public.member_priority_rules set rules='[]';
  if found then raise exception 'Cross-member rule update'; end if;
  delete from public.member_snoozes;
  if found then raise exception 'Cross-member snooze delete'; end if;
  if exists(select from public.member_reminders) or exists(select from public.member_applications)
    then raise exception 'Cross-user read'; end if;
  update public.member_applications set status='Rejected';
  if found then raise exception 'Cross-user edit'; end if;
  update public.member_reminders set completed=true;
  if found then raise exception 'Cross-user toggle'; end if;
  delete from public.member_reminders;
  if found then raise exception 'Cross-user reminder delete'; end if;
  delete from public.member_applications;
  if found then raise exception 'Cross-user application delete'; end if;
  begin
    insert into public.member_reminders(owner_id,title,due_at)
      values ('00000000-0000-4000-8000-000000000001','Invalid',now());
    raise exception 'Foreign reminder accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.member_applications(owner_id,company,role,status)
      values ('00000000-0000-4000-8000-000000000001','Invalid','Role','Applied');
    raise exception 'Foreign application accepted';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.member_reminders(title,due_at) values ('Second', now());
insert into public.member_applications(company,role,status) values ('Second','Dev','Interview');
set local role anon;
do $$ begin
  begin perform * from public.member_applications; raise exception 'Anonymous tracker access';
  exception when insufficient_privilege then null; end;
  begin perform * from public.member_reminders; raise exception 'Anonymous reminder access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from auth.users where id='00000000-0000-4000-8000-000000000002';
do $$ begin
  if (select count(*) from public.member_applications) <> 1 or
     (select count(*) from public.member_reminders) <> 1 then raise exception 'User removal failed'; end if;
end $$;
rollback;

reset role;
create role service_role nologin bypassrls;
\ir ../migrations/20261230_member_sync.sql
set role service_role;
insert into public.member_sync(owner_id,sealed,cursor_id)
values('00000000-0000-4000-8000-000000000001','fixture','1');
do $$ begin
  if (select count(*) from public.claim_member_sync())<>1 then raise exception 'Claim failed'; end if;
  if exists(select from public.claim_member_sync()) then raise exception 'Double claim'; end if;
end $$;
reset role;
do $$ begin
  if has_table_privilege('authenticated','public.member_sync','select,insert,update,delete')
    or has_table_privilege('anon','public.member_sync','select,insert,update,delete')
    or has_function_privilege('authenticated','public.claim_member_sync()','execute')
    or has_function_privilege('anon','public.claim_member_sync()','execute')
    then raise exception 'Browser role has access to sync'; end if;
end $$;
