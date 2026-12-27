'use client';

import { ApplicationTracker } from '../../components/ApplicationTracker';
import { HiringHint } from '../../components/HiringHint';
import { WorkspaceHeader } from '../../components/WorkspaceHeader';
import { RemindersPanel } from '../../components/RemindersPanel';
import { ArrowLeft, Briefcase, Inbox, ListChecks, Bookmark, LayoutList, CalendarClock } from 'lucide-react';
import { applicationCandidate, hiringHint } from '@mailpulse/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PriorityBreakdown, ReminderItem } from '@mailpulse/shared';

type SampleMessage = {
  fromEmail: string;
  fromName: string;
  subject: string;
  snippet: string;
  priority: PriorityBreakdown;
};

const tabs = ['All', 'Next steps', 'Hiring', 'Work', 'General'] as const;
type Tab = (typeof tabs)[number];

const group = {
  INTERVIEW: 'Hiring', JOB: 'Hiring', WORK: 'Work', CLIENT: 'Work',
  FINANCE: 'General', SECURITY: 'General', GENERAL: 'General',
} as const;

const tier = { P1: 'High', P2: 'Medium', NORMAL: 'Normal' } as const;

export function SampleInbox({ messages }: { messages: SampleMessage[] }) {
  const [view, setView] = useState<'inbox' | 'applications' | 'reminders'>('inbox');
  const tracker = view === 'applications';
  const [filter, setFilter] = useState<Tab>('All');
  const [items, setItems] = useState<ReminderItem[]>([]);
  useEffect(() => {
    const now = Date.now();
    setItems([
      { id: 'sample-follow-up', title: 'Follow up with Harbour Labs', threadId: null, completed: false, createdAt: new Date(now).toISOString(), dueAt: new Date(now - 60 * 60_000).toISOString() },
      { id: 'sample-assessment', title: 'Complete Orchard Careers assessment', threadId: null, completed: false, createdAt: new Date(now).toISOString(), dueAt: new Date(now + 6 * 3600_000).toISOString() },
      { id: 'sample-interview', title: 'Prepare for Studio Hiring interview', threadId: null, completed: false, createdAt: new Date(now).toISOString(), dueAt: new Date(now + 2 * 24 * 3600_000).toISOString() },
    ]);
  }, []);
  const addReminder = async (data: {title: string; dueAt: string; calendarUrl: string; threadId?: string}) => {
    setItems(prev => [...prev, { ...data, id: crypto.randomUUID(), threadId: data.threadId ?? null, completed: false, createdAt: new Date().toISOString() }]);
    return true;
  };
  const shown = messages.filter((message) => filter === 'Next steps' ? !!hiringHint(message.subject, message.snippet) : filter === 'All' || group[message.priority.category] === filter);

  const icons = { All: Inbox, 'Next steps': Bookmark, Hiring: Briefcase, Work: LayoutList, General: Inbox };
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <WorkspaceHeader actions={<Link href="/" className="btn-secondary inline-flex shrink-0 items-center gap-2 px-2 sm:px-3">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Back to MailPulse</span>
        <span className="sm:hidden">Back</span>
      </Link>}>
        <span className="truncate text-xs text-muted">Sample inbox</span>
      </WorkspaceHeader>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="shrink-0 border-b border-line bg-panel md:flex md:w-64 md:flex-col md:border-b-0 md:border-r xl:w-72">
          <div className="p-3 md:p-4">
            <button className="btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold" onClick={() => setView(tracker ? 'inbox' : 'applications')} aria-expanded={tracker}>
              <ListChecks className="h-4 w-4" aria-hidden="true" />
              {tracker ? 'Hide practice tracker' : 'Try application tracker'}
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col" aria-label="Filter sample messages">
            {tabs.map((tab) => {
              const Icon = icons[tab];
              return <button key={tab} type="button" aria-pressed={view === 'inbox' && filter === tab} onClick={() => { setFilter(tab); setView('inbox'); }} className="nav-item shrink-0 whitespace-nowrap">
                <Icon className="h-4 w-4" aria-hidden="true" />{tab}
              </button>;
            })}
            <button type="button" className="nav-item shrink-0 whitespace-nowrap" aria-pressed={view === 'reminders'} onClick={() => setView('reminders')}>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />Reminders
            </button>
          </nav>
          <p className="hidden px-6 pt-4 text-xs text-muted md:block">Fictional emails only. No account is connected.</p>
        </aside>
        <div className={tracker ? 'flex min-h-0 min-w-0 flex-1' : 'hidden'}>
          <ApplicationTracker demo onCreateFollowUp={addReminder} candidates={messages.flatMap(m => {
            const c = applicationCandidate(m.fromEmail, m.subject, m.snippet); return c ? [c] : [];
          })} />
        </div>
        <div className={view === 'reminders' ? 'flex min-h-0 min-w-0 flex-1' : 'hidden'}>
          <RemindersPanel demo isConnected reminders={items} onCreate={addReminder}
            onToggle={async (id, completed) => { setItems(prev => prev.map(item => item.id === id ? { ...item, completed } : item)); return true; }}
            onDelete={async id => { setItems(prev => prev.filter(item => item.id !== id)); return true; }}
          />
        </div>
        <main className={view !== 'inbox' ? 'hidden' : 'min-h-0 min-w-0 flex-1 overflow-y-auto'}>
          <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
            <h1 className="text-[32px] font-extrabold tracking-tight">Sample inbox</h1>
            <p className="mt-2 text-sm text-muted">Six fictional emails, ranked by the same rules as the live inbox. Choose Next steps to see hiring signals and delivery failures. No account required.</p>
            <section className="mt-5" aria-label="Sample messages">
              <div className="mailbox-banner flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <h2 className="text-base font-semibold">{filter === 'All' ? 'Inbox' : filter}</h2>
                <p className="text-xs text-white" aria-live="polite">{shown.length} sample {shown.length === 1 ? 'message' : 'messages'} · highest score first</p>
              </div>
              <ul className="mt-3 space-y-3">
                {shown.map(({ fromEmail, fromName, subject, snippet, priority }) => (
                  <li key={fromEmail} className="rounded-[18px] border border-line bg-panel p-4 sm:p-5">
                    <div className="mb-3 flex items-center gap-2.5">
                      <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-[var(--accent-soft)] font-bold text-accent">{fromName[0]}</span>
                      <div className="min-w-0"><p className="font-bold">{fromName}</p><p className="break-all text-[13px] font-semibold text-accent">{fromEmail}</p></div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 font-semibold text-accent">{tier[priority.tier]} priority · {priority.score}/100</span>
                      <span className="text-muted">{group[priority.category]}</span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold">{subject}</h3>

                    <p className="mt-2 text-sm text-ink">{snippet}</p>
                    <HiringHint subject={subject} snippet={snippet} />
                    <p className="mt-3 text-xs text-muted">Why this rank: {priority.reasons.length ? priority.reasons.join(', ') : 'No priority rules matched.'}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
