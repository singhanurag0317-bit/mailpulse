# MailPulse — 100% Free Cloud Setup Guide (\$0/month)

The core design targets free-tier services. Provider quotas, account eligibility, OAuth review rules and build availability can change. Verify your account limits before enabling any service or billing.

---

## 1. Create Supabase Database (Free Tier)

1. Go to [supabase.com](https://supabase.com) and create a new free project.
2. Open **SQL Editor** → paste the entire contents of `supabase/schema.sql` → click **Run**.
3. For the application tracker, review and run [the additive migration](supabase/migrations/20261219_application_tracker.sql) after the base schema, initially in a separate staging database. It does not import or modify existing email records. Never rerun the full base schema to upgrade an existing database.
4. Go to **Project Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` key (keep secret!) → `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Configure Google Cloud OAuth 2.0 (Free Tier)

1. Go to [console.cloud.google.com](https://console.cloud.google.com) → create a project named `MailPulse`.
2. Open **APIs & Services → Library** → enable **Gmail API**.
3. Open **OAuth Consent Screen**:
   - User type: **External**
   - Fill app name (`MailPulse`) and your email.
   - Add scopes: `openid`, `email`, `profile`, `.../auth/gmail.modify`, `.../auth/gmail.send`.
   - Add your 2–5 Gmail IDs under **Test users**.
   - Check the Google OAuth consent-screen status and requirements for the Gmail scopes. Start with an explicitly authorized test account; do not bypass unexpected authorization warnings. Before broader rollout, complete any applicable Google verification and consent requirements. Token expiry depends on the project configuration.
4. Open **Credentials → Create Credentials → OAuth Client ID → Web application**:
   - Authorized redirect URIs:
     - `http://localhost:3000/api/auth/google/callback`
     - `https://YOUR-APP.vercel.app/api/auth/google/callback`
   - Copy `Client ID` → `GOOGLE_CLIENT_ID`
   - Copy `Client Secret` → `GOOGLE_CLIENT_SECRET`

---

## 3. Generate Secrets

Run locally in PowerShell:

```powershell
node -e "console.log('TOKEN_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('SYNC_CRON_SECRET=' + require('crypto').randomBytes(24).toString('hex'))"
node -e "console.log('MAILPULSE_ACCESS_KEY=' + require('crypto').randomBytes(16).toString('base64url'))"
```

Save them into `apps/web/.env.local` (copy from `apps/web/.env.example`) for local testing, and add the same variables in Vercel.

---

## 4. Deploy Web App + API on Vercel (Free Hobby Tier)

1. Push this repo to a **private** GitHub repository.
2. Import the repo on [vercel.com](https://vercel.com).
3. Set **Root Directory** to `apps/web`.
4. Add all environment variables from `apps/web/.env.example` (set `NEXT_PUBLIC_APP_URL` and `GOOGLE_REDIRECT_URI` to your `https://YOUR-APP.vercel.app` domain).
5. Deploy! Open your Vercel URL, unlock with `MAILPULSE_ACCESS_KEY`, click the **Accounts icon** (top-right), and link your 2–5 Gmail IDs.

---

## 5. Free 5-Minute Background Sync (Workaround for Vercel Hobby Cron Limit)

Vercel Hobby allows only 1 cron job/day, so use [cron-job.org](https://cron-job.org) (free):

- **URL:** `https://YOUR-APP.vercel.app/api/sync`
- **Method:** `POST`
- **Header:** `x-sync-secret: YOUR_SYNC_CRON_SECRET`
- **Schedule:** Every 5 or 10 minutes

This schedules bounded sync attempts and may trigger P1/P2 push alerts when configured. Check the JSON result for partial sync failure (HTTP 207); an HTTP success alone does not confirm all accounts synchronized.

The web inbox also checks for changes while visibly open (about every 45 seconds, with Gmail sync attempts no more often than every two minutes). Manual Refresh reconciles up to 100 current Gmail inbox threads per account, independently of the history checkpoint. The refresh result reports newly imported threads, and the Accounts panel shows the last successful sync and any account error. These bounds are not a full-mailbox import; the external schedule is still needed for synchronization while the app is closed.

---

## 6. Build the Free Android App (`.apk`) + Push Notifications

1. *(Optional push alerts)* Create a free Firebase project → add Android app with package `com.mailpulse.app` → download `google-services.json` into `apps/mobile/`. In **Project Settings → Service Accounts**, generate a private key JSON and set `FCM_PROJECT_ID` and `FCM_SERVICE_ACCOUNT_JSON` in Vercel.
2. Configure `apps/mobile/.env` (copy from `.env.example`):
   ```env
   EXPO_PUBLIC_API_URL=https://YOUR-APP.vercel.app
   ```
   Enter the access key in the app at runtime. Do not put it in an EXPO_PUBLIC variable.
3. Build a **free installable APK** using Expo EAS Build:
   ```powershell
   cd apps/mobile
   npm install
   npx eas-cli login
   npx eas-cli build -p android --profile preview
   ```
4. Download the generated `.apk` onto your Android phone and install it directly — **zero Play Store fee!**
