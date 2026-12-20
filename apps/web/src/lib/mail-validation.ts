import { z } from 'zod';

const cleanHeader = (v: string) => !/[\u0000-\u001f\u007f]/.test(v);
const address = z.string().email().max(254);
const recipients = z.string().max(2000).refine(v => cleanHeader(v) && v.split(',').length <= 20 &&
  v.split(',').every(s => address.safeParse(s.trim()).success), 'Use comma-separated email addresses.');
export const SendSchema = z.object({
  accountId: z.string().uuid(),
  to: recipients,
  cc: recipients.optional(),
  subject: z.string().trim().min(1).max(240).refine(cleanHeader),
  body: z.string().min(1).max(100000).refine(v => !!v.trim()),
  threadId: z.string().regex(/^[a-z0-9_-]{1,128}$/i).optional(),
});

export function replyHeaders(headers: {name: string; value: string}[] = []) {
  const value = (name: string) => headers.find(h => h.name.toLowerCase() === name)?.value || '';
  const messageId = value('message-id').trim();
  if (!/^<[^<>\s\u0000-\u001f\u007f]+>$/.test(messageId)) return null;
  // Accept only syntactically bounded message IDs, never raw provider header text.
  const prior = (value('references').match(/<[^<>\s\u0000-\u001f\u007f]+>/g) || []).slice(-20);
  return { inReplyTo: messageId, references: [...new Set([...prior, messageId])].join(' '), subject: value('subject') };
}
export const normalizedReplySubject = (value: string) => value.replace(/^(?:\s*re:\s*)+/i, '').trim().toLowerCase();
