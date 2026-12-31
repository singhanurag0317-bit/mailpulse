import { previewText } from './mail-reader';
import {
  DEFAULT_PRIORITY_RULES,
  extractEvents,
  PriorityRule,
  scoreEmail,
} from '@mailpulse/shared';
import { decryptSecret } from './crypto';
import {
  gmailGetThread,
  GmailTokenError,
  gmailGetHistoryDelta,
  gmailGetHistoryId,
  gmailListThreadIds,
  gmailStartWatch,
  parseGmailMessage,
  refreshAccessToken,
} from './gmail';
import { boundedRefreshIds, eligibleForPush, GmailReadError, shouldCacheThread } from './gmail-sync';
import { mailPreview, sendNewMailNotification, sendReconnectNotification } from './push';
import { getSupabaseAdmin } from './supabase';

import { settleSyncBatch, SyncAccountResult } from './sync-results';

// Never return raw provider error messages, which can contain personal mail
// or credential details. Only bounded stage and allowlisted status labels.
class ThreadImportError extends Error {
  constructor(public readonly reason: string) { super(reason); }
}

function databaseFailure(code?: string): ThreadImportError {
  if (code === '22P05' || code === '22021') return new ThreadImportError('database text encoding');
  if (code === '23514' || code === '23502' || code === '23503' || code === '23505') return new ThreadImportError('database constraint');
  if (code === 'PGRST204' || code === '42703') return new ThreadImportError('database schema mismatch');
  if (code === '57014' || code === 'PGRST003') return new ThreadImportError('database timeout');
  return new ThreadImportError('database write');
}
function isThrottle(err: unknown) {
  return err instanceof GmailReadError && (err.status === 429 || err.reason === 'rate limit' || err.reason === 'quota');
}
function threadFailureReason(reason: unknown): string {
  if (reason instanceof ThreadImportError) return reason.reason;
  if (reason instanceof GmailReadError) return 'Gmail read (HTTP ' + reason.status + ')' + (reason.reason ? ' · ' + reason.reason : '');
  return 'thread parsing or processing';
}
function cleanMetadata<T>(input: T): T {
  // Postgres JSONB rejects NUL and malformed Unicode escapes; a malformed
  // subject or attachment name must not stop a Gmail thread reaching the inbox.
  if (typeof input === 'string') return input.replace(/\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD') as T;
  if (Array.isArray(input)) return input.map(cleanMetadata) as T;
  if (input && typeof input === 'object') return Object.fromEntries(Object.entries(input).map(([k,v]) => [k,cleanMetadata(v)])) as T;
  return input;
}

export async function syncAllGmailAccounts({
  fullRefresh = false, incrementalOnly = false, backup = false, mailbox,
}: { fullRefresh?: boolean; incrementalOnly?: boolean; backup?: boolean; mailbox?: string } = {}): Promise<SyncAccountResult[]> {
  const supabase = getSupabaseAdmin();

  const query = supabase.from('email_accounts').select('*');
  const [{ data: accounts, error: accErr }, { data: ruleRows, error: rulesErr }] = await Promise.all([
    mailbox ? query.eq('email', mailbox) : query,
    supabase.from('priority_rules').select('*'),
  ]);
  if (accErr) throw accErr;
  if (!accounts?.length) return [];

  if (rulesErr) throw new Error('Could not load priority rules');
  const rules: PriorityRule[] = ruleRows
    ? ruleRows.map((r) => ({
        id: r.id,
        type: r.type,
        pattern: r.pattern,
        label: r.label,
        category: r.category,
        weight: r.weight,
        enabled: r.enabled,
        createdAt: r.created_at,
      }))
    : DEFAULT_PRIORITY_RULES;

  const results: SyncAccountResult[] = [];

  let reconnectNeeded = false;
  const syncOne = async (account: (typeof accounts)[number]): Promise<SyncAccountResult> => {
    let synced = 0;
    let newThreads = 0;
    let notified = 0;
    let failedThreads = 0;
    let throttled = false;
    const failureReasons = new Map<string, number>();
    let leaseVersion: string | undefined;
    let checkpoint: string | undefined;
    let morePending = false;
    try {
      // Respect the same mailbox cooldown for scheduled, push and manual refreshes.
      const until = account.sync_status === 'error' && /^Gmail cooldown until ([^ ]+) /.exec(account.sync_error || '');
      if (until && Date.parse(until[1]) > Date.now()) {
        return { accountId: account.id, email: account.email, synced, newThreads, notified, failedThreads, error: account.sync_error };
      }
      // The minute worker is authoritative. A backup checks freshness before
      // acquiring a lease, without changing cursors or extending sync timestamps.
      const age = Date.now() - Date.parse(account.last_synced_at || '');
      if (backup && !fullRefresh && account.sync_status === 'ok' && age >= 0 && age < 120_000) {
        return { accountId: account.id, email: account.email, synced, newThreads,
          notified, failedThreads, alreadyCurrent: true };
      }
      // Compare-and-swap on the existing version column; stale leases are
      // recoverable after 15 minutes. No database migration is required.
      if (account.sync_status === 'syncing' && Date.now() - Date.parse(account.updated_at) < 15 * 60_000) {
        return { accountId: account.id, email: account.email, synced, newThreads, notified, failedThreads, error: 'Account sync already in progress.' };
      }
      const { data: lease, error: statusError } = await supabase
        .from('email_accounts')
        .update({ sync_status: 'syncing', sync_error: null })
        .eq('id', account.id)
        .eq('updated_at', account.updated_at)
        .select('updated_at').maybeSingle();
      if (statusError) throw new Error('Could not mark account as syncing');
      if (!lease) {
        return { accountId: account.id, email: account.email, synced, newThreads, notified, failedThreads, error: 'Account changed; refresh to retry.' };
      }
      leaseVersion = lease.updated_at;

      const refreshToken = decryptSecret(account.encrypted_refresh_token);
      const accessToken = await refreshAccessToken(refreshToken);
      // Old schema still works in bounded refresh mode. Incremental mode is
      // activated only when the independent checkpoint column is present.
      const supportsHistory = Object.prototype.hasOwnProperty.call(account, 'sync_history_id');
      let threadIds: string[] | undefined;
      if (supportsHistory && account.sync_history_id) {
        try {
          const delta = await gmailGetHistoryDelta(accessToken, account.sync_history_id);
          threadIds = delta.threadIds;
          checkpoint = delta.checkpoint;
          morePending = delta.morePending;
        } catch (err) {
          // History expiration is the only error that triggers bootstrap. Other
          // failures retain the last good cursor and are retried on next sync.
          if (!(err instanceof GmailReadError) || err.status !== 404) throw err;
        }
      }
      const bootstrap = threadIds === undefined;
      if (bootstrap) {
        // Capture before listing so concurrent mailbox changes are replayed
        // on the next history sync, not lost during bootstrap.
        if (supportsHistory) checkpoint = await gmailGetHistoryId(accessToken);
        }
      // A history checkpoint alone is not proof that the cache contains
      // recent Gmail mail. Reconcile the present inbox even for an empty delta.
      // Never replace/skip the history cursor when doing this targeted repair.
      const initialImport = bootstrap && (supportsHistory || !account.last_synced_at);
      // Minute checks and push events only read changed threads. Manual and
      // periodic repair runs also reconcile cached rows and the recent inbox.
      const deltaOnly = incrementalOnly && !bootstrap && !fullRefresh && account.sync_status === 'ok';
      const recentInbox = deltaOnly ? [] : await gmailListThreadIds(accessToken, initialImport || fullRefresh ? 100 : 30, 'in:inbox');
      const changed = new Set(threadIds || []);
      threadIds = [...new Set([...recentInbox, ...changed])];

      // Independently reconcile stale cached rows to catch archived/deleted
      // mail and eventually refresh scores when custom rules have changed.
      // Absence from a bounded inbox list is NEVER proof of archive/deletion.
      let cachedQuery = supabase.from('email_threads').select('gmail_thread_id')
        .eq('account_id', account.id).eq('is_trashed', false)
        .order('updated_at', { ascending: true }).order('id', { ascending: true });
      if (!initialImport && !fullRefresh) cachedQuery = cachedQuery.lt('updated_at', new Date(Date.now() - 24 * 3600_000).toISOString());
      const { data: cached, error: cachedError } = deltaOnly ? {data: [], error: null} : await cachedQuery.limit(initialImport || fullRefresh ? 140 : 20);
      if (cachedError) throw new Error('Could not read cached threads');
      const ids = boundedRefreshIds(threadIds || [], (cached || []).map(row => row.gmail_thread_id), initialImport || fullRefresh ? 40 : 20);

      const existingMap = new Map<string, { id: string; gmail_thread_id: string; notified_at: string | null; snoozed_until: string | null }>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data: existingRows, error: existingError } = await supabase.from('email_threads')
          .select('id, gmail_thread_id, notified_at, snoozed_until')
          .eq('account_id', account.id).in('gmail_thread_id', ids.slice(i, i + 100));
        if (existingError) throw new Error('Could not read cached threads');
        for (const row of existingRows || []) existingMap.set(row.gmail_thread_id, row);
      }

      // Fetch missing mail first. Avoid downloading 100 full conversations on every tap.
      // Always process history changes before committing the cursor. On old schemas,
      // revisit recent conversations for replies and rotate through older cached rows.
      const missing = ids.filter(id => !existingMap.has(id) && !changed.has(id));
      const newest = new Set(recentInbox.slice(0, fullRefresh ? 6 : 3));
      const reconcile = (cached || []).map(row => row.gmail_thread_id as string)
        .filter(id => existingMap.has(id) && !newest.has(id) && !changed.has(id))
        .slice(0, fullRefresh ? 6 : 2);
      const orderedIds = [...new Set([
        ...missing.slice(0, 24), ...changed,
        ...[...newest].filter(id => existingMap.has(id)), ...reconcile,
      ])];
      if (missing.length > 24) {
        morePending = true;
        checkpoint = undefined;
      }

      const BATCH_SIZE = 4;
      for (let i = 0; i < orderedIds.length; i += BATCH_SIZE) {
        const { data: currentLease, error: leaseError } = await supabase.from('email_accounts')
          .select('id').eq('id', account.id).eq('updated_at', leaseVersion).maybeSingle();
        if (leaseError || !currentLease) throw new Error('Account changed during sync');
        const batch = orderedIds.slice(i, i + BATCH_SIZE);
        failedThreads += await settleSyncBatch(batch, async (gmailThreadId) => {
          const existing = existingMap.get(gmailThreadId);
          let rawThread;
          try {
            rawThread = await gmailGetThread(accessToken, gmailThreadId, 'full');
          } catch (err) {
            if (!(err instanceof GmailReadError)) throw new ThreadImportError('Gmail read timed out or unavailable');
            if (err.status !== 404) throw err;
            // Provider confirmed absence: hide cached metadata but preserve its
            // ID and application references. Never delete actual Gmail data.
            if (existing) {
              const { error } = await supabase.from('email_threads')
                .update({ is_trashed: true, is_archived: true, is_unread: false, is_starred: false })
                .eq('id', existing.id).eq('account_id', account.id);
              if (error) throw databaseFailure(error.code);
              synced += 1;
            }
            return;
          }
          const messages = rawThread.messages || [];
          if (!messages.length) throw new ThreadImportError('Gmail returned an empty thread');

          const firstMsg = parseGmailMessage(messages[0]);
          const latestMsg = parseGmailMessage(messages[messages.length - 1]);
          const labelSet = new Set<string>();
          const allAttachments = messages.flatMap((m) => {
            (m.labelIds || []).forEach((l) => labelSet.add(l));
            return parseGmailMessage(m).attachments;
          });

          const labels = Array.from(labelSet);
          if (!shouldCacheThread(labels, !!existing)) return;
          const isUnread = labelSet.has('UNREAD');
          const isStarred = labelSet.has('STARRED');
          const isGmailImportant = labelSet.has('IMPORTANT');
          const isArchived = !labelSet.has('INBOX');
          const isTrashed = labelSet.has('TRASH');
          const snippet = previewText(latestMsg.bodyText || messages[messages.length - 1].snippet || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 180);

          const scored = scoreEmail(
            {
              fromEmail: latestMsg.fromEmail,
              fromName: latestMsg.fromName,
              subject: firstMsg.subject,
              snippet,
              bodyText: latestMsg.bodyText.slice(0, 2000),
              isStarred,
              isGmailImportant,
              labels,
              hasAttachments: allAttachments.length > 0,
            },
            rules
          );

          const extractedEvents = extractEvents({
            subject: firstMsg.subject,
            text: latestMsg.bodyText.slice(0, 3000),
            referenceDateIso: latestMsg.date,
          });

          const { data: upserted, error: upsertError } = await supabase
            .from('email_threads')
            .upsert(
              cleanMetadata({
                account_id: account.id,
                gmail_thread_id: gmailThreadId,
                subject: firstMsg.subject,
                snippet,
                from_name: latestMsg.fromName,
                from_email: latestMsg.fromEmail,
                to_addresses: latestMsg.to,
                last_message_at: latestMsg.date,
                message_count: messages.length,
                is_unread: isUnread,
                is_starred: isStarred,
                is_gmail_important: isGmailImportant,
                is_archived: isArchived,
                is_trashed: isTrashed,
                labels,
                priority_score: scored.score,
                priority_tier: scored.tier,
                category: scored.category,
                priority_reasons: scored.reasons,
                has_attachments: allAttachments.length > 0,
                attachments: allAttachments,
                extracted_events: extractedEvents,
              }),
              { onConflict: 'account_id,gmail_thread_id' }
            )
            .select('id')
            .single();

          if (upsertError || !upserted?.id) throw databaseFailure(upsertError?.code);
          synced += 1;
          if (!existing) newThreads += 1;

          // Gmail labels belong to individual messages. A sent reply can share a
          // conversation with an unread inbox message. Only alert for the latter.
          const now = Date.now();
          const since = Math.max(now - 86400000, Date.parse(existing?.notified_at || '') || 0,
            Date.parse(account.created_at || '') || 0);
          const arrivals = messages.filter(m => Number(m.internalDate) > since &&
            Number(m.internalDate) <= now && eligibleForPush(m.labelIds || [], null, existing?.snoozed_until, now))
            .sort((a,b) => Number(a.internalDate) - Number(b.internalDate));
          for (const message of arrivals) {
            const receivedAt = new Date(Number(message.internalDate)).toISOString();
            const arrival = parseGmailMessage(message);
            const preview = mailPreview(arrival.fromName || arrival.fromEmail, account.label || account.email,
              arrival.subject, previewText(message.snippet || '') || arrival.bodyText);
            const pushRes = await sendNewMailNotification({ threadId: upserted.id, receivedAt, ...preview })
              .catch(() => ({ sent: 0 }));
            if (!pushRes.sent) continue;
            notified += 1;
            // Use Gmail arrival time so a reply arriving during sync stays eligible.
            const { error } = await supabase.from('email_threads')
              .update({ notified_at: receivedAt }).eq('id', upserted.id);
            if (error) throw databaseFailure(error.code);
          }
        }, reason => {
          if (isThrottle(reason)) throttled = true;
          const label = threadFailureReason(reason);
          failureReasons.set(label, (failureReasons.get(label) || 0) + 1);
        });
        if (throttled) break;
      }

      if (failedThreads > 0) throw new Error('One or more threads could not be saved');

      // Persist the watch and independent sync cursor in one guarded update.
      // A failed batch leaves the cursor unchanged so changes are replayed.
      const watchUpdate: Record<string, string> = {};
      if (process.env.GMAIL_PUBSUB_TOPIC) {
        const expMs = account.watch_expiration ? new Date(account.watch_expiration).getTime() : 0;
        if (!expMs || expMs - Date.now() < 48 * 3600_000) {
          try {
            const watch = await gmailStartWatch(accessToken, process.env.GMAIL_PUBSUB_TOPIC);
            watchUpdate.history_id = watch.historyId;
            watchUpdate.watch_expiration = new Date(Number(watch.expiration)).toISOString();
          } catch {
            // Optional push registration must not prevent polling or cursor progress.
          }
        }
      }

      const pendingMessage = 'More mailbox changes are pending. Refresh to continue.';
      const { data: finished, error: finishError } = await supabase
        .from('email_accounts')
        .update({
          ...watchUpdate,
          ...(checkpoint ? { sync_history_id: checkpoint } : {}),
          sync_status: morePending ? 'error' : 'ok',
          sync_error: morePending ? pendingMessage : null,
          ...(!morePending ? { last_synced_at: new Date().toISOString() } : {}),
        })
        .eq('id', account.id).eq('updated_at', leaseVersion).select('id').maybeSingle();

      if (finishError || !finished) throw new Error('Could not record completed sync');
      return { accountId: account.id, email: account.email, synced, newThreads, notified, failedThreads, ...(morePending ? { error: pendingMessage } : {}) };
    } catch (err) {
      // Provider errors can include private email or credential data; expose only a bounded generic message.
      const detail = failedThreads > 0
        ? `${failedThreads} thread(s) failed: ${[...failureReasons].map(([reason, count]) => `${count} ${reason}`).join('; ')}. Refresh to retry.`
        : err instanceof GmailTokenError && err.reconnect
          ? 'Google authorization expired or was revoked. Reconnect Gmail.'
          : err instanceof GmailReadError
            ? threadFailureReason(err) + '. Check Gmail access or try again later.'
            : 'Account sync failed. Check connection and retry.';
      const msg = throttled || isThrottle(err)
        ? 'Gmail cooldown until ' + new Date(Date.now() + 120_000).toISOString() + ' UTC. ' + detail.replace('Refresh to retry.', 'Retry scheduled.')
        : detail;
      if (leaseVersion) {
        const { data: recorded } = await supabase.from('email_accounts')
          .update({ sync_status: 'error', sync_error: msg })
          .eq('id', account.id).eq('updated_at', leaseVersion).select('id').maybeSingle();
        // Alert only on transition, and only while this worker still owns the account.
        if (recorded && err instanceof GmailTokenError && err.reconnect && account.sync_error !== msg)
          reconnectNeeded = true;
      }
      return { accountId: account.id, email: account.email, synced, newThreads, notified, failedThreads, error: msg };
    }
  };

  // Keep caller order and bound concurrency even for large imports.
  const width = incrementalOnly && !fullRefresh ? 4 : 2;
  for (let i = 0; i < accounts.length; i += width) {
    results.push(...await Promise.all(accounts.slice(i, i + width).map(syncOne)));
  }
  if (reconnectNeeded) await sendReconnectNotification().catch(() => undefined);
  return results;
}

export async function syncGmailEvent(mailbox: string, pause = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms))) {
  // A push can race a minute check that has already read Gmail history.
  // Re-read the latest cursor after short contention, never steal a lease.
  for (const delay of [0, 300, 700, 1500, 2500]) {
    if (delay) await pause(delay);
    const [result] = await syncAllGmailAccounts({ mailbox, incrementalOnly: true });
    if (!result?.error) return true;
    if (result.error !== 'Account sync already in progress.' &&
        result.error !== 'Account changed; refresh to retry.') return false;
  }
  return false;
}
