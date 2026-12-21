import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { isLiveMode } from '@/lib/env';
import { syncAllGmailAccounts } from '@/lib/sync-engine';
import { summarizeSync } from '@/lib/sync-results';

export const maxDuration = 60;

// A single-use, database-generated ticket authorizes one sync, never inbox reads.
export async function POST(req: NextRequest) {
  const ticket = req.headers.get('x-mailpulse-tick') || '';
  if (process.env.VERCEL_ENV !== 'production' || !isLiveMode() ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ticket)) {
    return new NextResponse(null, { status: 401 });
  }
  try {
    const { data, error } = await getSupabaseAdmin().from('mailpulse_sync_ticks')
      .delete().eq('ticket', ticket).gt('expires_at', new Date().toISOString()).select('reconcile').maybeSingle();
    if (error) return new NextResponse(null, { status: 503 });
    if (!data) return new NextResponse(null, { status: 401 });
    const results = await syncAllGmailAccounts({ incrementalOnly: !data.reconcile });
    const summary = summarizeSync(results);
    return NextResponse.json({ ...summary, notified: results.reduce((n,r) => n + r.notified, 0) },
      {status: summary.ok ? 200 : 207, headers: {'Cache-Control':'no-store'}});
  } catch { return new NextResponse(null, { status: 503 }); }
}
