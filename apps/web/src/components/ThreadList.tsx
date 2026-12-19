'use client';

import { Archive, Calendar, Inbox, Paperclip, Star } from 'lucide-react';
import { EmailThread } from '@mailpulse/shared';
import { categoryMeta, formatRelativeTime } from '@/lib/format';

interface ThreadListProps {
  threads: EmailThread[];
  selectedThreadId: string | null;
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
  hasAccounts,
  onSelectThread,
  onQuickAction,
  onOpenAccounts,
}: ThreadListProps) {
  return (
    <section className="flex h-full w-full min-w-0 flex-col border-r border-line bg-panel lg:w-[340px] xl:w-[400px] shrink-0">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="font-mono text-xs text-muted tabular-nums">
          {threads.length}
        </span>
      </div>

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
                className={`group relative cursor-pointer px-4 py-3.5 transition ${
                  selected ? 'bg-elevated' : 'hover:bg-elevated/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  {thread.isUnread && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink" />
                  )}
                  <span
                    className={`truncate text-[13px] ${
                      thread.isUnread ? 'font-semibold text-ink' : 'text-muted'
                    }`}
                  >
                    {thread.fromName || thread.fromEmail}
                  </span>
                  <span
                    suppressHydrationWarning
                    className="ml-auto shrink-0 font-mono text-[11px] text-muted tabular-nums"
                  >
                    {formatRelativeTime(thread.lastMessageAt)}
                  </span>
                </div>

                <div
                  className={`mt-1 line-clamp-1 text-[13px] ${
                    thread.isUnread ? 'font-semibold text-ink' : 'text-ink/85'
                  }`}
                >
                  {thread.subject}
                </div>

                <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                  {thread.snippet}
                </p>

                <div className="mt-2 flex items-center gap-2 text-[11px] text-muted">
                  {thread.priorityTier === 'P1' && (
                    <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] font-medium text-panel">
                      Important
                    </span>
                  )}
                  {thread.category !== 'GENERAL' && (
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] ${cat.className}`}>
                      {cat.label}
                    </span>
                  )}
                  <span className="truncate">{thread.accountLabel}</span>
                  {thread.hasAttachments && <Paperclip className="h-3 w-3" />}
                  {thread.extractedEvents.length > 0 && <Calendar className="h-3 w-3" />}

                  <div
                    className="ml-auto flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() =>
                        onQuickAction(thread.id, thread.isStarred ? 'unstar' : 'star')
                      }
                      title={thread.isStarred ? 'Unstar' : 'Star'}
                      className="rounded p-1 hover:bg-panel"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          thread.isStarred ? 'fill-ink text-ink' : 'text-muted'
                        }`}
                      />
                    </button>
                    <button
                      onClick={() => onQuickAction(thread.id, 'archive')}
                      title="Archive"
                      className="rounded p-1 text-muted hover:bg-panel hover:text-ink"
                    >
                      <Archive className="h-3.5 w-3.5" />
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
