import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isLiveMode } from './env';

const COOKIE_NAME = 'mp_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/** A live installation must have an access key; only the credential-free setup is open. */
export function requiresAccessKey(): boolean {
  return Boolean(process.env.MAILPULSE_ACCESS_KEY) || isLiveMode();
}

export function checkAccessKey(key: string): boolean {
  const configured = process.env.MAILPULSE_ACCESS_KEY;
  return Boolean(configured && safeEqual(key, configured));
}

function signSession(payload: string, key: string): string {
  return crypto.createHmac('sha256', key).update('mailpulse-session-v1:' + payload).digest('base64url');
}

function verifySession(value: string, key: string): boolean {
  const [expiry, nonce, signature, ...extra] = value.split('.');
  if (extra.length || !/^\d{1,12}$/.test(expiry ?? '') || !/^[a-f0-9]{32}$/.test(nonce ?? '') || !signature) return false;
  const now = Math.floor(Date.now() / 1000);
  const expires = Number(expiry);
  if (expires <= now || expires > now + SESSION_MAX_AGE_SECONDS) return false;
  return safeEqual(signature, signSession(`${expiry}.${nonce}`, key));
}

/** Single-owner gate; explicit key headers accommodate the native mobile client. */
export function verifyRequestAccess(req: NextRequest): boolean {
  const configured = process.env.MAILPULSE_ACCESS_KEY;
  if (!configured) return !requiresAccessKey();

  const headerKey = req.headers.get('x-mailpulse-key');
  if (headerKey && checkAccessKey(headerKey)) return true;
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ') && checkAccessKey(authHeader.slice(7).trim())) return true;

  const cookieVal = req.cookies.get(COOKIE_NAME)?.value;
  return Boolean(cookieVal && verifySession(cookieVal, configured));
}

export function createSessionCookieValue(): string {
  const configured = process.env.MAILPULSE_ACCESS_KEY;
  if (!configured) throw new Error('Access key is not configured');
  const expiry = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${expiry}.${crypto.randomBytes(16).toString('hex')}`;
  return `${payload}.${signSession(payload, configured)}`;
}

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Unauthorized — unlock MailPulse with your access key.' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } }
  );
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
