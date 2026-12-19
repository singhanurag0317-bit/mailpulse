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
  const projectId = process.env.FCM_PROJECT_ID;
  const rawSa = process.env.FCM_SERVICE_ACCOUNT_JSON;
  if (!projectId || !rawSa) {
    return { sent: 0, skipped: true };
  }

  const supabase = getSupabaseAdmin();
  const { data: devices } = await supabase.from('push_devices').select('token, platform');
  if (!devices?.length) {
    return { sent: 0 };
  }

  const sa = JSON.parse(rawSa) as ServiceAccount;
  const accessToken = await getFcmAccessToken(sa);
  let sent = 0;

  for (const device of devices) {
    try {
      const res = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: {
                title: `[${opts.priorityTier}] ${opts.title}`,
                body: opts.body.slice(0, 180),
              },
              data: {
                threadId: opts.threadId,
                priorityTier: opts.priorityTier,
              },
              android: {
                priority: opts.priorityTier === 'P1' ? 'high' : 'normal',
              },
            },
          }),
        }
      );
      if (res.ok) sent += 1;
    } catch {
      // Skip invalid tokens without breaking sync
    }
  }

  return { sent };
}
