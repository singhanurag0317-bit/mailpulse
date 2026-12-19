import { NextRequest, NextResponse } from 'next/server';
import {
  createSessionCookieValue,
  SESSION_COOKIE_NAME,
  verifyRequestAccess,
} from '@/lib/auth';

export async function GET(req: NextRequest) {
  return NextResponse.json({
    required: Boolean(process.env.MAILPULSE_ACCESS_KEY),
    unlocked: verifyRequestAccess(req),
  });
}

export async function POST(req: NextRequest) {
  const configured = process.env.MAILPULSE_ACCESS_KEY;
  if (!configured) {
    return NextResponse.json({ unlocked: true, required: false });
  }
  const body = (await req.json().catch(() => ({}))) as { key?: string };
  if (!body.key || body.key !== configured) {
    return NextResponse.json({ error: 'Invalid access key' }, { status: 401 });
  }

  const res = NextResponse.json({ unlocked: true, required: true });
  res.cookies.set(SESSION_COOKIE_NAME, createSessionCookieValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
