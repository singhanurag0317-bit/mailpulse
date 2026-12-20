'use client';

import { ApplicationTracker } from '../../components/ApplicationTracker';
import { HiringHint } from '../../components/HiringHint';
import { WorkspaceHeader } from '../../components/WorkspaceHeader';
import { ArrowLeft, Briefcase, Inbox, ListChecks, Bookmark, LayoutList } from 'lucide-react';
import { applicationCandidate, hiringHint } from '@mailpulse/shared';
import Link from 'next/link';
import { useState } from 'react';
import type { PriorityBreakdown } from '@mailpulse/shared';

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
  const [tracker, setTracker] = useState(false);
  const [filter, setFilter] = useState<Tab>('All');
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
            <button className="btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold" onClick={() => setTracker(v => !v)} aria-expanded={tracker}>
              <ListChecks className="h-4 w-4" aria-hidden="true" />
              {tracker ? 'Hide practice tracker' : 'Try application tracker'}
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col" aria-label="Filter sample messages">
            {tabs.map((tab) => {
              const Icon = icons[tab];
              return <button key={tab} type="button" aria-pressed={!tracker && filter === tab} onClick={() => { setFilter(tab); setTracker(false); }} className="nav-item shrink-0 whitespace-nowrap">
                <Icon className="h-4 w-4" aria-hidden="true" />{tab}
              </button>;
            })}
          </nav>
          <p className="hidden px-6 pt-4 text-xs text-muted md:block">Fictional emails only. No account is connected.</p>
        </aside>
        <div className={tracker ? 'flex min-h-0 min-w-0 flex-1' : 'hidden'}>
          <ApplicationTracker demo candidates={messages.flatMap(m => {
            const c = applicationCandidate(m.fromEmail, m.subject, m.snippet); return c ? [c] : [];
          })} />
        </div>
        <main className={tracker ? 'hidden' : 'min-h-0 min-w-0 flex-1 overflow-y-auto'}>
          <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
            <h1 className="text-xl font-semibold tracking-tight">Sample inbox</h1>
            <p className="mt-2 text-sm text-muted">Six fictional emails, ranked by the same rules as the live inbox. Choose Next steps to see hiring signals and delivery failures. No account required.</p>
            <section className="mt-5 overflow-hidden rounded-xl border border-line bg-panel" aria-label="Sample messages">
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                <h2 className="text-base font-semibold">{filter === 'All' ? 'Inbox' : filter}</h2>
                <p className="text-xs text-muted" aria-live="polite">{shown.length} sample {shown.length === 1 ? 'message' : 'messages'} · highest score first</p>
              </div>
              <ul className="divide-y divide-line">
                {shown.map(({ fromEmail, fromName, subject, snippet, priority }) => (
                  <li key={fromEmail} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="rounded-md border border-line bg-elevated px-2 py-0.5 font-medium text-ink">{tier[priority.tier]} priority · {priority.score}/100</span>
                      <span className="text-muted">{group[priority.category]}</span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold">{subject}</h3>
                    <p className="mt-1 text-sm text-muted">{fromName}</p>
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
