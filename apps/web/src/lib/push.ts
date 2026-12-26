import crypto from 'node:crypto';
import { getSupabaseAdmin } from './supabase';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getFcmAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(sa.private_key));
  const jwt = `${unsigned}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error('FCM token exchange failed');
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

function compact(value: string, limit: number) {
  const text = value.slice(0, 2048)
    .replace(/&(#\d{1,7}|#x[\da-f]{1,6}|amp|quot|lt|gt|apos|nbsp);/gi, (entity, code: string) => {
      const named: Record<string,string> = {amp:'&', quot:'"', lt:'<', gt:'>', apos:"'", nbsp:' '};
      if (!code.startsWith('#')) return named[code.toLowerCase()] ?? entity;
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2),16) : Number(code.slice(1));
      return n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '' : String.fromCodePoint(n);
    })
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  return text.slice(0, limit - 1).replace(/[\ud800-\udbff]$/, '').trimEnd() + '…';
}

export function mailPreview(sender: string, mailbox: string, subject: string, snippet: string) {
  const title = [compact(sender, 55) || 'New email', compact(mailbox, 40)].filter(Boolean).join(' · ');
  const body = [compact(subject, 65) || '(No subject)', compact(snippet, 110)].filter(Boolean).join('\n');
  return { title, body };
}

export async function sendNewMailNotification(opts: {
  threadId: string;
  receivedAt: string;
  title: string;
  body: string;
}): Promise<{ sent: number; skipped?: boolean }> {
  return sendDevicePush({
    title: opts.title,
    body: opts.body,
    data: { threadId: opts.threadId, kind: 'mail' },
    receivedAt: opts.receivedAt,
    highPriority: true,
  });
}

export async function sendReconnectNotification() {
  return sendDevicePush({
    title: 'MailPulse needs Gmail access',
    body: 'Sync paused for a mailbox. Reconnect it in MailPulse on the web.',
    data: { kind: 'reconnect' },
    highPriority: true,
  });
}

export async function sendReminderPushNotification(): Promise<{ sent: number; skipped?: boolean }> {
  // Notification surfaces can be visible on a lock screen; do not transmit
  // the reminder title, email, account, or any message contents.
  return sendDevicePush({
    title: 'MailPulse reminder',
    body: 'A saved reminder is due. Open MailPulse to review it.',
    data: { kind: 'reminder' },
    highPriority: true,
  });
}

function readFirebaseConfig() {
  const projectId = process.env.FCM_PROJECT_ID?.trim().replace(/^["']|["']$/g, '').trim();
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!projectId || !raw) return 'missing';
  // A pasted JSON string can be wrapped in quotes or contain literal PEM newlines.
  let sa: ServiceAccount;
  try {
    const value = raw.replace(/^['`]|['`]$/g, '');
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      const normalized = value.replace(/"private_key"\s*:\s*"([^"]*)"/g, (_, key: string) =>
        '"private_key":"' + key.replace(/\r?\n/g, '\\n') + '"');
      parsed = JSON.parse(normalized);
    }
    sa = typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
  } catch { return 'invalid-json'; }
  if (!sa?.client_email || typeof sa.private_key !== 'string' || !sa.project_id) return 'wrong-file';
  if (sa.project_id !== projectId) return 'project-mismatch';
  try {
    sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    if (crypto.createPrivateKey(sa.private_key).asymmetricKeyType !== 'rsa') return 'invalid-key';
    return {projectId, sa};
  } catch { return 'invalid-key'; }
}

function firebaseConfig() {
  const result = readFirebaseConfig();
  return typeof result === 'string' ? null : result;
}

export function pushConfigurationStatus() {
  const result = readFirebaseConfig();
  return typeof result === 'string' ? result : 'ready';
}

export function pushConfigured() {
  return Boolean(firebaseConfig());
}

// Verify sender permissions and the Android token without delivering a message.
export async function validateAndroidRegistration(token: string): Promise<boolean> {
  const config = firebaseConfig();
  if (!config) return false;
  const accessToken = await getFcmAccessToken(config.sa);
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${config.projectId}/messages:send`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ validate_only: true, message: { token, data: { kind: 'registration' } } }),
    }
  );
  return response.ok;
}

async function sendDevicePush(opts: { title: string; body: string; data: Record<string,string>; highPriority: boolean; targetToken?: string; receivedAt?: string }): Promise<{ sent: number; skipped?: boolean }> {
  const config = firebaseConfig();
  if (!config) return { sent: 0, skipped: true };
  const {projectId, sa} = config;

  const supabase = getSupabaseAdmin();
  let query = supabase.from('push_devices').select('token, platform').eq('platform', 'android');
  if (opts.targetToken) query = query.eq('token', opts.targetToken);
  // Never send a newly registered phone historical inbox alerts.
  if (opts.receivedAt) query = query.lte('created_at', opts.receivedAt);
  const { data: devices, error } = await query.order('last_seen_at', { ascending: false }).limit(20);
  if (error) throw new Error('Could not read push devices');
  if (!devices?.length) {
    return { sent: 0, skipped: true };
  }


  const accessToken = await getFcmAccessToken(sa);
  let sent = 0;

  for (let i = 0; i < devices.length; i += 5) {
    const batch = devices.slice(i, i + 5);
    await Promise.all(batch.map(async device => {
    try {
      const res = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: {
                title: opts.title.slice(0, 150),
                body: opts.body.slice(0, 180),
              },
              data: opts.data,
              android: {
                notification: { channel_id: 'priority' },
                priority: opts.highPriority ? 'high' : 'normal',
              },
            },
          }),
        }
      );
      if (res.ok) sent += 1;
    } catch {
      // A provider failure must not stop delivery to the remaining devices.
    }
    }));
  }

  return { sent };
}

export async function testDevicePush(targetToken: string) {
  if (!targetToken) throw new Error('Missing device');
  return sendDevicePush({
    targetToken, title: 'MailPulse test', body: 'New mail alerts can reach this phone.',
    highPriority: true, data: { kind: 'test' },
  });
}
