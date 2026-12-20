import type { MobileThread } from './api';

/** Never choose the owner's address as a reply target. A missing recipient requires explicit input. */
export function replyAddress(thread: MobileThread): string {
  const owner = thread.accountEmail.trim().toLowerCase();
  const valid = (raw: string) => {
    const value = (raw.match(/<([^<>]+)>/)?.[1] || raw).trim();
    return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value) && value.toLowerCase() !== owner ? value : '';
  };
  for (const msg of [...(thread.messages || [])].reverse()) {
    const address = valid(msg.fromEmail);
    if (address) return address;
  }
  if (thread.messages?.length) {
    for (const to of thread.messages[thread.messages.length - 1].to) {
      const address = valid(to);
      if (address) return address;
    }
    return '';
  }
  return valid(thread.fromEmail);
}

export const accountColors = ['#2563eb', '#0e7490', '#7c3aed', '#047857', '#b45309', '#be185d'];
export function accountColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return accountColors[(hash >>> 0) % accountColors.length];
}

export function distinctThreads<T extends { id: string }>(existing: T[], next: T[]): T[] {
  const merged = new Map(existing.map(item => [item.id, item]));
  for (const item of next) merged.set(item.id, item);
  return Array.from(merged.values());
}

export function reminderGroup(dueAt: string, completed: boolean, now = Date.now()): 'Due' | 'Next 24 hours' | 'Later' | 'Completed' {
  if (completed) return 'Completed';
  const due = Date.parse(dueAt);
  return due <= now ? 'Due' : due <= now + 86400000 ? 'Next 24 hours' : 'Later';
}
