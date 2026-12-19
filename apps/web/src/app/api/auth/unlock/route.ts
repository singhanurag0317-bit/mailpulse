import { NextRequest, NextResponse } from 'next/server';
import {
  checkAccessKey,
  createSessionCookieValue,
  requiresAccessKey,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifyRequestAccess,
} from '@/lib/auth';

export async function GET(req: NextRequest) {
  return NextResponse.json({
    required: requiresAccessKey(),
    unlocked: verifyRequestAccess(req),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!requiresAccessKey()) {
    return NextResponse.json({ unlocked: true, required: false });
  }
  if (!process.env.MAILPULSE_ACCESS_KEY) {
    return NextResponse.json({ error: 'Live MailPulse requires a configured access key.' }, { status: 503 });
  }
  const body = (await req.json().catch(() => null)) as { key?: unknown } | null;
  if (typeof body?.key !== 'string' || !checkAccessKey(body.key)) {
    return NextResponse.json({ error: 'Invalid access key' }, { status: 401 });
  }

  const res = NextResponse.json({ unlocked: true, required: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(SESSION_COOKIE_NAME, createSessionCookieValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ unlocked: false }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
