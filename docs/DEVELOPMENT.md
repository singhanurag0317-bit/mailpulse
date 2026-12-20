# MailPulse engineering journal and release checklist

Owner: Anurag Singh. Development is AI-assisted; implementation and verification should be reviewed and independently reproduced by the owner before interview claims. This is a living engineering checklist, not a claim that every feature is production-ready.

## Phase 0 baseline — 19 December 2026

Audited commit [ae215368](https://github.com/singhanurag0317-bit/mailpulse/commit/ae21536897d1d05d0b4706230c8fc2c85b24f567). The repository tree contains 63 files (including lockfiles and the demo screenshot); local copies were checked against Git blob SHAs. Both [PR #1](https://github.com/singhanurag0317-bit/mailpulse/pull/1) (sample inbox) and [PR #2](https://github.com/singhanurag0317-bit/mailpulse/pull/2) (hiring suggestions) are merged; the feature branches still exist. No open PRs at baseline. No GitHub Actions runs at baseline. Vercel's commit status was success with description "Deployment has completed"; this does not prove an authenticated Gmail session works.

### Reproduced baseline

- Node 24.24.0, npm 11.21.3: root `npm ci --offline --no-audit --no-fund` succeeded from the available local package cache.
- `npm run test:shared`: 12 passing, zero failures. Verified priority/VIP scoring, promotion suppression, event/calendar extraction and nine hiring-hint cases.
- `NEXT_TELEMETRY_DISABLED=1 npm run build`: success with 17 generated pages/routes; static demo build succeeded. Build output reported 112 kB first-load JS for /demo and 127 kB for /; these are Next build estimates, not real-world latency measurements.
- `npm run lint`: cannot serve as a reproducible lint gate yet; Next requests interactive ESLint setup and no config is committed.
- Mobile `npm ci --offline`: blocked by missing cached Expo dependency (yocto-queue 0.1.0). No Android SDK/emulator/ADB available, no mobile build or push verification.
- No credentials were accessed, no real inbox calls were made, no genuine mail was sent or changed, and no database mutations were executed. No production auth, database, OAuth, notification or Android workflows were verified.

### Architecture and data flow

```mermaid
flowchart LR
  W[Next.js web client] --> API[Next.js server API]
  M[Expo Android client] --> API
  API --> A[Single-owner access gate]
  A --> DB[(Supabase Postgres)]
  A --> G[Google OAuth / Gmail]
  CRON[External cron] --> SYNC[Sync route and engine]
  SYNC --> G
  SYNC --> RULES[Shared deterministic scoring and extraction]
  RULES --> DB
  SYNC --> FCM[Firebase Cloud Messaging]
  DEMO[Public fictional demo] --> RULES
```

Workspace packages: `packages/shared` holds types, scoring, dates and hiring hints; `apps/web` has App Router components, server routes and integration adapters; `apps/mobile` is a separate Expo project with its own lockfile and duplicated API models. The server reads Gmail refresh tokens encrypted with AES-256-GCM; uses a service-role Supabase client; stores thread metadata, snippets, attachment metadata, rule scores and extracted event suggestions; fetches full mail and attachments on demand. Per-account Gmail IDs form a unique composite key in email_threads.

The schema has email_accounts, email_threads, priority_rules, reminders and push_devices. RLS is enabled and no browser-direct policies are defined; service-role API access bypasses RLS. There is no user/tenant ownership column. This is a single-owner deployment supporting multiple Gmail accounts, not a multi-tenant SaaS with isolated users.

### Feature inventory and gaps

| Area | Source-verified implementation | Gaps / not independently live-verified |
|---|---|---|
| Authentication | Access-key gate, OAuth code flow, state nonce, encrypted refresh token | Missing-key fail-open at baseline; legacy cookie lacked server expiry; no users, rate limit, tenant isolation or PKCE |
| Accounts / inbox | OAuth upsert/disconnect, unified and per-account filters, cached threads | Real account integration untested; removal deletes cached account but does not revoke Google grant; account removal is cascading in DB |
| Thread actions | Gmail label modification, archive/read/star/trash, app-local snooze timestamp | No automatic wake of expired snoozes; optimistic UI ignores errors; action input and DB write validation inadequate |
| Reading / compose | Plain-text conversation, on-demand Gmail data, send/reply/forward UI, attachment download | Missing reliable Message-ID/In-Reply-To/References; reply targets latest sender even when owner; failure may close draft; attachment MIME and message membership unsafe at baseline |
| Search | Client and API filtering of bounded cached metadata | API filters after limit, no true server pagination or Gmail full-text search; existing FTS index unused |
| Sync | 100 inbox thread IDs/account, batches of eight, upsert by composite key, optional Gmail watch | Not incremental history sync; no page token; stale archive/trash state, no reconciliation, no backoff or lease; upsert errors ignored and concurrent jobs can duplicate alerts |
| Priority | Custom VIP sender/domain/keyword weights, score/tier/category/reasons, promotion penalty | Negative/suppression reasons incomplete; threshold fixed; false-positive override/history missing; rules rescore only in memory until new sync |
| Hiring | Shared English phrase heuristic and evidence/next-action in real reading pane and six-message sample | No structured extraction, application records, review workflow, anomaly reconciliation or CSV; cannot infer company/status reliably from a snippet |
| Deadlines | Candidate date extraction, Calendar deep link, manual reminders | Date matching uses server-local timezone, accepts rollover dates, no scheduled delivery/digest or notification preferences; deep link is not calendar API sync |
| UI | Responsive command center, search, shortcuts, themes, setup and demo | Not fully accessible; README claims R shortcut but handler missing; no product landing/tracker/analytics screens; errors can be silent |
| Mobile | Inbox/navigation, API header auth, thread actions, compose/reminders/rules, FCM registration source | Public Expo key could be compiled into APK; mobile auth/account linking/attachment access/offline behavior/push untested; no new APK |
| Deployment | Vercel config, setup guide, environment examples | No automated CI at baseline; mobile dependency/tooling blockers; free-tier and OAuth approval constraints must be checked before rollout |
| Privacy | Encrypted refresh tokens, server integration, plain text mail rendering | Global service-role data, lack of tenant isolation, no retention controls; notification previews contain email contents; provider response bodies can leak into logs/errors |

## Engineering decisions

1. **Preserve the monorepo and deterministic engine.** Shared code is useful across surfaces. Do not introduce an LLM, queue, Redis or new datastore without a measured requirement.
2. **Harden the single-owner boundary first.** Multi-account is not multi-user. Keeping a safe single-owner profile allows an incremental route to proper account ownership and scoped authorization later. The demo stays public and strictly fictional.
3. **Review before changing application state.** Hiring hints are evidence, not authority. Future tracker records should retain source IDs, confidence, and manual corrections; ambiguous messages must not override confirmed state.
4. **Prove every milestone.** Test synthetic fixtures first, build on focused branches, keep deployment rollback to previous known-good commit, use no real mail or destructive DB operations.

## Permanent checklist

- [x] Phase 0 — audit repository files, PRs, architecture, dependencies, auth, deployment status, tests and web baseline build.
- [ ] Phase 0 — authenticated staging integration, mobile typecheck/build, browser/accessibility baseline and dependency vulnerability audit (network/tooling or credentials required).
- [ ] Phase 1 — secure auth, real multi-account staging, thread lifecycle, sync reconciliation, filtering/pagination, compose/reply/forward, attachments, snooze wake, loading/error states.
- [ ] Phase 2 — configurable explainable priority scoring, explicit penalties, user overrides, duplicate prevention, automated regression tests.
- [ ] Phase 3 — structured application candidates, source references, all requested statuses, manual review and corrections, confirmed status history, deduplication, search/filters, dashboard, CSV.
- [ ] Phase 4 — timezone-aware deadline extraction, calendar integration, due jobs and digest, upcoming events, reminders, follow-up detection and preferences.
- [ ] Phase 5 — incremental sync, leases/idempotency, bounded retry/backoff, failed job handling, pagination/indexes, monitoring and health; queues/cache only if warranted.
- [ ] Phase 6 — original accessible design system, landing/onboarding/auth, inbox, tracker, deadlines, analytics, rules/accounts/settings and interactive demo.
- [ ] Phase 7 — Expo auth and shared models, test Android build, reliable push and reminders, offline behavior.
- [ ] Phase 8 — evaluate privacy-preserving optional AI; retain non-AI functionality.
- [ ] Phase 9 — ownership isolation, least privilege, expiry, revocation, data retention/deletion, safe logging, secret handling and privacy documentation.
- [ ] Phase 10 — CI, unit/integration/E2E/DB/auth/responsive/accessibility/performance/regression checks; verified staging and production deployment.
- [ ] Phase 11 — README, public demo, genuine screenshots, architecture/schema/API/setup/env/deploy/ADR docs, measured performance and limitations, resume bullets, recruiter demo, explanation and interview exercises.

## First hardening change — owner gate, session and attachment safety

- Fail closed if live mode is configured without MAILPULSE_ACCESS_KEY; the public fictional demo remains available. Existing web sessions must unlock again after the session format change. Header key auth is retained for native clients.
- Cookies carry signed expiry and a random nonce, validated using constant-time comparison. Lock deletes the local cookie; key rotation invalidates all sessions. It is still a shared owner key, not multi-user identity, and stolen valid cookies remain usable until expiry or rotation.
- OAuth start requires live setup, callback requires valid owner authorization and existing nonce verification.
- Download attachments only after Gmail confirms membership in the requested thread and message. Send downloads as a non-executable binary attachment with no-store and nosniff headers. Never use client-provided MIME/filename.
- New mobile builds ask for the access key at runtime rather than bundling it as EXPO_PUBLIC_ACCESS_KEY. Any already-distributed APK built with the key should be evaluated and the key rotated through the owner if needed. Mobile runtime was not tested.
- No DB schema change, actual mailbox operation, paid service, or secret rotation. Remaining issues listed above are intentionally not claimed fixed.

### Mentoring exercise

1. Trace an authenticated GET from CommandCenter to the server gate and Supabase. Explain why RLS alone does not isolate service-role requests.
2. Write a test for an expired signed cookie. Contrast HMAC authentication with encryption and explain why a nonce makes otherwise-identical sessions distinct.
3. Draw the attachment request: local thread ID → account token → Gmail thread metadata → permitted message + attachment → forced download. Explain why the frontend isn't an authorization boundary.
4. Explain the difference between thread upsert idempotency and push notification idempotency. Propose a unique event ID for the latter.

Next: verify staging with an explicitly authorized synthetic account; fix misleading sync success, retry and snooze reliability, then implement an application candidate/review model using the existing deterministic signals.

### Verification of first hardening change

- `npm run test:access`: 6/6 passed (setup access, fail-closed live gate, native header access, valid/tampered sessions, expiry and key rotation).
- `npm run test:shared`: 12/12 passed, no classifier changes.
- `npm run build`: production build passed.
- `npm run test:smoke`: 2/2 passed against production Next.js locally with synthetic environment values. Checked anonymous rejection on 12 protected route/method pairs, demo accessibility, missing-key setup error, invalid and tampered sessions, cookie attributes, OAuth state mismatch and local cookie removal. No provider calls or database writes.
- Attachment download membership and MIME behavior were source-reviewed and compiled, not exercised against an actual Gmail account. Live OAuth and mobile remain unverified.

## Phase 1 / 5 groundwork — truthfully report sync outcomes

- [x] First hardening PR merged: [PR #3](https://github.com/singhanurag0317-bit/mailpulse/pull/3), commit [6191531](https://github.com/singhanurag0317-bit/mailpulse/commit/619153144bc433d58ffa0b4fbd6b09e784da5b06); Vercel preview and CI passed, production deployment status successful. Before merge, browser confirmed the deployed six-message demo and four-message Next steps filter; public health reported live config and access-key requirement.
- Sync engine waits for all started jobs in each eight-thread batch, continues other batches after individual thread failures, counts only confirmed metadata upserts, checks required database operations and preserves last successful sync time on incomplete sync.
- API returns a structured summary (ok, failedAccounts, synced, failedThreads, results), HTTP 207 on partial failure, and redacts raw provider errors from sync-status messages. Web shows incomplete status instead of success. Mobile checks the result body instead of assuming every 2xx response means success. A successfully empty rule table now remains empty instead of implicitly reintroducing deleted defaults.
- No new infrastructure, credentials, migrations, or mailbox tests. Push delivery remains best-effort; retries, locking, reconciliation and true Gmail history-based incremental sync are still pending. HTTP 207 reports partial failure in the body; cron monitors may still treat it as successful transport and should use explicit failure monitoring in a later module.
- Added 4 synthetic tests covering success totals, partial and account-level failure, and waiting for sibling jobs after a rejection. Read the status before acting; do not claim successful provider-level integration purely from these tests.

### Sync mentoring exercise

Write a JavaScript function that fetches eight synthetic records concurrently. Make one reject, and another finish later. Compare Promise.all with Promise.allSettled, then explain why a database upsert confirmation—not initiating a request—is the right place to increment a success counter.

## Phase 1 / 3 / 4 / 11 — application review and recruiter-readiness increment (20 December 2026)

- Added application review UI, temporary fictional tracker, manual confirmation, company/role duplicate warning, source-linked evidence, filters, status history, and formula-safe CSV. The protected API rederives the evidence and uses an additive migration with RLS, unique source thread, a history trigger, and version checks. It does not submit applications or automatically change status.
- New snoozes are MailPulse-local, with expiration in inbox filters; previously archived snoozes can be explicitly restored. Provider actions now require confirmed metadata writes before UI success; invalid actions are rejected. Web reply defaults prefer the last inbound sender and request threading headers from the chosen account's Gmail thread; failed send drafts remain intact. The R shortcut opens the full reply editor.
- Enforced recipient and reminder input validation and redacted provider/DB errors in the changed routes. Date extraction rejects impossible dates, distinguishes minute-level deadlines, converts explicit UTC/numeric offsets, and flags missing zones. Previously cached ambiguous extracts must be resynced before direct reminder creation; they can be confirmed manually.
- Added [release handoff](RELEASE_HANDOFF.md), tracker schema/API guidance, truthful résumé bullets, recruiter walkthrough, and deployment/staging checklist. See the README for the public fictional demo.
- The source supports one owner, not an isolated multi-tenant SaaS. The tracker migration is not automatically applied; applying to staging then production is a separate owner-controlled step. Multi-email linking to a single application, durable incremental sync, notification delivery/digests, OAuth/real Gmail integration, Android device testing, access/retention review, and remaining phases are still open.


## Phase 5 / 6 / 10 — consistent workspace and incremental sync groundwork (20 December 2026)

- The public sample inbox now uses the original MailPulse neutral workspace design, rather than a second slate/sky visual theme. The demo, lock screen, live workspace, tracker, reminders, setup and settings inherit the same root theme, header or shared controls. Mode persists across web refreshes/routes/tabs. Introduced the [design system contract](DESIGN_SYSTEM.md) and automated token alignment checks against mobile source.
- Bounded read-only Gmail retries with timeouts (429 and 5xx or transient network failures; no automated send retries). Existing installations reconcile recent inbox/older cached rows; only a provider 404 marks a cached thread missing, never absence from a bounded list. Unrelated new sent/spam/trash threads are not imported by history sync; notifications exclude archived, trashed, spam and currently snoozed messages.
- The additive `20261220_sync_checkpoint.sql` migration supplies an independent sync history cursor, distinct from the watch-renewal cursor. With that column present, sync reads bounded, paginated history, deduplicates thread IDs, handles expired cursors with a bounded bootstrap and advances only after completed writes. A partial page budget reports remaining work. See [Gmail sync guide](https://developers.google.com/workspace/gmail/api/guides/sync) and [history API reference](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list). Older schemas keep bounded refresh mode. The migration is not automatically applied.
- The account's existing update version guards simultaneous sync acquisition and completion; stale syncing state recovers after 15 minutes. This is not a durable distributed queue or fully fenced database lease. Push is best effort and its delivery is not guaranteed exactly once. Cached metadata can still race with direct mailbox actions; larger mailboxes need pagination, job scheduling, metrics and stronger fencing. Bootstrap imports only up to 100 recent inbox threads with rotating cache reconciliation, not complete historical mail.
- Unit and mock-provider/database tests cover page tokens, retries, expired cursors, old schemas, cursor advancement on saved data, batch failure, busy accounts, missing threads and UI token parity. Live Gmail, real Postgres migrations, mobile build/runtime, and end-to-end production auth remain dependent on a separate staging environment.


## Phase 4 / 5 / 6 — reminder reliability and opt-in scheduled delivery (20 December 2026)

- Replaced optimistic reminder completion/deletion with server-confirmed outcomes. PATCH validates boolean and UUID; missing rows return 404. Manual reminder forms preserve drafts after a failed request, prevent double-clicks while saving, and group due/next-24-hour/later/completed reminders. The tracker can save a future follow-up reminder from a confirmed record, preserving the source thread reference when available. Demo includes functional fictional reminders and tracker follow-ups sharing the exact live interface and theme, with no backend access. Android source now waits for reminder update/delete confirmation; native integration is unverified.
- Optional scheduled jobs use a separate cron-only route, an additive RLS-protected claim table, and a bounded due-reminder function. Both types remain disabled until explicit configuration. An owner-selected connected account sends a count-only daily email to itself after a chosen local hour. Reminder pushes contain a generic message without personal content. The owner view exposes configuration and recent outcomes.
- One durable claim per reminder ID and local digest day prevents duplicate attempts; provider timeouts, partial failures, or crashed claims are not blindly retried. This favors duplicate prevention over guaranteed delivery; inspect ambiguous outcomes manually. No production migration, cron setup, real Gmail send or device notification has been performed. See [scheduled delivery](SCHEDULED_DELIVERY.md) for operating instructions, limits, and staging plan.
