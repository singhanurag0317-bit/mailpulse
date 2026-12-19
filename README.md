# MailPulse — Free Unified Gmail Command Center

A **\$0/month** multi-account Gmail & Google Workspace portal for **laptop (web)** and **Android phone (native APK)** featuring a deterministic, zero-AI rule-based priority engine tuned for **Jobs, Interviews & Applications** and **Work / Clients / Manager**.

## Monorepo Structure

```text
mailpulse/
├── packages/shared/     # Shared types, Priority Scoring Engine, Date/Meeting Extractor and tests
├── apps/web/            # Next.js 15 + Tailwind CSS command center + Gmail/Supabase/FCM API routes
├── apps/mobile/         # Standalone Expo (React Native) Android app with FCM push + free APK profile
├── supabase/schema.sql  # Free-tier Postgres schema (metadata-only, RLS enabled, encrypted tokens)
└── SETUP_FREE_CLOUD.md  # Complete $0/month setup guide (OAuth, Supabase, Vercel, cron-job.org, FCM, APK)
```

## Try the sample inbox (no account needed)

From the repository root, using Node.js 20 or newer:

```sh
npm ci
npm run build:shared
npm run dev
```

Open [the sample inbox](http://localhost:3000/demo), or choose **Try the sample inbox** from the Gmail setup screen. Filter six fictional emails and see how the shared scoring engine ranks them for hiring, work, and general mail. The sample is read-only and does not use Gmail, OAuth, Supabase, or API keys.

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

## Go Live for \$0/month

Follow [SETUP_FREE_CLOUD.md](./SETUP_FREE_CLOUD.md) to wire up:
1. Supabase Free Postgres database (`supabase/schema.sql`)
2. Google Cloud OAuth 2.0 (Gmail API enabled)
3. Vercel Hobby deployment
4. Free 5-minute background sync (`cron-job.org`)
5. Free Firebase Cloud Messaging (FCM) push notifications + Android `.apk` build via Expo EAS

## Hiring signals

Open `/demo` → **Next steps** to compare an application receipt, assessment, interview and bounced email. Each card quotes its matching phrase. The inbox reading pane uses the same shared rules on the thread subject and snippet. A delivery failure takes priority over a quoted application. These English phrase matches can miss updates or misread quoted mail. Review the actual message before acting. No automatic status changes, new permissions or external model calls.

![Next steps for sample hiring emails](docs/next-steps.webp)

## Engineering status

See [the engineering journal and development checklist](docs/DEVELOPMENT.md) for the verified baseline, architecture, known limitations, and upcoming work. The live installation currently supports one owner with multiple linked accounts, not multi-tenant SaaS.
