import { AttachmentMeta, ThreadMessage } from '@mailpulse/shared';
import { collectHistory, gmailRead, type HistoryPage } from './gmail-sync';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';

export const GMAIL_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
].join(' ');

export function buildGoogleOAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: process.env.GOOGLE_REDIRECT_URI || '',
    response_type: 'code',
    scope: GMAIL_SCOPES,
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirect_uri: process.env.GOOGLE_REDIRECT_URI || '',
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${await res.text()}`);
  }
  return res.json();
}

export class GmailTokenError extends Error {
  constructor(public readonly reconnect: boolean) {
    super(reconnect ? 'Gmail authorization needs reconnecting' : 'Gmail token refresh failed');
  }
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new GmailTokenError(error?.error === 'invalid_grant');
  }
  const data = (await res.json()) as { access_token: string };
  if (!data.access_token) throw new GmailTokenError(false);
  return data.access_token;
}

export async function fetchGoogleProfile(accessToken: string): Promise<{
  email: string;
  name?: string;
}> {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google user profile: ${await res.text()}`);
  }
  return res.json();
}

function decodeBase64Url(data?: string): string {
  if (!data) return '';
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function encodeBase64Url(str: string): string {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

export interface GmailMessageRaw {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { size?: number; data?: string; attachmentId?: string };
    parts?: GmailPart[];
  };
}

export interface GmailThreadRaw {
  id: string;
  historyId?: string;
  messages?: GmailMessageRaw[];
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  const target = name.toLowerCase();
  return headers?.find((h) => h.name.toLowerCase() === target)?.value || '';
}

export function parseSender(rawFrom: string): { name: string; email: string } {
  const match = rawFrom.match(/^(?:"?([^"<]*)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || '').trim() || match[2].trim(),
      email: match[2].trim().toLowerCase(),
    };
  }
  const email = rawFrom.trim().toLowerCase();
  return { name: email.split('@')[0] || email, email };
}

function walkParts(
  part: GmailPart | undefined,
  messageId: string,
  acc: { text: string; html: string; attachments: AttachmentMeta[] }
) {
  if (!part) return;
  if (part.filename && part.body?.attachmentId) {
    acc.attachments.push({
      id: part.body.attachmentId,
      filename: part.filename,
      mimeType: part.mimeType || 'application/octet-stream',
      sizeBytes: part.body.size || 0,
      messageId,
    });
  } else if (part.mimeType === 'text/plain' && part.body?.data && !acc.text) {
    acc.text = decodeBase64Url(part.body.data);
  } else if (part.mimeType === 'text/html' && part.body?.data && !acc.html) {
    acc.html = decodeBase64Url(part.body.data);
  }

  if (part.parts) {
    for (const child of part.parts) {
      walkParts(child, messageId, acc);
    }
  }
}

export function parseGmailMessage(msg: GmailMessageRaw): ThreadMessage {
  const headers = msg.payload?.headers;
  const from = parseSender(getHeader(headers, 'From'));
  const toRaw = getHeader(headers, 'To');
  const ccRaw = getHeader(headers, 'Cc');
  const acc = { text: '', html: '', attachments: [] as AttachmentMeta[] };

  walkParts(msg.payload as GmailPart, msg.id, acc);

  if (!acc.text && acc.html) {
    acc.text = acc.html
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return {
    id: msg.id,
    gmailMessageId: msg.id,
    fromName: from.name,
    fromEmail: from.email,
    to: toRaw ? toRaw.split(',').map((s) => s.trim()).filter(Boolean) : [],
    cc: ccRaw ? ccRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    subject: getHeader(headers, 'Subject') || '(No subject)',
    date: msg.internalDate
      ? new Date(Number(msg.internalDate)).toISOString()
      : new Date().toISOString(),
    bodyText: acc.text || msg.snippet || '',
    bodyHtml: acc.html || undefined,
    attachments: acc.attachments,
  };
}

export async function gmailListThreadIds(
  accessToken: string,
  maxResults = 40,
  query = 'in:inbox'
): Promise<string[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
    q: query,
  });
  const data = await gmailRead<{ threads?: { id: string }[] }>(`${GMAIL_API}/threads?${params.toString()}`, accessToken);
  return (data.threads || []).map((t) => t.id);
}

export async function gmailGetThread(
  accessToken: string,
  threadId: string,
  format: 'metadata' | 'full' = 'full'
): Promise<GmailThreadRaw> {
  const params = new URLSearchParams({ format });
  return gmailRead<GmailThreadRaw>(`${GMAIL_API}/threads/${encodeURIComponent(threadId)}?${params.toString()}`, accessToken);
}

export async function gmailGetHistoryId(accessToken: string): Promise<string> {
  const profile = await gmailRead<{ historyId: string }>(`${GMAIL_API}/profile`, accessToken);
  if (typeof profile.historyId !== 'string' || !/^[0-9]+$/.test(profile.historyId)) throw new Error('Missing Gmail history checkpoint');
  return profile.historyId;
}

export async function gmailGetHistoryDelta(accessToken: string, start: string) {
  return collectHistory(start, async (historyId, pageToken) => {
    const params = new URLSearchParams({ startHistoryId: historyId, maxResults: '50' });
    if (pageToken) params.set('pageToken', pageToken);
    return gmailRead<HistoryPage>(`${GMAIL_API}/history?${params.toString()}`, accessToken);
  });
}

export async function gmailModifyThreadLabels(
  accessToken: string,
  threadId: string,
  addLabelIds: string[],
  removeLabelIds: string[]
): Promise<void> {
  const res = await fetch(`${GMAIL_API}/threads/${threadId}/modify`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ addLabelIds, removeLabelIds }),
  });
  if (!res.ok) {
    throw new Error(`Gmail modify labels failed: ${await res.text()}`);
  }
}

export async function gmailTrashThread(accessToken: string, threadId: string): Promise<void> {
  const res = await fetch(`${GMAIL_API}/threads/${threadId}/trash`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Gmail trash thread failed: ${await res.text()}`);
  }
}

export async function gmailSendMessage(
  accessToken: string,
  opts: {
    fromEmail: string;
    to: string;
    cc?: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
  }
): Promise<{ id: string; threadId: string }> {
  const lines = [
    `From: ${opts.fromEmail}`,
    `To: ${opts.to}`,
    ...(opts.cc ? [`Cc: ${opts.cc}`] : []),
    `Subject: =?UTF-8?B?${Buffer.from(opts.subject, 'utf8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    ...(opts.inReplyTo ? [`In-Reply-To: ${opts.inReplyTo}`] : []),
    ...(opts.references ? [`References: ${opts.references}`] : []),
    '',
    opts.body,
  ];

  const raw = encodeBase64Url(lines.join('\r\n'));
  const res = await fetch(`${GMAIL_API}/messages/send`, {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw,
      ...(opts.threadId ? { threadId: opts.threadId } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(`Gmail send failed: ${await res.text()}`);
  }
  return res.json();
}

export async function gmailDownloadAttachment(
  accessToken: string,
  messageId: string,
  attachmentId: string
): Promise<Buffer> {
  const res = await fetch(
    `${GMAIL_API}/messages/${messageId}/attachments/${attachmentId}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Gmail attachment download failed: ${await res.text()}`);
  }
  const data = (await res.json()) as { data: string };
  const normalized = data.data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64');
}

export async function gmailStartWatch(
  accessToken: string,
  topicName: string
): Promise<{ historyId: string; expiration: string }> {
  const res = await fetch(`${GMAIL_API}/watch`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      labelIds: ['INBOX'],
      labelFilterBehavior: 'INCLUDE',
      topicName,
    }),
  });
  if (!res.ok) {
    throw new Error('Gmail watch failed');
  }
  return res.json();
}
