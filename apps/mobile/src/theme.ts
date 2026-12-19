export interface ThemeColors {
  canvas: string;
  panel: string;
  elevated: string;
  line: string;
  ink: string;
  muted: string;
  accent: string;
  accentText: string;
  overlay: string;
}

export const lightColors: ThemeColors = {
  canvas: '#fafafa',
  panel: '#ffffff',
  elevated: '#f4f4f5',
  line: '#e4e4e7',
  ink: '#18181b',
  muted: '#71717a',
  accent: '#18181b',
  accentText: '#ffffff',
  overlay: 'rgba(0, 0, 0, 0.35)',
};

export const darkColors: ThemeColors = {
  canvas: '#111113',
  panel: '#18181b',
  elevated: '#222226',
  line: '#2e2e33',
  ink: '#f4f4f5',
  muted: '#a1a1aa',
  accent: '#f4f4f5',
  accentText: '#18181b',
  overlay: 'rgba(0, 0, 0, 0.6)',
};

// Backwards-compatible default
export const colors = lightColors;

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

export function categoryLabel(category: string): string {
  switch (category) {
    case 'INTERVIEW':
      return 'Interview';
    case 'JOB':
      return 'Job';
    case 'WORK':
      return 'Work';
    case 'CLIENT':
      return 'Client';
    case 'SECURITY':
      return 'Security';
    case 'FINANCE':
      return 'Billing';
    default:
      return 'Mail';
  }
}
