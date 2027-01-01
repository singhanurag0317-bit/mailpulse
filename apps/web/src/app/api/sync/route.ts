import { NextRequest, NextResponse } from 'next/server';
import { safeEqual, unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { verifyGitHubSyncAuthorization } from '@/lib/github-sync-auth';
import { isLiveMode } from '@/lib/env';
import { summarizeSync } from '@/lib/sync-results';
import { syncAllGmailAccounts } from '@/lib/sync-engine';

function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.SYNC_CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('x-sync-secret');
  const auth = req.headers.get('authorization');
  return Boolean((header && safeEqual(header, secret)) || (auth && safeEqual(auth, `Bearer ${secret}`)));
}

export async function POST(req: NextRequest) {
  const secretCron = isCronAuthorized(req);
  const github = !secretCron && await verifyGitHubSyncAuthorization(req.headers.get('authorization'));
  const cron = secretCron || github;
  if (!cron && !verifyRequestAccess(req)) {
    return unauthorizedResponse();
  }

  if (!isLiveMode()) {
    return NextResponse.json(
      { ok: false, mode: 'setup', error: 'Connect Supabase and Google OAuth first.' },
      { status: 400 }
    );
  }

  try {
    // Foreground fallback should not re-read every healthy mailbox because
    // one account is stale. Keep cron repair runs and manual refresh intact.
    const automatic = !cron && req.nextUrl.searchParams.get('automatic') === '1';
    const results = await syncAllGmailAccounts({
      backup: automatic || (github && req.headers.get('x-mailpulse-backup') === '1'),
      incrementalOnly: automatic,
      fullRefresh: !cron && !automatic,
    });
    const summary = summarizeSync(results);
    const error = summary.accountsChecked === 0 ? 'No Gmail accounts connected.' : undefined;
    return NextResponse.json({ ...summary, ...(github ? { alreadyCurrent: results.filter(r => r.alreadyCurrent).length } : {}), mode: 'live', ...(!cron ? { results } : {}), ...(error ? { error } : {}) }, { status: error ? 409 : summary.ok ? 200 : 207, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json(
      { error: 'Sync failed. Check connection and retry.' },
      { status: 500 }
    );
  }
}
