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

export async function sendNewMailNotification(opts: {
  threadId: string;
  receivedAt: string;
}): Promise<{ sent: number; skipped?: boolean }> {
  return sendDevicePush({
    title: 'MailPulse · New email',
    body: 'Open MailPulse to read your new message.',
    data: { threadId: opts.threadId, kind: 'mail' },
    receivedAt: opts.receivedAt,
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

function firebaseConfig() {
  const projectId = process.env.FCM_PROJECT_ID?.trim();
  if (!projectId || !process.env.FCM_SERVICE_ACCOUNT_JSON) return null;
  try {
    const sa: ServiceAccount = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
    if (sa.project_id !== projectId || !sa.client_email || !sa.private_key) return null;
    if (crypto.createPrivateKey(sa.private_key).asymmetricKeyType !== 'rsa') return null;
    return {projectId, sa};
  } catch { return null; }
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

async function sendDevicePush(opts: { title: string; body: string; data: Record<string,string>; highPriority: boolean; receivedAt?: string }): Promise<{ sent: number; skipped?: boolean }> {
  const config = firebaseConfig();
  if (!config) return { sent: 0, skipped: true };
  const {projectId, sa} = config;

  const supabase = getSupabaseAdmin();
  let query = supabase.from('push_devices').select('token, platform').eq('platform', 'android');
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
