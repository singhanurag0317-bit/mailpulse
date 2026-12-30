-- Beta SQL editor only. Create mailpulse_beta_cron in Vault first. Must match
-- MEMBER_CRON_KEY. For the protected preview, store the dedicated automation
-- secret as mailpulse_beta_vercel in Vault. Require a successful preflight.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  if not exists(select from vault.decrypted_secrets where name='mailpulse_beta_cron' and length(decrypted_secret)>=32)
    then raise exception 'Missing beta scheduler credential'; end if;
  if not exists(select from vault.decrypted_secrets where name='mailpulse_beta_vercel' and length(decrypted_secret)>=16)
    then raise exception 'Missing preview automation credential'; end if;
  if has_table_privilege('anon','net.http_request_queue','select')
    or has_table_privilege('authenticated','net.http_request_queue','select')
    then raise exception 'Unsafe request queue grants'; end if;
end $$;
select cron.schedule('mailpulse-beta-minute','* * * * *',$job$
  select net.http_post(
    url:='https://mailpulse-git-feature-isol-55f2eb-singhanurag0317-bits-projects.vercel.app/api/member/sync',
    headers:=jsonb_build_object('Authorization','Bearer '||(
      select decrypted_secret from vault.decrypted_secrets where name='mailpulse_beta_cron'
    ),'x-vercel-protection-bypass',(
      select decrypted_secret from vault.decrypted_secrets where name='mailpulse_beta_vercel'
    )),body:='{}'::jsonb,timeout_milliseconds:=45000
  ) where exists (select from public.member_sync where not paused and due_at<=now());
$job$);
commit;
