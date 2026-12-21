import {createPublicKey, verify} from 'node:crypto';
import type {JsonWebKey} from 'node:crypto';

type Key = JsonWebKey & {kid?: string; alg?: string; use?: string};
let cached: {keys: Key[]; until: number} | undefined;
async function googleKeys(): Promise<Key[]> {
  if (cached && cached.until > Date.now()) return cached.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
    signal: AbortSignal.timeout(5000), redirect:'error', cache:'no-store',
  });
  if (!res.ok) throw new Error('Provider unavailable');
  const {keys} = await res.json();
  if (!Array.isArray(keys)) throw new Error('Missing signing keys');
  cached = {keys, until: Date.now() + 300000};
  return keys;
}

export async function validEventIdentity(auth: string | null, email: string, audience: string,
  loadKeys = googleKeys, now = Math.floor(Date.now()/1000)) {
  if (!email.endsWith('.iam.gserviceaccount.com') || !audience.startsWith('https://') ||
      !auth?.startsWith('Bearer ') || auth.length > 16000) return false;
  try {
    const parts = auth.slice(7).split('.');
    if (parts.length !== 3 || parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p))) return false;
    const [h,p,sig] = parts;
    const header = JSON.parse(Buffer.from(h,'base64url').toString());
    const body = JSON.parse(Buffer.from(p,'base64url').toString());
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.crit ||
        !['accounts.google.com','https://accounts.google.com'].includes(body.iss) ||
        body.aud !== audience || body.email !== email || body.email_verified !== true ||
        !Number.isSafeInteger(body.iat) || !Number.isSafeInteger(body.exp) ||
        body.exp <= now || body.iat > now+30 || body.exp <= body.iat || body.exp-body.iat > 3700 ||
        (body.nbf !== undefined && (!Number.isSafeInteger(body.nbf) || body.nbf > now+30))) return false;
    const key = (await loadKeys()).find(k=>k.kid===header.kid && k.kty==='RSA' && k.alg==='RS256' && k.use==='sig');
    if (!key) return false;
    return verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key,format:'jwk'}),Buffer.from(sig,'base64url'));
  } catch { return false; }
}

export function eventMailbox(envelope: unknown, subscription: string): string | null {
  try {
    const event = envelope as { subscription:string; message:{data:string} };
    if (!subscription || subscription !== event.subscription || typeof event.message.data !== 'string' ||
        event.message.data.length > 4096) return null;
    const { emailAddress, historyId } = JSON.parse(Buffer.from(event.message.data,'base64').toString());
    if (typeof emailAddress !== 'string' || emailAddress.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(emailAddress)
        || !['string','number'].includes(typeof historyId) || !/^\d+$/.test(String(historyId))) return null;
    // Only Gmail history.list may advance the stored cursor, never a delivery hint.
    return emailAddress;
  } catch { return null; }
}
