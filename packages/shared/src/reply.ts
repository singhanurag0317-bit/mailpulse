import type { EmailThread } from './types';

/** Last inbound message is the default reply target, not the owner's latest outgoing reply. */
export function replyRecipient(thread: Pick<EmailThread, 'accountEmail' | 'messages'>): string {
  const owner = thread.accountEmail.toLowerCase();
  const inbound = [...(thread.messages || [])].reverse().find(m => m.fromEmail.toLowerCase() !== owner);
  if (inbound) return inbound.fromEmail;
  // For sent-only conversations use an explicit address from the last message.
  const latest = thread.messages?.at(-1);
  if (!latest) return '';
  return latest.to.map(v => (v.match(/<([^<>]+)>/)?.[1] || v).trim())
    .find(v => v.toLowerCase() !== owner && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v)) || '';
}
