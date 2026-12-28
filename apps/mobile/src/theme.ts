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
  canvas: '#f5f5f5',
  panel: '#ffffff',
  elevated: '#eeeeee',
  line: '#d6d6d6',
  ink: '#181818',
  muted: '#555555',
  accent: '#222222',
  accentText: '#ffffff',
  control: '#767676',
  accentSoft: '#e8e8e8',
  danger: '#181818',
  success: '#333333',
  overlay: 'rgba(0, 0, 0, 0.35)',
};

export const darkColors: ThemeColors = {
  canvas: '#101010',
  panel: '#1b1b1b',
  elevated: '#292929',
  line: '#424242',
  ink: '#f5f5f5',
  muted: '#bdbdbd',
  accent: '#f5f5f5',
  accentText: '#161616',
  control: '#929292',
  accentSoft: '#363636',
  danger: '#ffffff',
  success: '#eeeeee',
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
