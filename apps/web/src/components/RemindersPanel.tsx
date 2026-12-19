'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Plus,
  Trash2,
  Video,
} from 'lucide-react';
import { buildGoogleCalendarUrl, ReminderItem } from '@mailpulse/shared';
import { formatFullTimestamp } from '@/lib/format';

interface RemindersPanelProps {
  reminders: ReminderItem[];
  isConnected: boolean;
  onToggle: (id: string, completed: boolean) => void;
  onDelete: (id: string) => void;
  onCreate: (item: { title: string; dueAt: string; calendarUrl: string }) => void;
}

export function RemindersPanel({
  reminders,
  isConnected,
  onToggle,
  onDelete,
  onCreate,
}: RemindersPanelProps) {
  const [title, setTitle] = useState('');
  const [dueLocal, setDueLocal] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueLocal) return;
    const dueDate = new Date(dueLocal);
    if (Number.isNaN(dueDate.getTime())) return;
    onCreate({
      title: title.trim(),
      dueAt: dueDate.toISOString(),
      calendarUrl: buildGoogleCalendarUrl({
        title: title.trim(),
        date: dueDate,
        hasTime: true,
        details: 'Created from MailPulse',
      }),
    });
    setTitle('');
    setDueLocal('');
  };

  const pending = reminders.filter((r) => !r.completed);
  const completed = reminders.filter((r) => r.completed);

  return (
    <main className="flex-1 overflow-y-auto bg-canvas p-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Reminders</h2>
            <p className="text-xs text-muted">
              Keep track of follow-ups, interviews, and deadlines.
            </p>
          </div>
          <span className="font-mono text-xs text-muted">{pending.length} open</span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel p-3"
        >
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a reminder…"
            className="min-w-[180px] flex-1 rounded-md border border-line bg-canvas px-3 py-1.5 text-sm outline-none focus:border-ink/40"
          />
          <input
            required
            type="datetime-local"
            value={dueLocal}
            onChange={(e) => setDueLocal(e.target.value)}
            className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
          />
          <button
            type="submit"
            disabled={!isConnected}
            className="btn-primary inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>

        <div className="space-y-2">
          {pending.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line p-8 text-center text-xs text-muted">
              {isConnected
                ? 'No reminders yet. Save one from an email or add it above.'
                : 'Connect your database and Gmail account to save reminders.'}
            </div>
          ) : (
            pending.map((rem) => (
              <div
                key={rem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel p-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    onClick={() => onToggle(rem.id, true)}
                    className="mt-0.5 text-muted hover:text-ink"
                    title="Complete"
                  >
                    <Circle className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{rem.title}</div>
                    <div suppressHydrationWarning className="mt-0.5 text-xs text-muted">
                      {formatFullTimestamp(rem.dueAt)}
                      {rem.accountEmail ? ` · ${rem.accountEmail}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {rem.meetingUrl && (
                    <a
                      href={rem.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-line bg-elevated px-2 py-1 text-[11px] hover:opacity-80"
                    >
                      <Video className="h-3 w-3" /> Join
                    </a>
                  )}
                  {rem.calendarUrl && (
                    <a
                      href={rem.calendarUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-line bg-elevated px-2 py-1 text-[11px] hover:opacity-80"
                    >
                      <ExternalLink className="h-3 w-3" /> Calendar
                    </a>
                  )}
                  <button
                    onClick={() => onDelete(rem.id)}
                    className="rounded p-1 text-muted hover:text-ink"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {completed.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="text-xs text-muted">Completed ({completed.length})</div>
            {completed.map((rem) => (
              <div
                key={rem.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel/60 px-3.5 py-2.5 opacity-60"
              >
                <div className="flex items-center gap-2.5">
                  <button onClick={() => onToggle(rem.id, false)} className="text-ink">
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <span className="text-xs line-through">{rem.title}</span>
                </div>
                <button
                  onClick={() => onDelete(rem.id)}
                  className="rounded p-1 text-muted hover:text-ink"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
