import {
  DEFAULT_PRIORITY_RULES,
  extractEvents,
  PriorityRule,
  scoreEmail,
} from '@mailpulse/shared';
import { decryptSecret } from './crypto';
import {
  gmailGetThread,
  gmailListThreadIds,
  gmailStartWatch,
  parseGmailMessage,
  refreshAccessToken,
} from './gmail';
import { sendPriorityPushNotification } from './push';
import { getSupabaseAdmin } from './supabase';

export interface SyncAccountResult {
  accountId: string;
  email: string;
  synced: number;
  notified: number;
  error?: string;
}

export async function syncAllGmailAccounts(): Promise<SyncAccountResult[]> {
  const supabase = getSupabaseAdmin();

  const { data: accounts, error: accErr } = await supabase
    .from('email_accounts')
    .select('*');
  if (accErr) throw accErr;
  if (!accounts?.length) return [];

  const { data: ruleRows } = await supabase.from('priority_rules').select('*');
  const rules: PriorityRule[] = ruleRows?.length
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

  for (const account of accounts) {
    let synced = 0;
    let notified = 0;
    try {
      await supabase
        .from('email_accounts')
        .update({ sync_status: 'syncing', sync_error: null })
        .eq('id', account.id);

      const refreshToken = decryptSecret(account.encrypted_refresh_token);
      const accessToken = await refreshAccessToken(refreshToken);

      const threadIds = await gmailListThreadIds(accessToken, 100, 'in:inbox');

      // Load already-cached thread IDs so incremental syncs stay fast
      const { data: existingRows } = await supabase
        .from('email_threads')
        .select('id, gmail_thread_id, notified_at')
        .eq('account_id', account.id)
        .in('gmail_thread_id', threadIds);

      const existingMap = new Map(
        (existingRows || []).map((row) => [row.gmail_thread_id, row])
      );

      // Sync new threads first, then refresh existing ones in small parallel batches
      const orderedIds = [
        ...threadIds.filter((id) => !existingMap.has(id)),
        ...threadIds.filter((id) => existingMap.has(id)),
      ];

      const BATCH_SIZE = 8;
      for (let i = 0; i < orderedIds.length; i += BATCH_SIZE) {
        const batch = orderedIds.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (gmailThreadId) => {
            const rawThread = await gmailGetThread(accessToken, gmailThreadId, 'full');
            const messages = rawThread.messages || [];
            if (!messages.length) return;

            const firstMsg = parseGmailMessage(messages[0]);
            const latestMsg = parseGmailMessage(messages[messages.length - 1]);
            const labelSet = new Set<string>();
            const allAttachments = messages.flatMap((m) => {
              (m.labelIds || []).forEach((l) => labelSet.add(l));
              return parseGmailMessage(m).attachments;
            });

            const labels = Array.from(labelSet);
            const isUnread = labelSet.has('UNREAD');
            const isStarred = labelSet.has('STARRED');
            const isGmailImportant = labelSet.has('IMPORTANT');
            const isArchived = !labelSet.has('INBOX');
            const isTrashed = labelSet.has('TRASH');
            const snippet = (latestMsg.bodyText || messages[messages.length - 1].snippet || '')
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

            const existing = existingMap.get(gmailThreadId);

            const { data: upserted } = await supabase
              .from('email_threads')
              .upsert(
                {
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
                },
                { onConflict: 'account_id,gmail_thread_id' }
              )
              .select('id')
              .single();

            synced += 1;

            if (
              isUnread &&
              !existing?.notified_at &&
              (scored.tier === 'P1' || scored.tier === 'P2') &&
              upserted?.id
            ) {
              const pushRes = await sendPriorityPushNotification({
                title: firstMsg.subject,
                body: `${latestMsg.fromName} (${account.label}): ${snippet}`,
                threadId: upserted.id,
                priorityTier: scored.tier,
              });
              if (pushRes.sent > 0) {
                notified += 1;
                await supabase
                  .from('email_threads')
                  .update({ notified_at: new Date().toISOString() })
                  .eq('id', upserted.id);
              }
            }
          })
        );
      }

      // Renew Gmail Pub/Sub watch if topic is configured & expiring within 2 days
      if (process.env.GMAIL_PUBSUB_TOPIC) {
        const expMs = account.watch_expiration ? new Date(account.watch_expiration).getTime() : 0;
        if (!expMs || expMs - Date.now() < 48 * 3600_000) {
          const watch = await gmailStartWatch(accessToken, process.env.GMAIL_PUBSUB_TOPIC);
          await supabase
            .from('email_accounts')
            .update({
              history_id: watch.historyId,
              watch_expiration: new Date(Number(watch.expiration)).toISOString(),
            })
            .eq('id', account.id);
        }
      }

      await supabase
        .from('email_accounts')
        .update({
          sync_status: 'ok',
          sync_error: null,
          last_synced_at: new Date().toISOString(),
        })
        .eq('id', account.id);

      results.push({ accountId: account.id, email: account.email, synced, notified });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown sync error';
      await supabase
        .from('email_accounts')
        .update({ sync_status: 'error', sync_error: msg })
        .eq('id', account.id);
      results.push({ accountId: account.id, email: account.email, synced, notified, error: msg });
    }
  }

  return results;
}
