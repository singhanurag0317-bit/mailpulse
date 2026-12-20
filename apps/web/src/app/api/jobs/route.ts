import { NextRequest, NextResponse } from 'next/server';
import { safeEqual, unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { scheduledConfig } from '@/lib/reminder-schedule';
import { processScheduledDelivery } from '@/lib/scheduled-delivery';
import { getSupabaseAdmin } from '@/lib/supabase';

function cronAuthorized(req: NextRequest) {
  const secret = process.env.SYNC_CRON_SECRET;
  const auth = req.headers.get('authorization');
  const supplied = req.headers.get('x-sync-secret') || (auth?.startsWith('Bearer ') ? auth.slice(7) : undefined);
  return Boolean(secret && supplied && safeEqual(secret, supplied));
}

/** Owner-visible configuration and recent outcomes, never credentials or job keys. */
export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  const base = { cronConfigured: Boolean(process.env.SYNC_CRON_SECRET), live: isLiveMode() };
  try {
    const config = scheduledConfig(process.env);
    const status = { ...base, pushEnabled: config.pushEnabled, digestEnabled: config.digestEnabled, digestZone: config.digestZone, digestHour: config.digestHour };
    if (!base.live || (!config.pushEnabled && !config.digestEnabled)) return NextResponse.json({ ...status, state: 'disabled', recent: [] });
    const { data, error } = await getSupabaseAdmin().from('mailpulse_job_runs').select('kind, status, created_at, finished_at')
      .order('created_at', { ascending: false }).limit(10);
    if (error) return NextResponse.json({ ...status, state: 'unavailable', recent: [] });
    return NextResponse.json({ ...status, state: base.cronConfigured ? 'configured' : 'unavailable', recent: data || [] });
  } catch {
    return NextResponse.json({ ...base, state: 'configuration-error', recent: [] });
  }
}

/** Separate cron-only endpoint; no manual unlock session can send scheduled mail. */
export async function POST(req: NextRequest) {
  if (!cronAuthorized(req)) return unauthorizedResponse();
  if (!isLiveMode() || !process.env.MAILPULSE_ACCESS_KEY) return NextResponse.json({ error: 'Live owner-gated setup required.' }, { status: 503 });
  try {
    const config = scheduledConfig(process.env);
    const summary = await processScheduledDelivery(config);
    // Cron health monitoring sees transport failure when an outcome is uncertain.
    return NextResponse.json(summary, { status: summary.ok ? 200 : 503 });
  } catch {
    return NextResponse.json({ error: 'Scheduled delivery failed. Check configuration and the job record before retrying.' }, { status: 503 });
  }
}
