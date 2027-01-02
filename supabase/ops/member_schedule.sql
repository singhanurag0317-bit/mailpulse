-- MailPulse Beta only. Use a direct HTTPS request, never the shared pg_net queue.
begin;
create extension if not exists pg_cron;
create extension if not exists http with schema extensions;
create schema if not exists mp_scheduler;
revoke all on schema mp_scheduler from public,anon,authenticated;
create or replace function mp_scheduler.check_mail(probe boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  auth_key text;
  preview_key text;
  result extensions.http_response;
  target text:='https://mailpulse-git-feature-isol-55f2eb-singhanurag0317-bits-projects.vercel.app/api/member/sync';
begin
  if not probe and not exists(select from public.member_sync where not paused and due_at<=now()) then
    return '{"idle":true}'::jsonb;
  end if;
  select decrypted_secret into strict auth_key from vault.decrypted_secrets where name='mailpulse_beta_cron';
  select decrypted_secret into strict preview_key from vault.decrypted_secrets where name='mailpulse_beta_vercel';
  if probe then target:=target||'?action=preflight'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','45000');
  result:=extensions.http(('POST',target,array[
    extensions.http_header('Authorization','Bearer '||auth_key),
    extensions.http_header('x-vercel-protection-bypass',preview_key)
  ],'application/json','{}')::extensions.http_request);
  if result.status is distinct from 200 then raise exception 'Beta check HTTP %',result.status; end if;
  if probe then
    return jsonb_build_object('database',result.content::jsonb->'database','notifications',result.content::jsonb->'notifications','google',result.content::jsonb->'google');
  end if;
  if (result.content::jsonb->>'failed')::int is distinct from 0 then raise exception 'Mailbox check failed'; end if;
  return jsonb_build_object('checked',result.content::jsonb->'checked');
end $$;
revoke all on function mp_scheduler.check_mail(boolean) from public,anon,authenticated;
commit;

-- Only enable scheduling after a successful preflight.
do $$ begin
  if mp_scheduler.check_mail(true) is distinct from '{"database":true,"notifications":true,"google":true}'::jsonb then
    raise exception 'Incomplete beta setup';
  end if;
  perform cron.schedule('mailpulse-beta-minute','* * * * *','select mp_scheduler.check_mail(false)');
end $$;
