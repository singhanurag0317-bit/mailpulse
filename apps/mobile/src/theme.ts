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
  control: string;
  accentSoft: string;
  danger: string;
  success: string;
}

export const lightColors: ThemeColors = {
  canvas: '#fafafa',
  panel: '#ffffff',
  elevated: '#f4f4f5',
  line: '#e4e4e7',
  ink: '#18181b',
  muted: '#52525b',
  accent: '#1d4ed8',
  accentText: '#ffffff',
  control: '#71717a',
  accentSoft: '#dbeafe',
  danger: '#b91c1c',
  success: '#166534',
  overlay: 'rgba(0, 0, 0, 0.35)',
};

export const darkColors: ThemeColors = {
  canvas: '#111113',
  panel: '#18181b',
  elevated: '#222226',
  line: '#2e2e33',
  ink: '#f4f4f5',
  muted: '#a1a1aa',
  accent: '#93c5fd',
  accentText: '#172554',
  control: '#71717a',
  accentSoft: '#1e3a5f',
  danger: '#fca5a5',
  success: '#86efac',
  overlay: 'rgba(0, 0, 0, 0.6)',
};

// Backwards-compatible default
export const colors = lightColors;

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
