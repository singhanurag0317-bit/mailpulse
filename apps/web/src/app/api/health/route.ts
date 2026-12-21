import { pushConfigurationStatus } from '@/lib/push';
import { requiresAccessKey } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { isGoogleOAuthConfigured, isLiveMode, isSupabaseConfigured } from '@/lib/env';

export async function GET() {
  const pushStatus = pushConfigurationStatus();
  return NextResponse.json({
    ok: true,
    revision: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || null,
    mode: isLiveMode() ? 'live' : 'setup',
    pushConfigured: pushStatus === 'ready',
    pushStatus,
    supabaseConfigured: isSupabaseConfigured(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    encryptionKeyConfigured: Boolean(process.env.TOKEN_ENCRYPTION_KEY),
    accessKeyRequired: requiresAccessKey(),
    timestamp: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
