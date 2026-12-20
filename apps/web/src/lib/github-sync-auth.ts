import { createPublicKey, verify } from 'node:crypto';

// Workload identity for this installation only. This is not owner access.
const ISSUER = 'https://token.actions.githubusercontent.com';
export const SYNC_AUDIENCE = 'https://mailpulse-omega.vercel.app/api/sync';
const REPO = 'singhanurag0317-bit/mailpulse';
const OWNER_ID = '225351435';
const REPO_ID = '1502939835';
const REF = 'refs/heads/main';
const WORKFLOW_REF = `${REPO}/.github/workflows/background-sync.yml@${REF}`;
const SUBJECTS = new Set([
  `repo:${REPO}:ref:${REF}`,
  `repo:singhanurag0317-bit@${OWNER_ID}/mailpulse@${REPO_ID}:ref:${REF}`,
]);
const EVENTS = new Set(['schedule', 'workflow_dispatch', 'push']);

type Claims = Record<string, unknown>;
type Key = { kid?: unknown; kty?: unknown; n?: unknown; e?: unknown; alg?: unknown; use?: unknown };
type KeyLoader = () => Promise<Key[]>;
let cached: { expires: number; keys: Key[] } | undefined;

async function loadGitHubKeys(): Promise<Key[]> {
  if (cached && cached.expires > Date.now()) return cached.keys;
  const response = await fetch(`${ISSUER}/.well-known/jwks`, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Unable to load identity keys');
  const body = await response.json();
  if (!Array.isArray(body.keys)) throw new Error('Invalid identity keys');
  cached = { expires: Date.now() + 5 * 60 * 1000, keys: body.keys };
  return cached.keys;
}

function parseObject(encoded: string): Claims {
  const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid token');
  return parsed;
}

function validTime(claims: Claims, now: number): boolean {
  const { exp, iat, nbf } = claims;
  if (typeof exp !== 'number' || typeof iat !== 'number' || typeof nbf !== 'number' ||
      !Number.isSafeInteger(exp) || !Number.isSafeInteger(iat) || !Number.isSafeInteger(nbf)) return false;
  return exp > now && iat <= now + 30 && nbf <= now + 30 &&
    exp > iat && exp > nbf && exp - iat <= 600 && iat >= now - 600;
}

/** Validate signed GitHub OIDC tokens with a fixed issuer, audience and workflow identity. */
export async function verifyGitHubSyncToken(
  token: string,
  options: { now?: number; loadKeys?: KeyLoader } = {},
): Promise<boolean> {
  try {
    if (token.length > 16384) return false;
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
    const [encodedHeader, encodedClaims, signature] = parts;
    const header = parseObject(encodedHeader);
    if (header.alg !== 'RS256' || (header.typ !== undefined && header.typ !== 'JWT') ||
        typeof header.kid !== 'string' || !/^[A-Za-z0-9_.-]{1,200}$/.test(header.kid) ||
        'jku' in header || 'x5u' in header || 'jwk' in header || 'crit' in header) return false;
    const claims = parseObject(encodedClaims);
    if (claims.iss !== ISSUER || claims.aud !== SYNC_AUDIENCE ||
        claims.repository !== REPO || claims.repository_owner_id !== OWNER_ID ||
        claims.repository_id !== REPO_ID || claims.repository_owner !== 'singhanurag0317-bit' ||
        claims.workflow_ref !== WORKFLOW_REF || claims.ref !== REF || claims.ref_type !== 'branch' ||
        claims.runner_environment !== 'github-hosted' || typeof claims.event_name !== 'string' ||
        !EVENTS.has(claims.event_name) || typeof claims.sub !== 'string' || !SUBJECTS.has(claims.sub) ||
        !validTime(claims, options.now ?? Math.floor(Date.now() / 1000))) return false;

    // Never trust key URLs or embedded public keys supplied by the caller.
    const keys = await (options.loadKeys ?? loadGitHubKeys)();
    const matches = keys.filter(key => key?.kid === header.kid);
    if (matches.length !== 1) return false;
    const key = matches[0];
    if (key.kty !== 'RSA' || typeof key.n !== 'string' || typeof key.e !== 'string' ||
        (key.alg !== undefined && key.alg !== 'RS256') || (key.use !== undefined && key.use !== 'sig')) return false;
    const publicKey = createPublicKey({ key: { kty: 'RSA', n: key.n, e: key.e }, format: 'jwk' });
    if ((publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return false;
    return verify('RSA-SHA256', Buffer.from(`${encodedHeader}.${encodedClaims}`), publicKey, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

export async function verifyGitHubSyncAuthorization(authorization: string | null): Promise<boolean> {
  // On Vercel, only the production environment may accept the scheduled identity.
  if (process.env.VERCEL_ENV !== 'production' || !authorization?.startsWith('Bearer ')) return false;
  return verifyGitHubSyncToken(authorization.slice(7));
}
