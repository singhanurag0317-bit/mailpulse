# MailPulse

Track job applications across multiple Gmail accounts. MailPulse highlights the words behind each hiring signal and asks you to confirm a status before it changes.

**[Try the sample inbox](https://mailpulse-omega.vercel.app/demo)** · [Scoring rules and tests](packages/shared) · [Local setup](#try-the-sample-inbox-no-account-needed)

Open **Next steps** and compare an application receipt with a delivery failure. Both can contain the same application text. MailPulse gives the bounce priority so a failed delivery doesn’t count as a submission. The demo uses fictional messages and requires no Google account.

![Next steps for sample hiring emails](docs/next-steps.webp)

**Stack** · TypeScript, Next.js, Gmail API and Supabase Postgres. Each installation supports one owner with multiple inboxes. The Expo Android client still needs device verification.

## Monorepo Structure

```text
mailpulse/
├── packages/shared/     # Shared types, Priority Scoring Engine, Date/Meeting Extractor and tests
├── apps/web/            # Next.js 15 + Tailwind CSS command center + Gmail/Supabase/FCM API routes
├── apps/mobile/         # Standalone Expo (React Native) Android app with FCM push + free APK profile
├── supabase/schema.sql  # Free-tier Postgres schema (metadata-only, RLS enabled, encrypted tokens)
└── SETUP_FREE_CLOUD.md  # Complete $0/month setup guide (OAuth, Supabase, Vercel, background sync, FCM, APK)
```

## Try the sample inbox (no account needed)

From the repository root, using Node.js 20 or newer:

```sh
npm ci
npm run build:shared
npm run dev
```

Open [the sample inbox](http://localhost:3000/demo), or choose **Try the sample inbox** from the Gmail setup screen. Filter six fictional emails and see how the shared scoring engine ranks them for hiring, work, and general mail. The fictional inbox is read-only and does not use Gmail, OAuth, Supabase, or API keys. Select **Try application tracker** to practice reviewing a source email, recording a status, changing the status, filtering records and exporting CSV. Practice records are temporary and reset when the page refreshes.

To connect your own inbox, use the setup screen at [localhost:3000](http://localhost:3000) and follow the [deployment guide](./SETUP_FREE_CLOUD.md). The shortcuts below apply to the live inbox. Run `npm run test:shared` to check the scoring engine.

## Keyboard Shortcuts (Web)

| Key | Action |
| :--- | :--- |
| `Ctrl` + `K` | Open Command Palette |
| `J` / `K` | Next / Previous thread |
| `C` | Compose email |
| `R` | Reply to selected thread |
| `E` | Archive thread |
| `S` | Star / Unstar thread |
| `Esc` | Close modal / palette |

## Deployment on free-tier services

Follow [SETUP_FREE_CLOUD.md](./SETUP_FREE_CLOUD.md) to wire up:
1. Supabase Postgres database (`supabase/schema.sql`), followed by the optional [tracker migration](supabase/migrations/20261219_application_tracker.sql) and [sync checkpoint migration](supabase/migrations/20261220_sync_checkpoint.sql)
2. Google Cloud OAuth 2.0 (Gmail API enabled)
3. Vercel Hobby deployment
4. Background Gmail sync every 10 minutes (GitHub Actions for the original deployment, or an external scheduler for other installations)
5. Free Firebase Cloud Messaging (FCM) push notifications + Android `.apk` build via Expo EAS

## Hiring signals

Open `/demo` → **Next steps** to compare an application receipt, assessment, interview and bounced email. Each card quotes its matching phrase. The inbox reading pane uses the same shared rules on the thread subject and snippet. A delivery failure takes priority over a quoted application. These English phrase matches can miss updates or misread quoted mail. Review the actual message before acting. No automatic status changes, new permissions or external model calls.


## Application tracker and deadlines

- A matched phrase is only a suggestion. Review the actual email, enter company and role, and explicitly confirm the status. Edit the record when its outcome changes; the database records status history atomically. Duplicate source threads are rejected and matching company/role pairs prompt for confirmation.
- Filter and search confirmed records and export the visible rows as CSV. Spreadsheet formula prefixes are neutralized. The tracker uses cached email metadata, not automatic submissions or automatic status changes.
- Explicit numeric timezone offsets and UTC/GMT are converted to UTC. Dates or times without a timezone are flagged for manual confirmation. Calendar links create drafts, not automatic calendar events.
- New snoozes are local to MailPulse. They expire from the inbox filters without manipulating Gmail labels; older archived snoozes can still be restored manually.
- Failed web send requests retain the draft; for ambiguous send failures, verify Sent mail before retrying.

The live tracker needs the additive SQL migration and a configured owner-gated installation. Until then, the fictional tracker is available for practice; other configured live inbox features are unaffected. Do not treat a browser fixture or passing unit test as evidence of a live Gmail/Android integration.

## Consistent interface and sync

The web workspace, access/setup, tracker, reminders and fictional sample inbox share the same tokens, navigation language and appearance switch. See the [design system](docs/DESIGN_SYSTEM.md) for the UI contract. The native client mirrors the palette in source; Android device and feature parity checks are pending.

Gmail reads use bounded retries for temporary failures. Sync reconciles older cached rows against Gmail, including archived or confirmed missing threads, without deleting provider mail. The optional `sync_history_id` column activates separate, bounded history-based synchronization; the existing schema falls back to recent-inbox refresh. A checkpoint advances only after successful metadata processing; an expired cursor triggers bounded bootstrap. This is not a complete historical mailbox import. Test both modes on a staging account before applying the migration to production.

## Scheduled reminders and daily email digest

The Reminders screen groups due, upcoming, later, and completed items, retains an unsuccessful form submission, and shows scheduled-delivery configuration and recent outcomes. Add follow-up reminders directly from confirmed applications. The public demo includes fictional reminders and tracker follow-ups that never contact Gmail, Supabase or FCM. Optional due reminder push and count-only daily email digest are disabled by default; the digest goes only to one owner-selected connected account itself. See [scheduled delivery setup](docs/SCHEDULED_DELIVERY.md) for the migration, explicit opt-in settings, cron route, duplicate protection, and staging checklist.

## Verify locally

```sh
npm ci
npm run test:shared
npm run test:access
npm run build
npm run test:smoke
```

## Engineering status

See [the engineering journal and development checklist](docs/DEVELOPMENT.md) for the verified baseline, architecture, known limitations, and upcoming work. The live installation currently supports one owner with multiple linked accounts, not multi-tenant SaaS.

For release verification, API/schema details, and a recruiter demo walkthrough, see [the release handoff](docs/RELEASE_HANDOFF.md).
