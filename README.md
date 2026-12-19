# MailPulse — Free Unified Gmail Command Center

A **\$0/month** multi-account Gmail & Google Workspace portal for **laptop (web)** and **Android phone (native APK)** featuring a deterministic, zero-AI rule-based priority engine tuned for **Jobs, Interviews & Applications** and **Work / Clients / Manager**.

## Monorepo Structure

```text
mailpulse/
├── packages/shared/     # Shared types, Priority Scoring Engine, Date/Meeting Extractor, Demo data & tests
├── apps/web/            # Next.js 15 + Tailwind CSS command center + Gmail/Supabase/FCM API routes
├── apps/mobile/         # Standalone Expo (React Native) Android app with FCM push + free APK profile
├── supabase/schema.sql  # Free-tier Postgres schema (metadata-only, RLS enabled, encrypted tokens)
└── SETUP_FREE_CLOUD.md  # Complete $0/month setup guide (OAuth, Supabase, Vercel, cron-job.org, FCM, APK)
```

## Quick Start (Instant Demo Mode — No Keys Needed!)

```powershell
cd c:\Users\hp\OneDrive\Documents\mailpulse
npm install
npm run test:shared
npm run dev
```

Open **http://localhost:3000** — MailPulse launches immediately in **Interactive Demo Mode** with 3 simulated Gmail accounts, priority scores, rule breakdown signals, live rule simulator, extracted meeting links, Google Calendar buttons, snooze, reminders, compose modal, dark/light toggle, and `Ctrl+K` command palette.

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
