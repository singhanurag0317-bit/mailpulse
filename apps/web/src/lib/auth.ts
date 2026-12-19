import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

const COOKIE_NAME = 'mp_session';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Single-user gate for deployed instances.
 * If MAILPULSE_ACCESS_KEY is unset (local dev / demo mode), requests are allowed.
 */
export function verifyRequestAccess(req: NextRequest): boolean {
  const configured = process.env.MAILPULSE_ACCESS_KEY;
  if (!configured) return true;

  const headerKey = req.headers.get('x-mailpulse-key');
  if (headerKey && safeEqual(headerKey, configured)) return true;

  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (safeEqual(token, configured)) return true;
  }

  const cookieVal = req.cookies.get(COOKIE_NAME)?.value;
  if (cookieVal) {
    const expected = crypto.createHash('sha256').update(configured).digest('hex');
    if (safeEqual(cookieVal, expected)) return true;
  }

  return false;
}

export function createSessionCookieValue(): string {
  const configured = process.env.MAILPULSE_ACCESS_KEY || '';
  return crypto.createHash('sha256').update(configured).digest('hex');
}

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Unauthorized — unlock MailPulse with your access key.' },
    { status: 401 }
  );
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
