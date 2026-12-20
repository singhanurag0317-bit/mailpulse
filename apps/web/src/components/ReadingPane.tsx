'use client';

import { HiringHint } from './HiringHint';
import { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BellPlus,
  Calendar,
  Clock,
  Download,
  ExternalLink,
  Forward,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  Send,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import { EmailThread, ExtractedEvent, ThreadActionPayload } from '@mailpulse/shared';
import {
  categoryMeta,
  formatBytes,
  formatFullTimestamp,
} from '@/lib/format';

interface ReadingPaneProps {
  thread: EmailThread | null;
  loadingBody?: boolean;
  onAction: (threadId: string, payload: ThreadActionPayload) => void;
  onReply: (thread: EmailThread, mode: 'reply' | 'forward') => void;
  onQuickInlineSend: (thread: EmailThread, text: string) => Promise<boolean>;
  onSaveReminder: (thread: EmailThread, ev: ExtractedEvent) => void;
  onBackMobile?: () => void;
}

export function ReadingPane({
  thread,
  loadingBody,
  onAction,
  onReply,
  onQuickInlineSend,
  onSaveReminder,
  onBackMobile,
}: ReadingPaneProps) {
  const [quickReply, setQuickReply] = useState('');
  const [sending, setSending] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);

  if (!thread) {
    return (
      <main className="hidden min-w-0 flex-1 flex-col items-center justify-center bg-canvas p-8 text-center lg:flex">
        <p className="text-sm font-medium text-ink">Select an email to read</p>
        <p className="mt-1 text-xs text-muted">
          Use J / K to move between emails or Ctrl + K to search.
        </p>
      </main>
    );
  }

  const cat = categoryMeta(thread.category);
  const messages = thread.messages?.length
    ? thread.messages
    : [
        {
          id: thread.id,
          gmailMessageId: thread.gmailThreadId,
          fromName: thread.fromName,
          fromEmail: thread.fromEmail,
          to: thread.to,
          subject: thread.subject,
          date: thread.lastMessageAt,
          bodyText: thread.snippet,
          attachments: thread.attachments,
        },
      ];

  const handleSnooze = (hours: number) => {
    const until = new Date(Date.now() + hours * 3600_000).toISOString();
    onAction(thread.id, { action: 'snooze', snoozedUntil: until });
    setSnoozeOpen(false);
  };

  const handleQuickSend = async () => {
    if (!quickReply.trim()) return;
    setSending(true);
    try {
      if (await onQuickInlineSend(thread, quickReply.trim())) setQuickReply('');
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-5 py-3">
        {onBackMobile && (
          <button
            onClick={onBackMobile}
            className="mr-1 rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink lg:hidden"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}

        <button
          disabled={!thread.messages?.length}
                onClick={() => onReply(thread, 'reply')}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-elevated px-3.5 py-2 text-sm font-medium text-ink hover:opacity-85"
        >
          <Reply className="h-4 w-4" /> Reply
        </button>
        <button
          disabled={!thread.messages?.length}
                onClick={() => onReply(thread, 'forward')}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2 text-sm text-muted hover:bg-elevated hover:text-ink"
        >
          <Forward className="h-4 w-4" /> Forward
        </button>

        <div className="mx-1 h-5 w-px bg-line" />

        <button
          onClick={() =>
            onAction(thread.id, { action: thread.isArchived ? 'unarchive' : 'archive' })
          }
          title="Archive"
          className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink"
        >
          <Archive className="h-[18px] w-[18px]" />
        </button>

        <button
          onClick={() =>
            onAction(thread.id, { action: thread.isStarred ? 'unstar' : 'star' })
          }
          title="Star"
          className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink"
        >
          <Star className={`h-[18px] w-[18px] ${thread.isStarred ? 'fill-ink text-ink' : ''}`} />
        </button>

        <button
          onClick={() =>
            onAction(thread.id, { action: thread.isUnread ? 'read' : 'unread' })
          }
          title={thread.isUnread ? 'Mark read' : 'Mark unread'}
          className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink"
        >
          {thread.isUnread ? <MailOpen className="h-[18px] w-[18px]" /> : <Mail className="h-[18px] w-[18px]" />}
        </button>

        <div className="relative">
          <button
            onClick={() => setSnoozeOpen((v) => !v)}
            title="Snooze"
            className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink"
          >
            <Clock className="h-[18px] w-[18px]" />
          </button>
          {snoozeOpen && (
            <div className="absolute left-0 top-9 z-20 w-40 rounded-lg border border-line bg-panel p-1 shadow-lg">
              <button
                onClick={() => handleSnooze(3)}
                className="flex w-full justify-between rounded px-2 py-1.5 text-xs hover:bg-elevated"
              >
                Later today <span className="text-muted">3h</span>
              </button>
              <button
                onClick={() => handleSnooze(24)}
                className="flex w-full justify-between rounded px-2 py-1.5 text-xs hover:bg-elevated"
              >
                Tomorrow <span className="text-muted">1d</span>
              </button>
              <button
                onClick={() => handleSnooze(72)}
                className="flex w-full justify-between rounded px-2 py-1.5 text-xs hover:bg-elevated"
              >
                In 3 days <span className="text-muted">3d</span>
              </button>
              <button
                onClick={() => handleSnooze(168)}
                className="flex w-full justify-between rounded px-2 py-1.5 text-xs hover:bg-elevated"
              >
                Next week <span className="text-muted">7d</span>
              </button>
            </div>
          )}
        </div>

        <button
          onClick={() => onAction(thread.id, { action: 'trash' })}
          title="Move to Trash"
          className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-ink"
        >
          <Trash2 className="h-[18px] w-[18px]" />
        </button>

        <span className="ml-auto hidden text-xs text-muted xl:inline">
          {thread.accountEmail}
        </span>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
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
              <span className="text-muted">
                {thread.priorityReasons.join(' · ')}
              </span>
            </div>
            <h1 className="mt-2.5 text-xl font-semibold leading-snug sm:text-2xl">
              {thread.subject}
            </h1>
            <HiringHint subject={thread.subject} snippet={thread.snippet} />
          </div>

          {thread.extractedEvents.length > 0 && (
            <div className="rounded-lg border border-line bg-panel p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <Calendar className="h-3.5 w-3.5 text-muted" />
                Dates found in this email
              </div>
              {thread.extractedEvents.map((ev, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-elevated px-3 py-2"
                >
                  <div className="min-w-0">
                    <div suppressHydrationWarning className="text-xs font-medium">
                      {ev.displayLabel}
                    </div>
                    <div className="truncate text-[11px] text-muted">{ev.sourceText}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ev.meetingUrl && (
                      <a
                        href={ev.meetingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-line bg-panel px-2 py-1 text-[11px] font-medium hover:opacity-80"
                      >
                        <Video className="h-3 w-3" /> Join
                      </a>
                    )}
                    <button
                      disabled={ev.needsTimezoneReview !== false || !ev.hasTime}
                      title={ev.needsTimezoneReview !== false || !ev.hasTime ? "Confirm a date and timezone using a manual reminder" : "Save reminder"}
                      onClick={() => onSaveReminder(thread, ev)}
                      className="inline-flex items-center gap-1 rounded border border-line bg-panel px-2 py-1 text-[11px] font-medium hover:opacity-80"
                    >
                      <BellPlus className="h-3 w-3" /> Remind
                    </button>
                    <a
                      href={ev.calendarUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium"
                    >
                      <ExternalLink className="h-3 w-3" /> Add to Calendar
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}

          {loadingBody ? (
            <div className="rounded-lg border border-line bg-panel p-6 text-center text-xs text-muted">
              Loading full email…
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => (
                <article
                  key={msg.id}
                  className="rounded-lg border border-line bg-panel p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                    <div>
                      <div className="text-sm font-medium">{msg.fromName}</div>
                      <div className="text-xs text-muted">
                        {msg.fromEmail} → {msg.to.join(', ')}
                      </div>
                    </div>
                    <span suppressHydrationWarning className="text-xs text-muted">
                      {formatFullTimestamp(msg.date)}
                    </span>
                  </div>

                  <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed text-ink">
                    {msg.bodyText}
                  </div>

                  {msg.attachments.length > 0 && (
                    <div className="mt-4 border-t border-line pt-3">
                      <div className="mb-2 flex items-center gap-1.5 text-xs text-muted">
                        <Paperclip className="h-3.5 w-3.5" />
                        Attachments ({msg.attachments.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={`/api/threads/${encodeURIComponent(
                              thread.id
                            )}/attachments/${encodeURIComponent(
                              att.id
                            )}?messageId=${encodeURIComponent(
                              att.messageId || msg.gmailMessageId
                            )}&filename=${encodeURIComponent(
                              att.filename
                            )}&mimeType=${encodeURIComponent(att.mimeType)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-md border border-line bg-elevated px-2.5 py-1.5 text-xs hover:opacity-80"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span className="max-w-[200px] truncate">{att.filename}</span>
                            <span className="text-muted">{formatBytes(att.sizeBytes)}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {/* Simple Quick Reply */}
          <div className="rounded-lg border border-line bg-panel p-3.5">
            <div className="mb-2 text-xs text-muted">
              Reply from <span className="text-ink font-medium">{thread.accountEmail}</span>
            </div>
            <textarea
              value={quickReply}
              onChange={(e) => setQuickReply(e.target.value)}
              rows={3}
              placeholder="Write a reply…"
              className="w-full resize-none rounded-md border border-line bg-canvas p-2.5 text-sm outline-none focus:border-ink/40"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                disabled={!thread.messages?.length}
                onClick={() => onReply(thread, 'reply')}
                className="px-2.5 py-1 text-xs text-muted hover:text-ink"
              >
                Full editor
              </button>
              <button
                disabled={!quickReply.trim() || sending || !thread.messages?.length}
                onClick={handleQuickSend}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
