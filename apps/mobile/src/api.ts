export type PriorityTier = 'P1' | 'P2' | 'NORMAL';

export type MailboxView =
  | 'priority'
  | 'unified'
  | 'jobs'
  | 'work'
  | 'starred'
  | 'snoozed'
  | 'archived';

export type RuleType = 'vip_sender' | 'vip_domain' | 'keyword';

export type EmailCategory =
  | 'INTERVIEW'
  | 'JOB'
  | 'WORK'
  | 'CLIENT'
  | 'FINANCE'
  | 'SECURITY'
  | 'GENERAL';

export type ThreadAction =
  | 'archive'
  | 'unarchive'
  | 'trash'
  | 'star'
  | 'unstar'
  | 'read'
  | 'unread'
  | 'snooze'
  | 'unsnooze';

export const APPLICATION_STATUSES = ['Applied', 'Application received', 'Shortlisted', 'Assessment', 'Interview', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Delivery failed', 'Follow-up needed'] as const;
export type ApplicationStatus = typeof APPLICATION_STATUSES[number];
export interface ApplicationRecord { id: string; company: string; role: string; status: ApplicationStatus; notes: string; sourceThreadId: string | null; evidence: string | null; history: { status: ApplicationStatus; at: string }[]; updatedAt: string; }
export interface ApplicationCandidate { sourceId: string; subject: string; suggestedStatus: ApplicationStatus | null; evidence: string; action: string; }

export interface MobileAccount {
  id: string;
  email: string;
  label: string;
  lastSyncedAt: string | null;
  syncStatus?: 'ok' | 'syncing' | 'error';
  syncError?: string | null;
}

export interface MobileAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  messageId?: string;
}

export interface MobileEvent {
  title: string;
  dateIso: string;
  needsTimezoneReview?: boolean;
  displayLabel: string;
  meetingUrl?: string;
  calendarUrl: string;
  sourceText?: string;
}

export interface MobileMessage {
  id: string;
  gmailMessageId: string;
  fromName: string;
  fromEmail: string;
  to: string[];
  subject: string;
  date: string;
  bodyText: string;
  readerHtml?: string;
  attachments: MobileAttachment[];
}

export interface MobileThread {
  id: string;
  accountId: string;
  applicationCandidate?: ApplicationCandidate | null;
  accountEmail: string;
  accountLabel: string;
  gmailThreadId: string;
  subject: string;
  snippet: string;
  fromName: string;
  fromEmail: string;
  to?: string[];
  lastMessageAt: string;
  isUnread: boolean;
  isStarred: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  snoozedUntil?: string | null;
  priorityScore?: number;
  priorityTier: PriorityTier;
  category: string;
  priorityReasons?: string[];
  hasAttachments?: boolean;
  attachments?: MobileAttachment[];
  extractedEvents: MobileEvent[];
  messages?: MobileMessage[];
  bodyText?: string;
}

export interface MobileReminder {
  id: string;
  threadId?: string | null;
  title: string;
  dueAt: string;
  accountEmail?: string;
  meetingUrl?: string;
  calendarUrl?: string;
  completed: boolean;
}

export interface MobileRule {
  id: string;
  type: RuleType;
  pattern: string;
  label: string;
  category: EmailCategory;
  weight: number;
  enabled: boolean;
}

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://mailpulse-omega.vercel.app'
).replace(/\/+$/, '');

// Public Expo environment variables are compiled into APKs. Enter the key at runtime.
let runtimeAccessKey = '';

export function setRuntimeAccessKey(key: string): void {
  runtimeAccessKey = key.trim();
}

export function getRuntimeAccessKey(): string {
  return runtimeAccessKey;
}

function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(runtimeAccessKey ? { 'x-mailpulse-key': runtimeAccessKey } : {}),
  };
}

export function isApiConfigured(): boolean {
  return Boolean(API_BASE_URL && !API_BASE_URL.includes('your-mailpulse.vercel.app'));
}

export async function fetchDashboard(view: MailboxView): Promise<{
  connected: boolean;
  needsKey?: boolean;
  accounts: MobileAccount[];
  threads: MobileThread[];
  reminders: MobileReminder[];
  rules: MobileRule[];
}> {
  if (!isApiConfigured()) {
    return { connected: false, accounts: [], threads: [], reminders: [], rules: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const [accRes, thrRes, remRes, ruleRes] = await Promise.all([
      fetch(`${API_BASE_URL}/api/accounts`, { signal: controller.signal, headers: headers() }),
      fetch(`${API_BASE_URL}/api/threads?view=${encodeURIComponent(view)}`, {
        signal: controller.signal, headers: headers(),
      }),
      fetch(`${API_BASE_URL}/api/reminders`, { signal: controller.signal, headers: headers() }),
      fetch(`${API_BASE_URL}/api/rules`, { signal: controller.signal, headers: headers() }),
    ]);

    if (accRes.status === 401 || thrRes.status === 401) {
      return {
        connected: false,
        needsKey: true,
        accounts: [],
        threads: [],
        reminders: [],
        rules: [],
      };
    }

    if (!accRes.ok || !thrRes.ok) {
      return { connected: false, accounts: [], threads: [], reminders: [], rules: [] };
    }

    const acc = await accRes.json();
    const thr = await thrRes.json();
    const rem = remRes.ok ? await remRes.json() : { reminders: [] };
    const rul = ruleRes.ok ? await ruleRes.json() : { rules: [] };

    return {
      connected: thr.mode === 'live',
      accounts: acc.accounts || [],
      threads: thr.threads || [],
      reminders: rem.reminders || [],
      rules: rul.rules || [],
    };
  } catch {
    return { connected: false, accounts: [], threads: [], reminders: [], rules: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchThreadsPage(view: MailboxView, accountId = '', q = '', page = 0, filter = 'All'): Promise<{ threads: MobileThread[]; hasMore: boolean }> {
  if (!isApiConfigured()) throw new Error('MailPulse is not configured.');
  const params = new URLSearchParams({ view, accountId, q, filter, page: String(page), limit: '80' });
  const res = await fetch(`${API_BASE_URL}/api/threads?${params.toString()}`, { headers: headers() });
  if (!res.ok) throw new Error('Could not load this mailbox. Please retry.');
  const data = await res.json();
  return { threads: data.threads || [], hasMore: Boolean(data.hasMore) };
}

export async function fetchThreadsByView(view: MailboxView): Promise<MobileThread[]> {
  return (await fetchThreadsPage(view)).threads;
}

async function trackerRequest(path: string, init?: RequestInit) {
  const res = await fetch(`${API_BASE_URL}/api/applications${path}`, { ...init, headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Tracker request failed.');
  return data;
}
export async function fetchApplications(page = 0): Promise<{ applications: ApplicationRecord[]; hasMore: boolean }> {
  return trackerRequest('?page=' + page);
}
export async function saveApplication(draft: Pick<ApplicationRecord, 'company' | 'role' | 'status' | 'notes'>, record?: ApplicationRecord, sourceThreadId?: string): Promise<ApplicationRecord> {
  const data = await trackerRequest('', { method: record ? 'PATCH' : 'POST', body: JSON.stringify(record ? { ...draft, id: record.id, updatedAt: record.updatedAt } : { ...draft, sourceThreadId: sourceThreadId || null }) });
  return data.application;
}
export async function removeApplication(record: ApplicationRecord): Promise<void> {
  await trackerRequest('?' + new URLSearchParams({ id: record.id, updatedAt: record.updatedAt }).toString(), { method: 'DELETE' });
}
export async function fetchThreadDetail(threadId: string): Promise<MobileThread | null> {
  if (!isApiConfigured()) return null;
  const res = await fetch(`${API_BASE_URL}/api/threads/${encodeURIComponent(threadId)}`, {
    headers: headers(),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.thread || null;
}

export async function performThreadAction(
  threadId: string,
  action: ThreadAction,
  snoozedUntil?: string
): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_BASE_URL}/api/threads/${encodeURIComponent(threadId)}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify(snoozedUntil ? { action, snoozedUntil } : { action }),
  });
  return res.ok;
}

export async function triggerSync(automatic = false): Promise<{ ok: boolean; newThreads?: number; error?: string }> {
  if (!isApiConfigured()) return { ok: false, error: 'MailPulse is not connected.' };
  const res = await fetch(`${API_BASE_URL}/api/sync` + (automatic ? '?automatic=1' : ''), {
    method: 'POST',
    headers: headers(),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok && data?.ok === true, newThreads: data?.newThreads, error: data?.error };
}

export async function sendMail(payload: {
  accountId: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isApiConfigured()) return { ok: false, error: 'Not configured' };
  const res = await fetch(`${API_BASE_URL}/api/send`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error || 'Failed to send' };
}

export async function createReminder(payload: {
  threadId?: string | null;
  accountEmail?: string;
  title: string;
  dueAt: string;
  meetingUrl?: string;
  calendarUrl?: string;
}): Promise<MobileReminder | null> {
  if (!isApiConfigured()) return null;
  const res = await fetch(`${API_BASE_URL}/api/reminders`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.reminder || null;
}

export async function toggleReminder(id: string, completed: boolean): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_BASE_URL}/api/reminders`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ id, completed }),
  });
  return res.ok;
}

export async function deleteReminder(id: string): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_BASE_URL}/api/reminders?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
  });
  return res.ok;
}

export async function createRule(payload: Omit<MobileRule, 'id' | 'enabled'>): Promise<MobileRule | null> {
  if (!isApiConfigured()) return null;
  const res = await fetch(`${API_BASE_URL}/api/rules`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ ...payload, enabled: true }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.rule || null;
}

export async function deleteRule(id: string): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_BASE_URL}/api/rules?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
  });
  return res.ok;
}

export async function disconnectAccount(id: string): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const res = await fetch(`${API_BASE_URL}/api/accounts?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
  });
  return res.ok;
}

export function buildGoogleCalendarUrl(title: string, dueDate: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
      d.getUTCHours()
    )}${pad(d.getUTCMinutes())}00Z`;
  const end = new Date(dueDate.getTime() + 60 * 60_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${fmt(dueDate)}/${fmt(end)}`,
    details: 'Created from MailPulse Mobile',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export async function registerPushToken(token: string): Promise<string> {
  const signIn = 'Connect MailPulse with your access key first.';
  if (!isApiConfigured() || !runtimeAccessKey) return signIn;
  const response = await fetch(`${API_BASE_URL}/api/push/register`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      token,
      platform: 'android',
      label: 'Android Phone',
    }),
  });
  if (response.status === 401 || response.status === 403) return signIn;
  if (response.status === 503) return 'The MailPulse server still needs Firebase setup. Your phone settings are fine.';
  if (!response.ok) return 'Could not register this phone. Please try again.';
  return 'This phone is registered for new mail across all connected inboxes. Alerts include the sender, subject and a short preview.';
}

export async function getMailboxStatus(): Promise<MobileAccount[]> {
  const response = await fetch(API_BASE_URL + '/api/accounts', {headers: headers()});
  if (!response.ok) throw new Error('Unable to check accounts');
  return (await response.json()).accounts;
}

export async function managePhoneAlerts(token: string, remove: boolean) {
  const response = await fetch(API_BASE_URL + '/api/push/register', {
    method: remove ? 'DELETE' : 'PATCH', headers: headers(), body: JSON.stringify({token}),
  });
  if (response.status === 422) return 'Enable notifications on this phone first and try again.';
  if (!response.ok) throw new Error('Device update failed');
  return remove ? 'Alerts disabled on this phone.' : 'Firebase accepted the test. Check your notification tray.';
}
