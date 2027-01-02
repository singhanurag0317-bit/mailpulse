begin;
create schema if not exists mp_private;
revoke all on schema mp_private from public,anon,authenticated;
create table mp_private.gmail_links(
 owner_id uuid references auth.users(id) on delete cascade,
 address text not null,
 secret_id uuid not null unique,
 primary key(owner_id,address)
);
alter table mp_private.gmail_links enable row level security;
create function mp_private.clear_link() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from vault.secrets where id=old.secret_id;
 return old;
end $$;
create trigger clear_gmail_secret after delete on mp_private.gmail_links for each row execute function mp_private.clear_link();
create function public.mp_mailbox(uid uuid, op text, addr text default '', credential text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 if op='list' then
  return coalesce((select jsonb_agg(address order by address) from mp_private.gmail_links where owner_id=uid),'[]'::jsonb);
 end if;
 if op='get' then
  return (select to_jsonb(s.decrypted_secret) from mp_private.gmail_links m join vault.decrypted_secrets s on s.id=m.secret_id where m.owner_id=uid and m.address=addr);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 if op='remove' then
  delete from mp_private.gmail_links where owner_id=uid and address=addr;
  return 'true'::jsonb;
 end if;
 if op<>'save' or credential is null or length(credential)<8 or length(addr)<3 then raise exception 'Invalid operation'; end if;
 select secret_id into sid from mp_private.gmail_links where owner_id=uid and address=addr;
 if sid is null then
  if (select count(*) from mp_private.gmail_links where owner_id=uid)>=6 then return 'false'::jsonb; end if;
  select vault.create_secret(credential) into sid;
  insert into mp_private.gmail_links values(uid,addr,sid);
 else
  perform vault.update_secret(sid,credential);
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function public.mp_mailbox(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mp_mailbox(uuid,text,text,text) to service_role;
commit;
