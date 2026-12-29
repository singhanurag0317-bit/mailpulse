'use client';

import { MessageBody } from './MessageBody';
import { HiringHint } from './HiringHint';
import { useState, useRef } from 'react';
import {
  Archive, ChevronDown, MoreHorizontal,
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
  formatFullTimestamp, formatRelativeTime,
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
  const menu = useRef<HTMLDetailsElement>(null);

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
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-panel px-2.5 py-[7px]">
        {onBackMobile && <button onClick={onBackMobile} className="btn-secondary flex min-h-11 items-center gap-1 px-2.5 lg:hidden" aria-label="Back">
          <ArrowLeft size={16}/>Back
        </button>}
        <div className="min-w-0"><div className="text-[13px] text-muted">Mailbox</div>
          <div className="break-all text-[15px] font-bold">{thread.accountEmail}</div>
        </div>
      </div>
      {/* Toolbar */}
      <div className="reader-tools flex shrink-0 flex-wrap items-center gap-[7px] bg-panel px-3 py-2">
        <button disabled={!thread.messages?.length} onClick={()=>onReply(thread,'reply')}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-50">
          <Reply size={16}/> Reply
        </button>
        <button disabled={!thread.messages?.length} onClick={()=>onReply(thread,'forward')}
          className="inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-medium hover:bg-elevated">
          <Forward size={16}/> Forward
        </button>
        <button onClick={()=>onAction(thread.id,{action:thread.isStarred?'unstar':'star'})}
          title={thread.isStarred?'Unstar':'Star'} aria-pressed={thread.isStarred}
          className="ml-auto hidden rounded-lg p-2 text-accent hover:bg-elevated sm:block">
          <Star size={18} fill={thread.isStarred?'currentColor':'none'}/>
        </button>
        <details ref={menu} className="ml-auto" onBlur={e=>{
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;
        }} onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false; e.currentTarget.querySelector('summary')?.focus();}}}>
          <summary aria-label="More actions" className="flex cursor-pointer list-none items-center gap-1 rounded-lg p-2 text-sm font-medium text-muted hover:bg-elevated">
            <MoreHorizontal size={18}/> <span className="more-label">More</span><span className="close-label">Close</span>
          </summary>
          <div className="reader-actions mt-2 w-full rounded-xl border border-line bg-panel p-1.5 text-sm shadow-lg [&_button]:flex [&_button]:items-center [&_button]:gap-3 [&_button]:rounded-lg [&_button]:px-3 [&_button]:py-2.5 [&_button:hover]:bg-elevated"
            onClick={e=>{if((e.target as HTMLElement).closest('button') && menu.current) menu.current.open=false;}}>
            <button onClick={()=>onAction(thread.id,{action:thread.isArchived?'unarchive':'archive'})}>
              <Archive size={16}/>{thread.isArchived?'Restore':'Archive'}
            </button>
            <div className="sm:hidden"><button onClick={()=>onAction(thread.id,{action:thread.isStarred?'unstar':'star'})}>
              <Star size={16}/>{thread.isStarred?'Unstar':'Star'}
            </button></div>
            <button onClick={()=>onAction(thread.id,{action:thread.isUnread?'read':'unread'})}>
              {thread.isUnread?<MailOpen size={16}/>:<Mail size={16}/>}{thread.isUnread?'Mark read':'Mark unread'}
            </button>
            <details>
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-elevated"><Clock size={16}/> Snooze <ChevronDown className="ml-auto" size={14}/></summary>
              <div className="ml-5 border-l border-line text-xs">
                {([3,24,72,168]).map((h,i)=><button key={h} onClick={()=>handleSnooze(h)}>{['In 3 hours','In 1 day','In 3 days','Next week'][i]}</button>)}
              </div>
            </details>
            <button className="font-medium text-ink" onClick={()=>{if(window.confirm('Move to trash?\n'+thread.subject)) onAction(thread.id,{action:'trash'});}}>
              <Trash2 size={16}/> Trash
            </button>
          </div>
        </details>
      </div>

      {/* Body */}
      <div key={thread.id} className="flex-1 overflow-y-auto p-3.5 pb-8">
        <div className="mx-auto max-w-3xl space-y-3">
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
            <h1 className="mt-2.5 break-words text-2xl font-bold leading-[31px]">
              {thread.subject}
            </h1>
            <HiringHint subject={thread.subject} snippet={thread.snippet} />
          </div>

          {loadingBody ? (
            <div className="rounded-lg border border-line bg-panel p-6 text-center text-xs text-muted">
              Loading full email…
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => (
                <article
                  key={msg.id}
                  className="rounded-xl border border-line bg-panel p-[13px]"
                >
                  <div className="flex items-start gap-2.5 border-b border-line pb-2">
                    <span aria-hidden className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-elevated font-semibold uppercase text-accent">
                      {(msg.fromName || msg.fromEmail || '?').slice(0,1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <strong className="break-all text-[15px] font-semibold">{msg.fromName || msg.fromEmail}</strong>
                        <time suppressHydrationWarning className="text-xs text-muted">{formatRelativeTime(msg.date).split(',')[0]}</time>
                      </div>
                      <details className="mt-1 text-xs text-muted">
                        <summary className="flex w-full min-w-0 cursor-pointer list-none items-center justify-between gap-1 hover:text-accent">
                          <span className="truncate">{msg.fromEmail}</span><span className="text-ink">Details</span>
                          <span className="sr-only">Message details</span>
                        </summary>
                        <div className="mt-2 break-words rounded-lg bg-canvas p-3 leading-5">
                          <p>{formatFullTimestamp(msg.date)}</p>
                          <p>From <b>{msg.fromEmail}</b></p>
                          <p>To <b>{msg.to.join(', ') || thread.accountEmail}</b></p>
                          <p>Mailbox <b>{thread.accountEmail}</b></p>
                        </div>
                      </details>
                    </div>
                  </div>

                  <MessageBody message={msg} />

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

          {thread.extractedEvents.length > 0 && (
            <details className="rounded-xl border border-line bg-panel p-3.5 space-y-2">
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                <Calendar className="h-3.5 w-3.5 text-muted" />
                Dates in this email ({thread.extractedEvents.length}) <ChevronDown size={16} className="ml-auto"/>
              </summary>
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
            </details>
          )}

          <details className="rounded-xl border border-line bg-panel p-3.5">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-accent">
              Quick reply <span className="ml-auto text-[13px] text-muted">Write</span>
            </summary>
            <div className="my-2 text-xs text-muted">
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
          </details>
        </div>
      </div>
    </main>
  );
}
