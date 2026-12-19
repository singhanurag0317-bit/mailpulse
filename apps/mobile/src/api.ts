export type PriorityTier = 'P1' | 'P2' | 'NORMAL';

export interface MobileAccount {
  id: string;
  email: string;
  label: string;
  lastSyncedAt: string | null;
}

export interface MobileEvent {
  title: string;
  dateIso: string;
  displayLabel: string;
  meetingUrl?: string;
  calendarUrl: string;
}

export interface MobileThread {
  id: string;
  accountId: string;
  accountEmail: string;
  accountLabel: string;
  gmailThreadId: string;
  subject: string;
  snippet: string;
  fromName: string;
  fromEmail: string;
  lastMessageAt: string;
  isUnread: boolean;
  isStarred: boolean;
  priorityTier: PriorityTier;
  category: string;
  extractedEvents: MobileEvent[];
  bodyText?: string;
}

export interface MobileReminder {
  id: string;
  title: string;
  dueAt: string;
  accountEmail?: string;
  meetingUrl?: string;
  calendarUrl?: string;
  completed: boolean;
}

const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://mailpulse-omega.vercel.app'
).replace(/\/+$/, '');
let runtimeAccessKey = process.env.EXPO_PUBLIC_ACCESS_KEY || '';

export function setRuntimeAccessKey(key: string): void {
  runtimeAccessKey = key.trim();
}

function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(runtimeAccessKey ? { 'x-mailpulse-key': runtimeAccessKey } : {}),
  };
}

export function isApiConfigured(): boolean {
  return Boolean(API_URL && !API_URL.includes('your-mailpulse.vercel.app'));
}

export async function fetchDashboard(view: string): Promise<{
  connected: boolean;
  needsKey?: boolean;
  accounts: MobileAccount[];
  threads: MobileThread[];
  reminders: MobileReminder[];
}> {
  if (!isApiConfigured()) {
    return { connected: false, accounts: [], threads: [], reminders: [] };
  }

  try {
    const [accRes, thrRes, remRes] = await Promise.all([
      fetch(`${API_URL}/api/accounts`, { headers: headers() }),
      fetch(`${API_URL}/api/threads?view=${encodeURIComponent(view)}`, { headers: headers() }),
      fetch(`${API_URL}/api/reminders`, { headers: headers() }),
    ]);
    if (accRes.status === 401 || thrRes.status === 401) {
      return { connected: false, needsKey: true, accounts: [], threads: [], reminders: [] };
    }
    if (!accRes.ok || !thrRes.ok) {
      return { connected: false, accounts: [], threads: [], reminders: [] };
    }
    const acc = await accRes.json();
    const thr = await thrRes.json();
    const rem = remRes.ok ? await remRes.json() : { reminders: [] };
    return {
      connected: thr.mode === 'live',
      accounts: acc.accounts || [],
      threads: thr.threads || [],
      reminders: rem.reminders || [],
    };
  } catch {
    return { connected: false, accounts: [], threads: [], reminders: [] };
  }
}

export async function performThreadAction(
  threadId: string,
  action: 'archive' | 'star' | 'unstar' | 'read' | 'snooze'
): Promise<void> {
  if (!isApiConfigured()) return;
  await fetch(`${API_URL}/api/threads/${threadId}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ action }),
  });
}

export async function sendMail(payload: {
  accountId: string;
  to: string;
  subject: string;
  body: string;
  threadId?: string;
}): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_URL}/api/send`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return res.ok;
}

export async function registerPushToken(token: string): Promise<void> {
  if (!isApiConfigured()) return;
  await fetch(`${API_URL}/api/push/register`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      token,
      platform: 'android',
      label: 'Android Phone',
    }),
  });
}
