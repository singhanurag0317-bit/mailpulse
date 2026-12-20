import { z } from 'zod';
import { getSupabaseAdmin } from './supabase';
import { decryptSecret } from './crypto';
import { gmailSendMessage, refreshAccessToken } from './gmail';
import { sendReminderPushNotification } from './push';
import { getAppUrl } from './env';
import { digestMessage, type ScheduledConfig } from './reminder-schedule';
import { runScheduledJobs, type JobOutcome } from './scheduled-runner';

export async function processScheduledDelivery(config: ScheduledConfig, now = new Date()) {
  // Disabled by default: do not even query the optional job table.
  if (!config.pushEnabled && !config.digestEnabled) {
    return { sent: 0, skipped: 0, uncertain: 0, busy: 0, failed: 0, ok: true, disabled: true };
  }
  const db = getSupabaseAdmin();
  const iso = now.toISOString();
  const nextDay = new Date(now.getTime() + 24 * 3600_000).toISOString();
  return runScheduledJobs(config, {
    async dueReminders() {
      const { data, error } = await db.rpc('mailpulse_due_reminder_jobs', { batch_size: 5 });
      if (error) throw new Error('Could not list due reminders');
      return (data || []).map((row: { id: string }) => row.id);
    },
    async claim(key, kind) {
      const { error } = await db.from('mailpulse_job_runs').insert({ job_key: key, kind, status: 'claimed' });
      if (error?.code === '23505') return false;
      if (error) throw new Error('Could not claim scheduled job');
      return true;
    },
    async finish(key, outcome) {
      const { data, error } = await db.from('mailpulse_job_runs').update({ status: outcome, finished_at: new Date().toISOString() })
        .eq('job_key', key).eq('status', 'claimed').select('job_key').maybeSingle();
      if (error || !data) throw new Error('Could not finish scheduled job');
    },
    async deliverReminder(id): Promise<JobOutcome> {
      // Recheck after claiming. Completed/deleted/rescheduled reminders must
      // not be deliberately delivered based on a stale batch snapshot.
      const { data, error } = await db.from('reminders').select('id, completed, due_at').eq('id', id).maybeSingle();
      if (error) throw new Error('Could not confirm reminder');
      const due = Date.parse(data?.due_at ?? '');
      if (!data || data.completed || !Number.isFinite(due) || due > now.getTime() || due < now.getTime() - 24 * 3600_000) return 'skipped';
      const result = await sendReminderPushNotification();
      return result.sent > 0 ? 'sent' : result.skipped ? 'skipped' : 'uncertain';
    },
    async deliverDigest(day, accountId): Promise<JobOutcome> {
      const { data: account, error } = await db.from('email_accounts').select('email, encrypted_refresh_token').eq('id', accountId).maybeSingle();
      if (error) throw new Error('Could not confirm digest account');
      if (!account || !z.string().email().max(254).safeParse(account.email).success) return 'skipped';
      const [important, open, due, upcoming] = await Promise.all([
        db.from('email_threads').select('id', { count: 'exact', head: true })
          .eq('is_archived', false).eq('is_trashed', false).eq('is_unread', true).in('priority_tier', ['P1', 'P2'])
          .or(`snoozed_until.is.null,snoozed_until.lte.${iso}`),
        db.from('reminders').select('id', { count: 'exact', head: true }).eq('completed', false),
        db.from('reminders').select('id', { count: 'exact', head: true }).eq('completed', false).lte('due_at', iso),
        db.from('reminders').select('id', { count: 'exact', head: true }).eq('completed', false).gt('due_at', iso).lte('due_at', nextDay),
      ]);
      if ([important, open, due, upcoming].some(result => result.error || result.count === null)) throw new Error('Could not calculate digest');
      const message = digestMessage(day, { unreadImportant: important.count!, openReminders: open.count!, dueReminders: due.count!, next24Hours: upcoming.count! }, getAppUrl());
      const access = await refreshAccessToken(decryptSecret(account.encrypted_refresh_token));
      // Sending and recipient are the SAME owner-selected connected account.
      // No arbitrary destination, copies, external addresses or raw email data.
      const result = await gmailSendMessage(access, { fromEmail: account.email, to: account.email, ...message });
      return result?.id ? 'sent' : 'uncertain';
    },
  }, now);
}
