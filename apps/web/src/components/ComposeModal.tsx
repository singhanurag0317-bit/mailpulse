'use client';

import { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-xl rounded-xl border border-line bg-panel shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold">
            {initial?.threadId ? 'Reply' : 'New Message'}
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 text-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 p-4">
          <div className="grid grid-cols-[56px_1fr] items-center gap-2 text-xs">
            <label className="text-muted">From</label>
            <select
              disabled={sending || !!initial?.threadId}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.label} ({acc.email})
                </option>
              ))}
            </select>

            <label className="text-muted">To</label>
            <input
              required
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="name@example.com"
              className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            />

            <label className="text-muted">Cc</label>
            <input
              type="text"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="Optional"
              className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            />

            <label className="text-muted">Subject</label>
            <input
              required
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            />
          </div>

          <textarea
            required
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your email…"
            className="w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-ink/40"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:bg-elevated hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || accounts.length === 0}
              className="btn-primary inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
