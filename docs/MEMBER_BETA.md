# Member beta

The optional /beta route uses its own Supabase Auth project. It offers manual application tracking and in-app reminders. Optional read-only Gmail access is described below. No notification token, job runner, owner API or shared access key is used.

## Staging

1. Create an empty staging Supabase project with the Data API enabled. Disable automatic grants to new tables. Run only supabase/migrations/20261230_member_workspace.sql on that project. Never run the disposable test bootstrap on Supabase.
2. Configure Google Auth for basic profile and email only. Use a dedicated sign-in client with the callback supplied by Supabase. Allow the exact staging origin plus /beta as the post-login redirect. Disable anonymous sign-ins.
3. Set MAILPULSE_MEMBER_URL to the staging project URL, MAILPULSE_MEMBER_PUBLISHABLE_KEY to its sb_publishable_ key, and MAILPULSE_MEMBER_BETA to enabled for the preview branch only. No server key belongs in these variables.
4. Verify two actual Google accounts on separate devices. Create, edit and delete each user's own records. Sign out and switch identities. Verify that the old user's records never appear. Check access to the live inbox still requires the owner key.
5. To pause the UI, remove the flag and redeploy. The flag alone cannot revoke Supabase sessions or block direct database access. To suspend the data API for members, revoke authenticated grants on both member tables and disable new signups in the staging project.

## Automated verification

The Member data isolation workflow runs the migration in disposable PostgreSQL and exercises RLS with simulated authenticated and anonymous roles. Its browser check intercepts auth and data requests with fictional responses. It does not validate real provider credentials or send email.

## Optional Gmail access

After Google sign-in, the Inbox tab requests gmail.readonly separately through Google Identity Services. Register the exact preview origin as an authorized JavaScript origin for the beta web client. The browser checks the Gmail profile against the verified workspace address before listing messages. Gmail data travels directly from Google to the tab. The member workspace does not use owner endpoints, persist Gmail tokens, or copy messages into Supabase. Disconnect drops the local session. It does not revoke grants in Google Account settings.

The preview supports search, pagination and reading messages. It has no background Gmail sync, phone push, attachment downloads or write actions for members. Browser tests use mock Google responses. A real permission and mailbox check is required before public rollout.
