'use client';

import { useEffect, useState } from 'react';
import { ComposePayload, EmailAccount } from '@mailpulse/shared';

interface ComposeModalProps {
  open: boolean;
  accounts: EmailAccount[];
  initial?: Partial<ComposePayload>;
  onClose: () => void;
  onSend: (payload: ComposePayload) => Promise<boolean>;
}

export function ComposeModal({
  open,
  accounts,
  initial,
  onClose,
  onSend,
}: ComposeModalProps) {
  const [accountId, setAccountId] = useState(initial?.accountId || accounts[0]?.id || '');
  const [to, setTo] = useState(initial?.to || '');
  const [cc, setCc] = useState(initial?.cc || '');
  const [subject, setSubject] = useState(initial?.subject || '');
  const [body, setBody] = useState(initial?.body || '');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setAccountId(initial?.accountId || accounts[0]?.id || '');
      setTo(initial?.to || '');
      setCc(initial?.cc || '');
      setSubject(initial?.subject || '');
      setBody(initial?.body || '');
    }
  }, [open, initial]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountId || !to.trim() || !subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      const sent = await onSend({
        accountId,
        to: to.trim(),
        cc: cc.trim() || undefined,
        subject: subject.trim(),
        body,
        threadId: initial?.threadId,
      });
      if (sent) onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="workspace-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={handleSubmit} aria-label="Compose email" className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-canvas shadow-xl">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-panel px-2.5 py-[7px]">
          <button type="button" className="min-h-11 text-[13px] text-muted" onClick={onClose}>Cancel</button>
          <h3>{initial?.threadId ? 'Reply' : 'New Message'}</h3>
          <button type="submit" disabled={sending || !accounts.length} className="btn-primary px-3 disabled:opacity-40">{sending ? 'Sending…' : 'Send'}</button>
        </header>
        <div className="flex flex-col gap-3 overflow-y-auto p-3.5 pb-8">
          <div className="text-[15px] font-semibold text-muted">From</div>
          <div className="break-all text-[15px] font-bold">{accounts.find(a => a.id === accountId)?.email}</div>
          <div role="group" aria-label="From" className="flex flex-wrap gap-1.5">
            {accounts.map(a => <button type="button" key={a.id} aria-pressed={accountId === a.id}
              disabled={sending || !!initial?.threadId} onClick={() => setAccountId(a.id)}
              className="min-h-11 max-w-full break-all rounded-full border border-[var(--control)] px-2.5 py-1 text-sm font-medium text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-[var(--accent-fg)]">{a.email}</button>)}
          </div>
          <input aria-label="To" required value={to} onChange={e => setTo(e.target.value)} placeholder="To" />
          <input aria-label="Cc" value={cc} onChange={e => setCc(e.target.value)} placeholder="Cc (optional)" />
          <input aria-label="Subject" required value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" />
          <textarea aria-label="Message" required rows={8} value={body} onChange={e => setBody(e.target.value)} placeholder="Write your email…" className="shrink-0" />
        </div>
      </form>
    </div>
  );
}
