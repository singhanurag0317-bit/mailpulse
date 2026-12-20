import crypto from 'node:crypto';
import { getSupabaseAdmin } from './supabase';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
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
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(sa.private_key));
  const jwt = `${unsigned}.${signature}`;

  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`FCM token exchange failed: ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function sendPriorityPushNotification(opts: {
  title: string;
  body: string;
  threadId: string;
  priorityTier: string;
}): Promise<{ sent: number; skipped?: boolean }> {
  return sendDevicePush({
    title: `[${opts.priorityTier}] ${opts.title}`,
    body: opts.body,
    data: { threadId: opts.threadId, priorityTier: opts.priorityTier },
    highPriority: opts.priorityTier === 'P1',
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

async function sendDevicePush(opts: { title: string; body: string; data: Record<string,string>; highPriority: boolean }): Promise<{ sent: number; skipped?: boolean }> {
  const projectId = process.env.FCM_PROJECT_ID;
  const rawSa = process.env.FCM_SERVICE_ACCOUNT_JSON;
  if (!projectId || !rawSa) {
    return { sent: 0, skipped: true };
  }

  const supabase = getSupabaseAdmin();
  const { data: devices, error } = await supabase.from('push_devices').select('token, platform').order('last_seen_at', { ascending: false }).limit(20);
  if (error) throw new Error('Could not read push devices');
  if (!devices?.length) {
    return { sent: 0, skipped: true };
  }

  const sa = JSON.parse(rawSa) as ServiceAccount;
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
