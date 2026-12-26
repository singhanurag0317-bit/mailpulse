import { NextRequest, NextResponse } from 'next/server';
import { verifyRequestAccess } from '@/lib/auth';
import { encryptSecret } from '@/lib/crypto';
import { getAppUrl, isLiveMode } from '@/lib/env';
import { exchangeCodeForTokens, fetchGoogleProfile } from '@/lib/gmail';
import { getSupabaseAdmin } from '@/lib/supabase';
import { syncAllGmailAccounts } from '@/lib/sync-engine';

const DEFAULT_COLORS = ['#22d3ee', '#34d399', '#f59e0b', '#a78bfa', '#fb7185'];

export async function GET(req: NextRequest) {
  const baseUrl = getAppUrl();
  if (!isLiveMode()) {
    return NextResponse.redirect(`${baseUrl}/?oauth=unconfigured`);
  }

  if (!verifyRequestAccess(req)) {
    return NextResponse.redirect(`${baseUrl}/?oauth=locked`);
  }

  const code = req.nextUrl.searchParams.get('code');
  const stateRaw = req.nextUrl.searchParams.get('state');
  const errParam = req.nextUrl.searchParams.get('error');

  if (errParam || !code || !stateRaw) {
    return NextResponse.redirect(`${baseUrl}/?oauth=cancelled`);
  }

  try {
    const state = JSON.parse(Buffer.from(stateRaw, 'base64url').toString('utf8')) as {
      nonce: string;
      label?: string;
      color?: string;
    };
    const storedNonce = req.cookies.get('mp_oauth_nonce')?.value;
    if (!storedNonce || storedNonce !== state.nonce) {
      return NextResponse.redirect(`${baseUrl}/?oauth=state_mismatch`);
    }

    const tokens = await exchangeCodeForTokens(code);
    if (!tokens.refresh_token) {
      return NextResponse.redirect(`${baseUrl}/?oauth=no_refresh_token`);
    }

    const profile = await fetchGoogleProfile(tokens.access_token);
    const supabase = getSupabaseAdmin();

    const { count } = await supabase
      .from('email_accounts')
      .select('*', { count: 'exact', head: true });

    const color =
      state.color || DEFAULT_COLORS[(count || 0) % DEFAULT_COLORS.length];
    const label =
      (state.label || '').trim() ||
      (profile.email.split('@')[0] || 'Gmail').slice(0, 14);

    const { error } = await supabase.from('email_accounts').upsert(
      {
        email: profile.email.toLowerCase(),
        label,
        color,
        provider: 'gmail',
        encrypted_refresh_token: encryptSecret(tokens.refresh_token),
        sync_status: 'ok',
        sync_error: null,
      },
      { onConflict: 'email' }
    );

    if (error) throw error;

    // Trigger initial sync right away (non-fatal if timeout hits on cold start)
    await syncAllGmailAccounts({ mailbox: profile.email.toLowerCase() }).catch(() => undefined);

    const res = NextResponse.redirect(`${baseUrl}/?oauth=connected`);
    res.cookies.delete('mp_oauth_nonce');
    return res;
  } catch (err) {
    console.error('OAuth callback failed');
    return NextResponse.redirect(`${baseUrl}/?oauth=error`);
  }
}
