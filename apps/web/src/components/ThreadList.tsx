'use client';

import { Archive, Calendar, Inbox, Paperclip, Star } from 'lucide-react';
import { EmailThread } from '@mailpulse/shared';
import { categoryMeta, formatRelativeTime } from '@/lib/format';

interface ThreadListProps {
  threads: EmailThread[];
  selectedThreadId: string | null;
  toolbar?: React.ReactNode;
  title: string;
  hasAccounts: boolean;
  onSelectThread: (thread: EmailThread) => void;
  onQuickAction: (threadId: string, action: 'star' | 'unstar' | 'archive') => void;
  onOpenAccounts: () => void;
}

export function ThreadList({
  threads,
  selectedThreadId,
  title,
  toolbar,
  hasAccounts,
  onSelectThread,
  onQuickAction,
  onOpenAccounts,
}: ThreadListProps) {
  return (
    <section className="flex h-full w-full min-w-0 flex-col border-r border-line bg-panel lg:w-[400px] xl:w-[460px] shrink-0">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 className="text-[28px] leading-tight font-bold">{title}</h2>
        <span className="rounded-md border border-line bg-elevated px-2 py-0.5 font-mono text-xs text-ink/80 tabular-nums">
          {threads.length}
        </span>
      </div>

      {toolbar}
      <div className="flex-1 overflow-y-auto divide-y divide-line">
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
                  if (e.key === 'Enter' || e.key === ' ') onSelectThread(thread);
                }}
                className={`group relative cursor-pointer px-5 py-4 transition ${
                  selected ? 'bg-elevated' : 'hover:bg-elevated/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  {thread.isUnread && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-ink" />
                  )}
                  <span
                    className={`truncate text-sm ${
                      thread.isUnread ? 'font-semibold text-ink' : 'font-medium text-muted'
                    }`}
                  >
                    {thread.fromName || thread.fromEmail}
                  </span>
                  <span
                    suppressHydrationWarning
                    className="ml-auto shrink-0 font-mono text-xs text-muted tabular-nums"
                  >
                    {formatRelativeTime(thread.lastMessageAt)}
                  </span>
                </div>

                <div
                  className={`mt-1.5 line-clamp-1 text-sm ${
                    thread.isUnread ? 'font-semibold text-ink' : 'text-ink/90'
                  }`}
                >
                  {thread.subject}
                </div>

                <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">
                  {thread.snippet}
                </p>

                <div className="mt-2.5 flex items-center gap-2 text-xs text-muted">
                  {thread.priorityTier === 'P1' && (
                    <span className="rounded bg-ink px-2 py-0.5 text-[11px] font-medium text-panel">
                      Important
                    </span>
                  )}
                  {thread.category !== 'GENERAL' && (
                    <span className={`rounded border px-2 py-0.5 text-[11px] ${cat.className}`}>
                      {cat.label}
                    </span>
                  )}
                  <span className="min-w-0 break-all font-semibold text-[var(--accent)]" title={thread.accountEmail}>{thread.accountEmail || thread.accountLabel}</span>
                  {thread.hasAttachments && <Paperclip className="h-3.5 w-3.5" />}
                  {thread.extractedEvents.length > 0 && <Calendar className="h-3.5 w-3.5" />}

                  <div
                    className="ml-auto flex items-center gap-1.5 opacity-100 transition"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() =>
                        onQuickAction(thread.id, thread.isStarred ? 'unstar' : 'star')
                      }
                      title={thread.isStarred ? 'Unstar' : 'Star'}
                      className="icon-button"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          thread.isStarred ? 'fill-ink text-ink' : 'text-muted'
                        }`}
                      />
                    </button>
                    <button
                      onClick={() => onQuickAction(thread.id, 'archive')}
                      title="Archive"
                      className="icon-button"
                    >
                      <Archive className="h-4 w-4" />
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
