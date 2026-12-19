import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { syncAllGmailAccounts } from '@/lib/sync-engine';

function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.SYNC_CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('x-sync-secret');
  const auth = req.headers.get('authorization');
  return header === secret || auth === `Bearer ${secret}`;
}

export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req) && !verifyRequestAccess(req)) {
    return unauthorizedResponse();
  }

  if (!isLiveMode()) {
    return NextResponse.json(
      { ok: false, mode: 'setup', error: 'Connect Supabase and Google OAuth first.' },
      { status: 400 }
    );
  }

  try {
    const results = await syncAllGmailAccounts();
    return NextResponse.json({ ok: true, mode: 'live', results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Sync failed' },
      { status: 500 }
    );
  }
}
