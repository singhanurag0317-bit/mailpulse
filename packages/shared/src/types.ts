export type PriorityTier = 'P1' | 'P2' | 'NORMAL';

export type EmailCategory =
  | 'INTERVIEW'
  | 'JOB'
  | 'WORK'
  | 'CLIENT'
  | 'FINANCE'
  | 'SECURITY'
  | 'GENERAL';

export type MailboxView =
  | 'unified'
  | 'priority'
  | 'jobs'
  | 'work'
  | 'starred'
  | 'snoozed'
  | 'archived';

export interface EmailAccount {
  id: string;
  email: string;
  label: string;
  color: string;
  provider: 'gmail';
  lastSyncedAt: string | null;
  syncStatus: 'ok' | 'syncing' | 'error';
  syncError?: string | null;
  unreadCount?: number;
  isDemo?: boolean;
}

export interface AttachmentMeta {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  messageId?: string;
}

export interface ExtractedEvent {
  title: string;
  dateIso: string; // ISO instant, floating local date-time, or YYYY-MM-DD
  needsTimezoneReview?: boolean;
  hasTime: boolean;
  displayLabel: string;
  sourceText: string;
  meetingUrl?: string;
  calendarUrl: string;
}

export interface PriorityBreakdown {
  score: number; // 0..100
  tier: PriorityTier;
  category: EmailCategory;
  reasons: string[];
}

export interface ThreadMessage {
  id: string;
  gmailMessageId: string;
  fromName: string;
  fromEmail: string;
  to: string[];
  cc?: string[];
  subject: string;
  date: string;
  bodyText: string;
  bodyHtml?: string;
  attachments: AttachmentMeta[];
}

export interface EmailThread {
  id: string;
  accountId: string;
  accountEmail: string;
  accountLabel: string;
  accountColor: string;
  gmailThreadId: string;
  subject: string;
  snippet: string;
  fromName: string;
  fromEmail: string;
  to: string[];
  lastMessageAt: string;
  messageCount: number;
  isUnread: boolean;
  isStarred: boolean;
  isGmailImportant: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  snoozedUntil: string | null;
  labels: string[];
  priorityScore: number;
  priorityTier: PriorityTier;
  category: EmailCategory;
  priorityReasons: string[];
  hasAttachments: boolean;
  attachments: AttachmentMeta[];
  extractedEvents: ExtractedEvent[];
  messages?: ThreadMessage[];
}

export type RuleType = 'vip_sender' | 'vip_domain' | 'keyword';

export interface PriorityRule {
  id: string;
  type: RuleType;
  pattern: string;
  label: string;
  category: EmailCategory;
  weight: number; // e.g. +40 for VIP, +20 for keyword
  enabled: boolean;
  createdAt: string;
}

export interface ReminderItem {
  id: string;
  threadId: string | null;
  accountEmail?: string;
  title: string;
  dueAt: string;
  meetingUrl?: string;
  calendarUrl?: string;
  completed: boolean;
  createdAt: string;
}

export interface ComposePayload {
  accountId: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}

export interface ThreadActionPayload {
  action: 'archive' | 'unarchive' | 'trash' | 'star' | 'unstar' | 'read' | 'unread' | 'snooze' | 'unsnooze';
  snoozedUntil?: string | null;
}

export interface DashboardStats {
  totalUnread: number;
  p1Count: number;
  p2Count: number;
  jobsCount: number;
  workCount: number;
  snoozedCount: number;
  pendingReminders: number;
}
