import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isGoogleOAuthConfigured } from '@/lib/env';
import { buildGoogleOAuthUrl } from '@/lib/gmail';

export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, and TOKEN_ENCRYPTION_KEY in .env.local.',
      },
      { status: 400 }
    );
  }

  const label = req.nextUrl.searchParams.get('label') || '';
  const color = req.nextUrl.searchParams.get('color') || '#22d3ee';
  const nonce = crypto.randomBytes(12).toString('hex');
  const state = Buffer.from(JSON.stringify({ nonce, label, color })).toString('base64url');

  const res = NextResponse.redirect(buildGoogleOAuthUrl(state));
  res.cookies.set('mp_oauth_nonce', nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
  return res;
}
