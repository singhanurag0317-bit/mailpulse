import { z } from 'zod';

export type ReminderPeriod = 'completed' | 'due' | 'upcoming' | 'later';

export function reminderPeriod(reminder: { dueAt: string; completed: boolean }, now: number): ReminderPeriod {
  if (reminder.completed) return 'completed';
  const due = Date.parse(reminder.dueAt);
  if (due <= now) return 'due';
  if (due <= now + 24 * 3600_000) return 'upcoming';
  return 'later';
}

export type ScheduledConfig = {
  pushEnabled: boolean;
  digestEnabled: boolean;
  digestAccountId?: string;
  digestZone?: string;
  digestHour?: number;
};

export function scheduledConfig(env: NodeJS.ProcessEnv): ScheduledConfig {
  const pushEnabled = env.MAILPULSE_REMINDER_PUSH_ENABLED === 'true';
  const digestEnabled = env.MAILPULSE_DIGEST_ENABLED === 'true';
  if (pushEnabled && (!env.FCM_PROJECT_ID || !env.FCM_SERVICE_ACCOUNT_JSON)) throw new Error('Reminder push requires FCM configuration.');
  if (!digestEnabled) return { pushEnabled, digestEnabled };
  const digestAccountId = env.MAILPULSE_DIGEST_ACCOUNT_ID;
  const digestZone = env.MAILPULSE_DIGEST_TIME_ZONE;
  const hour = env.MAILPULSE_DIGEST_HOUR;
  if (!z.string().uuid().safeParse(digestAccountId).success || !digestZone || !hour || !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(hour)) {
    throw new Error('Digest requires a connected account ID, valid time zone and hour 0–23.');
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: digestZone }).format(0);
  } catch {
    throw new Error('Digest requires a valid IANA time zone.');
  }
  return { pushEnabled, digestEnabled, digestAccountId, digestZone, digestHour: Number(hour) };
}

// Calendar-day key, not UTC date. Both occurrences of a repeated DST hour
// produce one key. After the configured hour, a late cron run can catch up
// on the same local day without sending old missed days.
export function digestSlot(now: Date, zone: string, hour: number): string | null {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value || '';
  if (Number(part('hour')) < hour) return null;
  return [part('year'),part('month'),part('day')].join('-');
}

export type DigestCounts = { unreadImportant: number; openReminders: number; dueReminders: number; next24Hours: number };

export function digestMessage(day: string, counts: DigestCounts, appUrl: string) {
  return {
    subject: 'MailPulse daily digest — ' + day,
    body: [
      'Your MailPulse daily overview (' + day + ')',
      '',
      'Unread important inbox threads: ' + counts.unreadImportant,
      'Open reminders: ' + counts.openReminders,
      'Due or overdue reminders: ' + counts.dueReminders,
      'Reminders due within the next 24 hours: ' + counts.next24Hours,
      '',
      'Open MailPulse to review them: ' + appUrl,
      '',
      'Counts are based on MailPulse’s cached records, not a complete Gmail mailbox scan.',
      'This digest was enabled by the installation owner. It contains no email subjects, message bodies, or reminder titles.',
    ].join('\n'),
  };
}
