# Member beta

The optional /beta route uses its own Supabase Auth project. It offers manual application tracking and in-app reminders. Optional read-only Gmail access is described below. The worker is off by default. No owner API or shared access key is used.

## Staging

1. Create an empty staging Supabase project with the Data API enabled. Disable automatic grants to new tables. Run supabase/migrations/20261230_member_workspace.sql followed by supabase/migrations/20261230_member_sync.sql on that project. Never run the disposable test bootstrap on Supabase.
2. Configure Google Auth for basic profile and email only. Use a dedicated sign-in client with the callback supplied by Supabase. Allow the exact staging origin plus /beta as the post-login redirect. Disable anonymous sign-ins.
3. Set MAILPULSE_MEMBER_URL to the staging project URL, MAILPULSE_MEMBER_PUBLISHABLE_KEY to its sb_publishable_ key, and MAILPULSE_MEMBER_BETA to enabled for the preview branch only. No server key belongs in these variables.
4. Verify two actual Google accounts on separate devices. Create, edit and delete each user's own records. Sign out and switch identities. Verify that the old user's records never appear. Check access to the live inbox still requires the owner key.
5. To pause the UI, remove the flag and redeploy. The flag alone cannot revoke Supabase sessions or block direct database access. To suspend the data API for members, revoke authenticated grants on both member tables and disable new signups in the staging project.

## Automated verification

The Member data isolation workflow runs the migration in disposable PostgreSQL and exercises RLS with simulated authenticated and anonymous roles. Its browser check intercepts auth and data requests with fictional responses. It does not validate real provider credentials or send email.

## Optional Gmail access

After Google sign-in, the Inbox tab requests gmail.readonly separately through Google Identity Services. Register the exact preview origin as an authorized JavaScript origin for the beta web client. The browser checks the Gmail profile against the verified workspace address before listing messages. Gmail data travels directly from Google to the tab. Tab-only access does not persist Gmail tokens or copy messages into Supabase. Disconnect drops the local session. It does not revoke grants in Google Account settings.

The preview supports inbox search, pagination and reading. While open, the idle inbox checks the newest message every 30 seconds and on return. Search, reading and manual refresh pause polling. Named attachments up to 10 MiB download on demand in the browser. Larger files require Gmail. Only an explicit user action requests gmail.modify for the current browser tab. The same verified address must match again. This supports single-recipient plain text compose, replies, text forwards, star and read status, archive and Trash. Sending and Trash require confirmation. No automatic send retries. Background credentials remain read only. Test with fictional accounts before enabling live write access. Review the additional OAuth scope before public rollout. Mobile installation uses /member.webmanifest and starts at /beta. The owner APK remains separate.

## Optional server checks

Use only the isolated beta preview. Register the exact callback https://mailpulse-git-feature-isol-55f2eb-singhanurag0317-bits-projects.vercel.app/api/member/sync on the beta web OAuth client in addition to the existing Supabase callback. Keep the sign-in client and the server secret in sync when rotating. The protected preview requires an approved Vercel automation secret stored as mailpulse_beta_vercel in beta Vault. Use the protection header only for the specified preview. Use the direct HTTPS function in the private mp_scheduler schema. Never use the shared pg_net queue for secrets. Confirm that the preflight returns HTTP 200 and all three checks pass before scheduling.

Set sensitive variables for feature/isolated-member-beta only. MEMBER_DATABASE_SECRET is a dedicated beta Supabase secret key. MEMBER_GOOGLE_SECRET is the beta OAuth secret. MEMBER_SYNC_KEY is 32 random bytes encoded as 64 hex characters. MEMBER_CRON_KEY is a separate random value of at least 32 characters, also saved in beta Vault as mailpulse_beta_cron. Store the dedicated web-push private key as MEMBER_VAPID_PRIVATE. The server derives the corresponding public key. A scheduler-authenticated POST to /api/member/sync?action=preflight checks database and key availability without touching mail. Redeploy and run supabase/ops/member_schedule.sql only after checking configuration. Never put secrets in SQL snippets or commits.

Each member must opt in to offline access. Store an encrypted grant and change cursor, never the whole inbox. An optional browser subscription receives grouped previews for recent unread mail. One worker call claims up to ten members. History pages are bounded and subsequent checks resume from the saved change. Expired history resets the baseline. Paused grants need reconnection. Inspect completed HTTP responses as well as cron runs. After enabling email previews on the phone, use Send test notification. Acceptance by the push service does not confirm display on the device. Verify opt-in, permission denial, lock screen delivery and removal on a real phone. Stop checks removes that member's record. Google grants are managed separately.

To pause scheduling use select cron.unschedule('mailpulse-beta-minute'). Keep the stop control available until active users disconnect. Migrating keys requires re-encryption or reconnection.
