import { NextResponse } from 'next/server';
import { isGoogleOAuthConfigured, isLiveMode, isSupabaseConfigured } from '@/lib/env';

export async function GET() {
  return NextResponse.json({
    ok: true,
    mode: isLiveMode() ? 'live' : 'setup',
    supabaseConfigured: isSupabaseConfigured(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    encryptionKeyConfigured: Boolean(process.env.TOKEN_ENCRYPTION_KEY),
    accessKeyRequired: Boolean(process.env.MAILPULSE_ACCESS_KEY),
    timestamp: new Date().toISOString(),
  });
}
