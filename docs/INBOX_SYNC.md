# MailPulse inbox sync

The production server accepts independent sync triggers. All use the same account leases, Gmail history cursors and push delivery records. No client needs to remain open for server sync.

## Scheduled fallback

Deploy the web routes before installing supabase/migrations/20261221_sync_ticks.sql on the matching MailPulse project. For another installation, replace the URL and verify your hosting limits first. The migration enables pg_cron and pg_net. Every minute the database creates a short-lived UUID and calls the production server. An atomic delete consumes the UUID once. It cannot authorize mail reads or writes through other routes. The response contains only aggregate counts. The worker checks Gmail history and runs broader reconciliation every 15 minutes. GitHub Actions remains an independent backup.

Verify multiple HTTP 200 responses in net._http_response for this job and recent email_accounts.last_synced_at across all accounts. HTTP 207 means at least one account needs review. If quotas or runtime limits are reached, pause using `select cron.unschedule('mailpulse-sync-minute');`. Do not log request headers. Monitor hosting usage and Gmail quotas.

## Optional Gmail events

In the Gmail OAuth project create a topic, grant gmail-api-push@system.gserviceaccount.com the Pub/Sub Publisher role on that topic only, and add an authenticated push subscription to the HTTPS production URL ending in /api/sync/gmail. Use wrapped messages. Use a dedicated push identity and the exact endpoint URL as its audience. Grant the Pub/Sub service agent permission to mint tokens for that identity. Set GMAIL_PUBSUB_TOPIC and GMAIL_PUSH_SUBSCRIPTION to the full resource names and GMAIL_PUSH_IDENTITY to the identity email. NEXT_PUBLIC_APP_URL must match the production origin. Redeploy, run sync and verify watch_expiration for each account. Renewals run during sync. A missing or expired watch leaves scheduled checks in place.

The receiver verifies Google signatures, issuer, email, audience, expiration and subscription. Only the affected account is checked. The event history ID is a hint and never overwrites the Gmail history cursor. A busy account returns 503 for retry. No credentials or message bodies belong in logs.

## Android verification

Enable new mail notifications under Gmail Accounts, then send a new message from another mailbox while the app is backgrounded. Leave it unread until delivery. Check the app name, mailbox, subject and preview. Test a second reply and refresh twice to check duplicate suppression. Notification previews may be visible on the lock screen. Registration validates with Firebase without sending a test message. An accepted FCM request does not prove presentation on Android.
