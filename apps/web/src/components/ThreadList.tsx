'use client';

import { Archive, Calendar, Inbox, SquarePen, Paperclip, Star } from 'lucide-react';
import { EmailThread } from '@mailpulse/shared';
import { categoryMeta, formatRelativeTime } from '@/lib/format';

interface ThreadListProps {
  threads: EmailThread[];
  selectedThreadId: string | null;
  onCompose: () => void;
  toolbar?: React.ReactNode;
  title: string;
  hasAccounts: boolean;
  onSelectThread: (thread: EmailThread) => void;
  onQuickAction: (threadId: string, action: 'star' | 'unstar' | 'archive' | 'unarchive') => void;
  onOpenAccounts: () => void;
}

export function ThreadList({
  threads,
  selectedThreadId,
  title,
  toolbar,
  onCompose,
  hasAccounts,
  onSelectThread,
  onQuickAction,
  onOpenAccounts,
}: ThreadListProps) {
  return (
    <section className="mail-list flex h-full w-full min-w-0 flex-col border-r border-line bg-canvas lg:w-[400px] xl:w-[460px] shrink-0">
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2.5">
        <h2 className="min-w-0 text-[32px] tracking-tight leading-tight font-extrabold">{title}</h2>
        <button onClick={onCompose} disabled={!hasAccounts} className="btn-primary flex items-center gap-1.5 rounded-xl px-3 min-h-11 text-[15px] font-semibold disabled:opacity-50 md:hidden">
          <SquarePen className="h-4 w-4"/>Compose
        </button>
        <span className="hidden md:block rounded-md border border-line bg-elevated px-2 py-0.5 font-mono text-xs text-ink/80 tabular-nums">
          {threads.length}
        </span>
      </div>

      {toolbar}
      <div className="flex-1 overflow-y-auto space-y-2.5 p-3">
        {threads.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <Inbox className="h-6 w-6 text-muted" />
            <p className="mt-3 text-sm font-medium text-ink">
              {hasAccounts ? 'No emails here' : 'No emails yet'}
            </p>
            <p className="mt-1 max-w-[230px] text-xs text-muted">
              {hasAccounts
                ? 'Nothing matches this view or search right now.'
                : 'Connect your Gmail accounts to view your real inbox here.'}
            </p>
            {!hasAccounts && (
              <button
                onClick={onOpenAccounts}
                className="btn-primary mt-4 rounded-md px-3 py-1.5 text-xs font-medium"
              >
                Add Gmail Account
              </button>
            )}
          </div>
        ) : (
          threads.map((thread) => {
            const selected = selectedThreadId === thread.id;
            const cat = categoryMeta(thread.category);
            return (
              <div
                key={thread.id}
                onClick={() => onSelectThread(thread)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.currentTarget === e.target && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectThread(thread);
                  }
                }}
                className={`mail-card group relative cursor-pointer rounded-2xl border bg-panel px-3.5 pt-3.5 pb-2.5 transition focus-visible:outline-accent ${
                  selected ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-accent'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className="relative grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#24242420] dark:bg-elevated font-bold text-ink">
                    {Array.from((thread.fromName || thread.fromEmail || '?').trim())[0]?.toUpperCase()}
                    {thread.isUnread && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-panel bg-accent"/>}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {thread.isUnread && <span className="sr-only">Unread message</span>}
                      <span className={`truncate text-base ${thread.isUnread ? 'font-bold' : 'font-medium'}`}>{thread.fromName || thread.fromEmail}</span>
                      <time dateTime={thread.lastMessageAt} suppressHydrationWarning className={`ml-auto shrink-0 text-xs tabular-nums ${thread.isUnread?'text-accent':'text-muted'}`}>
                        {formatRelativeTime(thread.lastMessageAt).split(',')[0]}
                      </time>
                    </div>
                    <p className="break-all text-[13px] font-semibold text-accent">{thread.accountEmail || thread.accountLabel}</p>
                  </div>
                </div>
                <div className={`mt-[9px] line-clamp-2 break-words text-base leading-snug ${thread.isUnread ? 'font-bold' : 'font-medium'}`}>{thread.subject}</div>
                <p className="mt-[3px] truncate text-sm text-muted">{thread.snippet}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {thread.priorityTier === 'P1' && (
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-semibold text-accent">
                      Important
                    </span>
                  )}
                  {thread.category !== 'GENERAL' && (
                    <span className={`rounded border px-1.5 py-px text-xs ${cat.className}`}>
                      {cat.label}
                    </span>
                  )}
                  {thread.hasAttachments && <Paperclip className="h-3.5 w-3.5" />}
                  {thread.extractedEvents.length > 0 && <Calendar className="h-3.5 w-3.5" />}

                  <div
                    className="ml-auto flex items-center gap-2 opacity-100 transition"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() =>
                        onQuickAction(thread.id, thread.isStarred ? 'unstar' : 'star')
                      }
                      title={thread.isStarred ? 'Unstar' : 'Star'}
                      aria-pressed={thread.isStarred}
                      className="mail-action"
                    >
                      <Star className={`h-4 w-4 ${thread.isStarred?'fill-current':''}`}/>
                      {thread.isStarred ? 'Unstar' : 'Star'}
                    </button>
                    <button onClick={() => onQuickAction(thread.id, thread.isArchived ? 'unarchive' : 'archive')} className="mail-action">
                      <Archive className="h-4 w-4"/>{thread.isArchived ? 'Restore' : 'Archive'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
