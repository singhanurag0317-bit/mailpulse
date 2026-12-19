import { EmailCategory, PriorityTier } from '@mailpulse/shared';

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
