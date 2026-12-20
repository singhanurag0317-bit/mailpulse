# Scheduled reminders and daily digest

MailPulse provides in-app reminders without external notification setup. The optional scheduled runner is **off by default**. It is separate from mailbox sync so notification failures cannot mark Gmail sync unsuccessful.

## Enable on a disposable staging installation first

1. Apply the existing base schema, tracker and sync migrations, then [scheduled delivery migration](../supabase/migrations/20261220_scheduled_delivery.sql). Verify anonymous/authenticated roles cannot access the job table or execute the due-reminder function. Only the server service role should have access.
2. Link a synthetic Gmail mailbox. In the staging database, obtain its `email_accounts.id` (not the OAuth token). No personal mailbox should be used for delivery testing.
3. Set `SYNC_CRON_SECRET` to a strong random secret distinct from the owner key. Never expose it to browser or mobile code.
4. For a daily count-only email, set `MAILPULSE_DIGEST_ENABLED=true`, `MAILPULSE_DIGEST_ACCOUNT_ID=<connected account UUID>`, `MAILPULSE_DIGEST_TIME_ZONE=Asia/Kolkata` (or the owner's actual chosen IANA zone) and `MAILPULSE_DIGEST_HOUR=8` (or chosen 0–23 hour). Set `NEXT_PUBLIC_APP_URL` to the verified deployment URL. This is explicit opt-in for recurring email to that connected account itself; no arbitrary recipient is accepted.
5. For push reminders, set `MAILPULSE_REMINDER_PUSH_ENABLED=true` only after FCM credentials and a synthetic registered device have been verified. The push notification is generic so it does not expose reminder content on a lock screen.
6. Configure a five-minute POST schedule against `/api/jobs` with header `x-sync-secret: <SYNC_CRON_SECRET>`. Use an owner-approved scheduler and separate job from `/api/sync`. Do not include the secret in the URL and do not enable a real production schedule without reviewing the staging result.

The endpoint checks cron authorization independently of the owner web session. An unauthorized request is 401. Disabled configuration is 200 without database/provider traffic. Invalid configuration, failed or uncertain outcomes return 503. The owner-protected GET endpoint returns only configuration state and the latest ten job outcomes without credentials, addresses, or job IDs; the Reminders panel displays them. Configuration present does not prove that external cron or delivery is working.

## Delivery semantics and limits

- The daily email reports four counts from the cached inbox and reminder table. It sends from the selected account to itself; no CC, user-specified destination, subject excerpts, bodies, or deadline titles.
- The date key is local to the configured time zone. A late cron run can catch up after the chosen hour on the same date; it does not backfill previous missed days. Repeated daylight-saving clock hours share one key.
- Due push reminders are eligible within 24 hours after their deadline. The server selects up to five unclaimed due jobs per invocation (oldest first), checks the reminder again after acquiring its claim, and skips completed/deleted/out-of-window reminders. One claim per reminder ID; completing/reopening it does not schedule another push. Very old reminders continue to appear in the in-app due list.
- A unique database job key is inserted before external delivery. Simultaneous cron invocations cannot both acquire the same key. A successful provider response means the provider accepted at least one request, not that a device displayed it or a human read it. FCM targets up to the 20 most recently registered devices in bounded batches. Some devices might fail.
- No automatic retry after a claim. A provider could accept a request before a timeout, or the final database write could fail after acceptance. The job remains `claimed` or `uncertain` for owner review; this avoids duplicates at the cost of possible missed notifications, including failures during pre-send preparation. A `skipped` job is terminal too. Check the test account's Sent folder or device before any manual retry. Do not reset/delete claims casually.
- This is a bounded best-effort job runner, not exactly-once delivery, a durable multi-tenant queue, a complete historical mailbox scan, or an email delivery SLA. A device or provider integration must be verified on staging. The job table stores only a key, kind, status, and timestamps; no message bodies. Retain claims for as long as needed to prevent replays, and define a retention policy before wider use.

## Verification

Run `npm run test:access`, `npm run build`, and `npm run test:smoke`. The synthetic tests cover disabled/invalid configuration, date boundaries, repeat runs, competing claims, partial/uncertain failure, count-only content, and cron authorization. Tests do not send real mail or notifications.

In staging, schedule a reminder in the next few minutes and a digest for the current local hour. Run the job twice concurrently: verify one attempt, one job record, and no duplicate sent email or push. Test completing a reminder before claim, unplugging the provider, and checking the owner-only status. Confirm the reader can access the new in-app due/upcoming/completed groups. Verify both light and dark theme. Only after these checks enable production with the owner's chosen account, schedule, and device(s).
