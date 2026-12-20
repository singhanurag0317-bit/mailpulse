import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();

  if (!isLiveMode()) {
    return NextResponse.json({ mode: 'setup', accounts: [] });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('email_accounts')
    .select('id, email, label, color, provider, last_synced_at, sync_status, sync_error')
    .order('created_at', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    mode: 'live',
    accounts: (data || []).map((a) => ({
      id: a.id,
      email: a.email,
      label: a.label,
      color: a.color,
      provider: a.provider,
      lastSyncedAt: a.last_synced_at,
      syncStatus: a.sync_status,
      syncError: a.sync_error,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function DELETE(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json({ error: 'No accounts connected yet.' }, { status: 400 });
  }

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing account id' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('email_accounts').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
