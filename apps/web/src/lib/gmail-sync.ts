// Only read-only Gmail requests use retries. Sending mail and mutating labels
// must not be retried automatically after an ambiguous provider response.
export class GmailReadError extends Error {
  constructor(public readonly status: number, public readonly reason: 'rate limit' | 'permissions' | 'quota' | 'policy' | '' = '') {
    super('Gmail read failed (' + status + ')');
    this.name = 'GmailReadError';
  }
}

export async function gmailRead<T>(
  url: string,
  token: string,
  request: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await request(url, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000), cache: 'no-store' });
    } catch {
      if (attempt === 2) throw new Error('Gmail read unavailable');
      await pause(250 * 2 ** attempt);
      continue;
    }
    if (res.ok) return res.json() as Promise<T>;
    // Only use allowlisted categories. Never persist provider messages or account details.
    let reason: GmailReadError['reason'] = '';
    if (res.status === 403) {
      const payload = await res.json().catch(() => null);
      const codes = [payload?.error?.errors, payload?.error?.details]
        .flatMap(items => Array.isArray(items) ? items.map(item => item?.reason) : []);
      if (codes.includes('domainPolicy')) reason = 'policy';
      else if (codes.some(code => ['dailyLimitExceeded','quotaExceeded','QUOTA_EXCEEDED'].includes(code))) reason = 'quota';
      else if (codes.some(code => ['rateLimitExceeded','userRateLimitExceeded','RATE_LIMIT_EXCEEDED'].includes(code))) reason = 'rate limit';
      else if (codes.includes('insufficientPermissions') || codes.includes('forbidden')) reason = 'permissions';
    }
    if (!(reason === 'rate limit' || res.status === 429 || res.status >= 500) || attempt === 2) throw new GmailReadError(res.status, reason);
    const retryAfter = res.headers.get('retry-after');
    const seconds = retryAfter === null ? NaN : Number(retryAfter);
    const retryMs = Number.isFinite(seconds) ? seconds * 1000 : retryAfter ? Date.parse(retryAfter) - Date.now() : 0;
    // Do not retry ahead of a long provider-specified rate-limit delay.
    if (retryMs > 2000) throw new GmailReadError(res.status, reason);
    await pause(Math.max(250 * 2 ** attempt, Number.isFinite(retryMs) ? retryMs : 0));
  }
  throw new Error('Gmail read unavailable');
}

type HistoryMessage = { threadId?: string };
type HistoryRecord = {
  id: string;
  messages?: HistoryMessage[];
  messagesAdded?: { message: HistoryMessage }[];
  messagesDeleted?: { message: HistoryMessage }[];
  labelsAdded?: { message: HistoryMessage }[];
  labelsRemoved?: { message: HistoryMessage }[];
};

export type HistoryPage = { history?: HistoryRecord[]; historyId: string; nextPageToken?: string };

export type HistoryDelta = { threadIds: string[]; checkpoint: string; morePending: boolean };

function validHistoryId(value: string) {
  return typeof value === 'string' && /^[0-9]+$/.test(value);
}

// Gmail history IDs are decimal strings, not safe JS numbers. Never compare
// them by converting to Number. Only advance to a completed record/page.
export async function collectHistory(
  start: string,
  fetchPage: (start: string, pageToken?: string) => Promise<HistoryPage>,
  maxPages = 3,
): Promise<HistoryDelta> {
  if (!validHistoryId(start) || maxPages < 1) throw new Error('Invalid history cursor');
  const ids = new Set<string>();
  let pageToken: string | undefined;
  let checkpoint = start;
  for (let i = 0; i < maxPages; i++) {
    const page = await fetchPage(start, pageToken);
    if (!validHistoryId(page.historyId)) throw new Error('Invalid Gmail history response');
    for (const record of page.history || []) {
      if (!validHistoryId(record.id)) throw new Error('Invalid Gmail history record');
      checkpoint = record.id;
      const messages = [
        ...(record.messages || []),
        ...(record.messagesAdded || []).map(item => item.message),
        ...(record.messagesDeleted || []).map(item => item.message),
        ...(record.labelsAdded || []).map(item => item.message),
        ...(record.labelsRemoved || []).map(item => item.message),
      ];
      for (const message of messages) {
        if (!message?.threadId) throw new Error('Missing thread reference in Gmail history');
        ids.add(message.threadId);
      }
    }
    if (!page.nextPageToken) return { threadIds: [...ids], checkpoint: page.historyId, morePending: false };
    pageToken = page.nextPageToken;
  }
  if (checkpoint === start) throw new Error('Gmail history did not advance');
  return { threadIds: [...ids], checkpoint, morePending: true };
}

export function boundedRefreshIds(inbox: string[], cachedOldestFirst: string[], reconcileLimit = 40): string[] {
  const uniqueInbox = [...new Set(inbox)];
  const inInbox = new Set(uniqueInbox);
  return [...uniqueInbox, ...[...new Set(cachedOldestFirst)].filter(id => !inInbox.has(id)).slice(0, reconcileLimit)];
}

export function shouldCacheThread(labels: string[], alreadyCached: boolean): boolean {
  return alreadyCached || (labels.includes('INBOX') && !labels.includes('TRASH') && !labels.includes('SPAM'));
}

export function eligibleForPush(labels: string[], notifiedAt: string | null | undefined, snoozedUntil: string | null | undefined, now = Date.now()): boolean {
  return !labels.includes('SENT') && !labels.includes('DRAFT') && labels.includes('INBOX') && labels.includes('UNREAD') && !labels.includes('TRASH') && !labels.includes('SPAM') &&
    !notifiedAt && !(snoozedUntil && Date.parse(snoozedUntil) > now);
}
