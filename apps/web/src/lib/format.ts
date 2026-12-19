import { EmailCategory, PriorityTier } from '@mailpulse/shared';

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isSameDay) return timeStr;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday, ${timeStr}`;

  const datePart = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
  return `${datePart}, ${timeStr}`;
}

export function formatFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function priorityBadgeClass(tier: PriorityTier): string {
  switch (tier) {
    case 'P1':
      return 'border-ink/25 bg-ink text-panel';
    case 'P2':
      return 'border-line bg-elevated text-ink';
    default:
      return 'border-line bg-transparent text-muted';
  }
}

export function categoryMeta(category: EmailCategory): { label: string; className: string } {
  switch (category) {
    case 'INTERVIEW':
      return { label: 'Interview', className: 'border-line bg-elevated text-ink' };
    case 'JOB':
      return { label: 'Job', className: 'border-line bg-elevated text-ink' };
    case 'WORK':
      return { label: 'Work', className: 'border-line bg-elevated text-ink' };
    case 'CLIENT':
      return { label: 'Client', className: 'border-line bg-elevated text-ink' };
    case 'SECURITY':
      return { label: 'Security', className: 'border-line bg-elevated text-muted' };
    case 'FINANCE':
      return { label: 'Billing', className: 'border-line bg-elevated text-muted' };
    default:
      return { label: 'Mail', className: 'border-line bg-transparent text-muted' };
  }
}
