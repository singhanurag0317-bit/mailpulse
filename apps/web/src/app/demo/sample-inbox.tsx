'use client';

import { ApplicationTracker } from '../../components/ApplicationTracker';
import { HiringHint } from '../../components/HiringHint';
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

  return (
    <main className="h-dvh overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl px-4 py-7 sm:px-8 sm:py-12">
        <Link href="/" className="text-sm font-semibold text-sky-300 underline underline-offset-4">Back to MailPulse</Link>
        <p className="mt-9 text-xs font-semibold uppercase tracking-widest text-sky-300">MailPulse · Sample inbox</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">See what needs attention</h1>
        <p className="mt-4 max-w-xl text-slate-300">
          Six fictional emails, ranked with the same rules as the live inbox.
          Choose Next steps to see hiring signals and delivery failures. No account required.
        </p>
        <button className="mt-5 rounded-lg border border-sky-300 px-4 py-2 text-sm font-medium text-sky-300 hover:bg-slate-800" onClick={() => setTracker(v => !v)} aria-expanded={tracker}>
          {tracker ? 'Hide practice tracker' : 'Try application tracker'}
        </button>
        {tracker && <div className="mt-5 overflow-hidden rounded-xl border border-slate-700"><ApplicationTracker demo candidates={messages.flatMap(m => {
          const c = applicationCandidate(m.fromEmail, m.subject, m.snippet); return c ? [c] : [];
        })} /></div>}
        <div className="mt-7 flex flex-wrap gap-2" role="group" aria-label="Filter sample messages">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={filter === tab}
              onClick={() => setFilter(tab)}
              className={`rounded-full border px-4 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${filter === tab ? 'border-sky-300 bg-sky-300 text-slate-950' : 'border-slate-600 text-slate-200 hover:bg-slate-800'}`}
            >
              {tab}
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm text-slate-400" aria-live="polite">
          {shown.length} sample {shown.length === 1 ? 'message' : 'messages'} · highest score first
        </p>
        <ul className="mt-3 space-y-3">
          {shown.map(({ fromEmail, fromName, subject, snippet, priority }) => (
            <li key={fromEmail} className="rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-medium text-sky-300">{tier[priority.tier]} priority · {priority.score}/100</span>
                <span className="text-slate-400">{group[priority.category]}</span>
              </div>
              <h2 className="mt-2 text-lg font-semibold">{subject}</h2>
              <p className="mt-1 text-sm text-slate-400">{fromName}</p>
              <p className="mt-2 text-sm text-slate-200">{snippet}</p>
              <HiringHint subject={subject} snippet={snippet} />
              <p className="mt-3 text-sm text-slate-400">
                Why this rank: {priority.reasons.length ? priority.reasons.join(', ') : 'No priority rules matched.'}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
