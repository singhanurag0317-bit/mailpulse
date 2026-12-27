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
  canvas: '#f5f6fc',
  panel: '#ffffff',
  elevated: '#eef0fa',
  line: '#dfe2ef',
  ink: '#191b35',
  muted: '#565d78',
  accent: '#5141cd',
  accentText: '#ffffff',
  control: '#8489a6',
  accentSoft: '#ece9ff',
  danger: '#b91c1c',
  success: '#166534',
  overlay: 'rgba(0, 0, 0, 0.35)',
};

export const darkColors: ThemeColors = {
  canvas: '#101124',
  panel: '#191c33',
  elevated: '#242744',
  line: '#363954',
  ink: '#f4f4ff',
  muted: '#b5bad5',
  accent: '#bdb5ff',
  accentText: '#201953',
  control: '#8489a6',
  accentSoft: '#312b61',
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
