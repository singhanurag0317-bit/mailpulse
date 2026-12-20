import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { summarizeSync } from '@/lib/sync-results';
import { syncAllGmailAccounts } from '@/lib/sync-engine';

function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.SYNC_CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('x-sync-secret');
  const auth = req.headers.get('authorization');
  return header === secret || auth === `Bearer ${secret}`;
}

export async function POST(req: NextRequest) {
  const cron = isCronAuthorized(req);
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
    const results = await syncAllGmailAccounts({ fullRefresh: !cron && req.nextUrl.searchParams.get('automatic') !== '1' });
    const summary = summarizeSync(results);
    const error = summary.accountsChecked === 0 ? 'No Gmail accounts connected.' : undefined;
    return NextResponse.json({ ...summary, mode: 'live', results, ...(error ? { error } : {}) }, { status: error ? 409 : summary.ok ? 200 : 207 });
  } catch (err) {
    return NextResponse.json(
      { error: 'Sync failed. Check connection and retry.' },
      { status: 500 }
    );
  }
}
