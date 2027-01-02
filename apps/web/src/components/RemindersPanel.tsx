'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, ExternalLink, Plus, Trash2, Video } from 'lucide-react';
import { buildGoogleCalendarUrl, ReminderItem } from '@mailpulse/shared';
import { formatFullTimestamp } from '@/lib/format';
import { reminderPeriod } from '@/lib/reminder-schedule';

interface RemindersPanelProps {
  reminders: ReminderItem[];
  isConnected: boolean;
  demo?: boolean;
  member?: boolean;
  onToggle: (id: string, completed: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onCreate: (item: { title: string; dueAt: string; calendarUrl: string }) => Promise<boolean>;
}
type DeliveryStatus = {
  pushEnabled?: boolean; digestEnabled?: boolean; digestZone?: string; digestHour?: number;
  state: 'disabled' | 'configured' | 'unavailable' | 'configuration-error';
  recent: { kind: string; status: string; created_at: string }[];
};

function ScheduledDeliveryStatus({ connected }: { connected: boolean }) {
  const [status, setStatus] = useState<DeliveryStatus | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!connected) return;
    let active = true;
    fetch('/api/jobs', { cache: 'no-store' }).then(async res => {
      if (!res.ok) throw new Error('Unavailable');
      const data = await res.json();
      if (active) setStatus(data);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [connected]);
  if (!connected) return null;
  return <details className="rounded-lg border border-line bg-panel p-3.5 text-sm">
    <summary className="cursor-pointer font-medium">Scheduled delivery</summary>
    <div className="mt-3 space-y-2 text-xs text-muted">
      {error ? <p role="alert">Delivery status unavailable.</p> : !status ? <p>Checking configuration…</p> : <>
        <p>Reminder push: {status.pushEnabled ? 'Enabled in configuration' : 'Off'} · Daily email digest: {status.digestEnabled ? 'Enabled in configuration' : 'Off'}</p>
        {status.digestEnabled && <p>Daily after {String(status.digestHour ?? 0).padStart(2, '0')}:00 ({status.digestZone}); sent only to the selected connected account itself.</p>}
        <p>{status.state === 'configured' ? 'Scheduler settings are present. Delivery requires a working external cron job.' :
          status.state === 'disabled' ? 'To enable delivery, configure the optional scheduled jobs in your deployment. In-app reminders remain available.' :
          'Scheduled delivery needs configuration or database migration. Check deployment settings.'}</p>
        {status.recent?.length > 0 && <ul className="space-y-1 border-t border-line pt-2">
          {status.recent.map((job, i) => <li key={i} className="flex flex-wrap justify-between gap-2">
            <span>{job.kind === 'digest' ? 'Daily digest' : 'Reminder'} · {formatFullTimestamp(job.created_at)}</span>
            <span className="font-medium text-ink">{job.status === 'claimed' || job.status === 'uncertain' ? 'Unconfirmed — review' : job.status === 'sent' ? 'Provider accepted' : 'Skipped'}</span>
          </li>)}
        </ul>}
      </>}
    </div>
  </details>;
}

export function RemindersPanel({ member, reminders, isConnected, demo = false, onToggle, onDelete, onCreate }: RemindersPanelProps) {
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState(24);
  const [dueLocal, setDueLocal] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || (!hours && !dueLocal) || creating) return;
    const dueDate = hours ? new Date(Date.now() + hours * 3600000) : new Date(dueLocal);
    if (Number.isNaN(dueDate.getTime())) return;
    setCreating(true);
    try {
      const ok = await onCreate({
        title: title.trim(), dueAt: dueDate.toISOString(),
        calendarUrl: buildGoogleCalendarUrl({ title: title.trim(), date: dueDate, hasTime: true, details: 'Created from MailPulse' }),
      });
      if (ok) { setTitle(''); setDueLocal(''); }
    } finally { setCreating(false); }
  }

  async function perform(id: string, action: () => Promise<boolean>) {
    if (busyId) return;
    setBusyId(id);
    try { await action(); } finally { setBusyId(null); }
  }

  const sorted = [...reminders].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const groups = [
    { key: 'due', name: 'Due and overdue', rows: sorted.filter(r => reminderPeriod(r, now) === 'due') },
    { key: 'upcoming', name: 'Next 24 hours', rows: sorted.filter(r => reminderPeriod(r, now) === 'upcoming') },
    { key: 'later', name: 'Later', rows: sorted.filter(r => reminderPeriod(r, now) === 'later') },
    { key: 'completed', name: 'Completed', rows: sorted.filter(r => r.completed) },
  ];
  const pending = reminders.filter(r => !r.completed).length;
  return (
    <main className="reminder-screen min-w-0 flex-1 overflow-y-auto bg-canvas p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1>Reminders</h1><span className="text-xs text-muted">{pending} open</span>
        </header>
        {demo && <p className="text-sm text-muted">Fictional practice reminders · changes reset on refresh. No notifications or email will be sent.</p>}
        <form onSubmit={handleSubmit} className="space-y-2.5 rounded-xl border border-line bg-panel p-[13px]">
          <input aria-label="Title" required maxLength={160} value={title} disabled={creating} onChange={e => setTitle(e.target.value)} placeholder="Add a reminder…" className="block w-full" />
          <div className="flex flex-wrap gap-1.5">
            {([['In 3h',3],['Tomorrow',24],['In 3 days',72],['Next week',168],['Custom',0]] as const).map(([label, offset]) =>
              <button type="button" key={label} disabled={creating} aria-pressed={hours === offset} onClick={() => setHours(offset)}
                className="border border-[var(--control)] bg-canvas px-2.5 text-muted aria-pressed:bg-accent aria-pressed:text-[var(--accent-fg)]">{label}</button>)}
          </div>
          {!hours && <label className="block text-xs font-medium">Date and time (local)
            <input required type="datetime-local" disabled={creating} value={dueLocal} onChange={e => setDueLocal(e.target.value)} className="block w-full" />
          </label>}
          <button type="submit" disabled={!title.trim() || !isConnected || creating} className="btn-primary inline-flex w-full items-center justify-center gap-1 disabled:opacity-40">
            <Plus size={15}/>{creating ? 'Saving…' : 'Add Reminder'}
          </button>
        </form>
        <details><summary className="cursor-pointer py-2 text-sm text-muted">Reminder overview</summary>
        <div className="grid grid-cols-3 gap-3">
          {[[pending, 'Open'], [groups[0].rows.length, 'Due'], [groups[1].rows.length, 'Next 24h']].map(([count, label]) =>
            <div key={label} className="rounded-xl border border-line bg-panel p-4"><div className="text-xs text-muted">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{count}</div></div>)}
        </div>
        </details>
        {pending === 0 && <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-muted">
          {isConnected ? 'No open reminders. Add one above or save a deadline from an email.' : 'Connect your database and Gmail account to save reminders.'}
        </div>}
        {groups.filter(g => g.rows.length > 0).map(group => <section key={group.key} className="space-y-2">
          <h2 className="text-sm font-semibold">{group.name} <span className="ml-1 text-xs font-normal text-muted">({group.rows.length})</span></h2>
          {group.rows.map(rem => (
            <div key={rem.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel p-3.5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <button disabled={busyId !== null} onClick={() => void perform(rem.id, () => onToggle(rem.id, !rem.completed))} className="mt-0.5 shrink-0 text-muted hover:text-ink disabled:opacity-40" aria-label={rem.completed ? 'Reopen ' + rem.title : 'Complete ' + rem.title}>
                  {rem.completed ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                </button>
                <div className="min-w-0">
                  <div className={'break-words text-sm font-medium ' + (rem.completed ? 'line-through text-muted' : '')}>{rem.title}</div>
                  <div suppressHydrationWarning className="mt-0.5 break-words text-xs text-muted">{formatFullTimestamp(rem.dueAt)}{rem.accountEmail ? ` · ${rem.accountEmail}` : ''}</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!rem.completed && rem.meetingUrl && <a href={rem.meetingUrl} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1 px-2 py-1 text-xs"><Video className="h-3 w-3" /> Join</a>}
                {!rem.completed && rem.calendarUrl && <a href={rem.calendarUrl} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1 px-2 py-1 text-xs"><ExternalLink className="h-3 w-3" /> Calendar</a>}
                <button disabled={busyId !== null} onClick={() => void perform(rem.id, () => onDelete(rem.id))} className="icon-button disabled:opacity-40" aria-label={'Delete ' + rem.title}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </section>)}
        {!member && <>{!demo && <ScheduledDeliveryStatus connected={isConnected} />}</>}
      </div>
    </main>
  );
}
