import { digestSlot, type ScheduledConfig } from './reminder-schedule';

export type JobKind = 'reminder' | 'digest';
export type JobOutcome = 'sent' | 'skipped' | 'uncertain';

export type ScheduledDependencies = {
  dueReminders: () => Promise<string[]>;
  claim: (key: string, kind: JobKind) => Promise<boolean>;
  finish: (key: string, outcome: JobOutcome) => Promise<void>;
  deliverReminder: (id: string) => Promise<JobOutcome>;
  deliverDigest: (day: string, accountId: string) => Promise<JobOutcome>;
};

// Do not retry a claimed external write. A timeout may have happened after
// Gmail/FCM accepted it. A crash leaves 'claimed' for owner review.
export async function runScheduledJobs(config: ScheduledConfig, deps: ScheduledDependencies, now = new Date()) {
  const summary = { sent: 0, skipped: 0, uncertain: 0, busy: 0, failed: 0 };
  async function attempt(key: string, kind: JobKind, deliver: () => Promise<JobOutcome>) {
    try {
      if (!await deps.claim(key, kind)) { summary.busy++; return; }
      let outcome: JobOutcome;
      try { outcome = await deliver(); } catch { outcome = 'uncertain'; }
      // If this write fails, leave the durable claim in place, never resend.
      await deps.finish(key, outcome);
      summary[outcome]++;
    } catch {
      summary.failed++;
    }
  }
  if (config.pushEnabled) {
    try {
      for (const id of await deps.dueReminders()) {
        await attempt('reminder:' + id, 'reminder', () => deps.deliverReminder(id));
      }
    } catch { summary.failed++; }
  }
  if (config.digestEnabled && config.digestAccountId && config.digestZone && config.digestHour !== undefined) {
    const day = digestSlot(now, config.digestZone, config.digestHour);
    if (day) await attempt('digest:' + day, 'digest', () => deps.deliverDigest(day, config.digestAccountId!));
  }
  return { ...summary, ok: summary.failed === 0 && summary.uncertain === 0 };
}
