import { EmailCategory, PriorityBreakdown, PriorityRule, PriorityTier } from './types';

export interface ScorableEmail {
  fromEmail: string;
  fromName?: string;
  subject: string;
  snippet: string;
  bodyText?: string;
  isStarred?: boolean;
  isGmailImportant?: boolean;
  labels?: string[];
  hasAttachments?: boolean;
}

/**
 * Generic built-in keyword rules (no hardcoded people, emails, or companies).
 * Users can edit these or add their own VIP senders/domains in Rules.
 */
export const DEFAULT_PRIORITY_RULES: PriorityRule[] = [
  {
    id: 'rule-interview',
    type: 'keyword',
    pattern: 'interview|shortlist|technical round|coding round|offer letter|final round|hiring manager',
    label: 'Interview / Offer',
    category: 'INTERVIEW',
    weight: 42,
    enabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rule-job-app',
    type: 'keyword',
    pattern: 'application|assessment|hackerrank|codility|take-home|recruiter|talent acquisition|job opportunity',
    label: 'Job Application',
    category: 'JOB',
    weight: 28,
    enabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rule-work-urgent',
    type: 'keyword',
    pattern: 'urgent|asap|action required|deadline|due today|by eod|blocker|production|incident|approval needed',
    label: 'Urgent Work',
    category: 'WORK',
    weight: 30,
    enabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rule-client',
    type: 'keyword',
    pattern: 'client|proposal|contract|statement of work|deliverable|sign-off|milestone|feedback on',
    label: 'Client / Manager',
    category: 'CLIENT',
    weight: 24,
    enabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'rule-meeting',
    type: 'keyword',
    pattern: 'meet.google.com|zoom.us|teams.microsoft.com|calendar invite|reschedule|confirmed for',
    label: 'Meeting Link',
    category: 'WORK',
    weight: 20,
    enabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const BULK_NOISE_PATTERNS = [
  /\bunsubscribe\b/i,
  /\bmanage preferences\b/i,
  /\bview in browser\b/i,
  /\bpromo code\b/i,
  /\b% off\b/i,
  /\bweekly digest\b/i,
  /\bdaily digest\b/i,
  /\blimited time offer\b/i,
];

const SECURITY_PATTERNS = /\b(otp|verification code|one-time password|security alert|new sign-in|password reset)\b/i;
const FINANCE_PATTERNS = /\b(invoice|receipt|payment due|statement|salary|payroll|payout|bank alert)\b/i;
const MEETING_URL_REGEX = /(meet\.google\.com|zoom\.us|teams\.microsoft\.com)/i;

function safeDomain(email: string): string {
  const parts = email.toLowerCase().trim().split('@');
  return parts.length === 2 ? parts[1] : '';
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeywordPattern(pattern: string, haystack: string): string | null {
  const terms = pattern
    .split(/[|,]/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const term of terms) {
    const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:$|[^a-z0-9])`, 'i');
    if (regex.test(haystack)) {
      return term;
    }
  }
  return null;
}

export function scoreEmail(
  email: ScorableEmail,
  rules: PriorityRule[] = DEFAULT_PRIORITY_RULES
): PriorityBreakdown {
  let score = 0;
  const reasons: string[] = [];
  const categoryScores: Record<EmailCategory, number> = {
    INTERVIEW: 0,
    JOB: 0,
    WORK: 0,
    CLIENT: 0,
    FINANCE: 0,
    SECURITY: 0,
    GENERAL: 0,
  };

  const fromEmail = email.fromEmail.toLowerCase().trim();
  const fromDomain = safeDomain(fromEmail);
  const subject = email.subject || '';
  const body = `${email.snippet || ''} ${email.bodyText || ''}`.trim();
  const haystack = `${subject} ${body}`.toLowerCase();
  const labels = new Set((email.labels || []).map((l) => l.toUpperCase()));

  if (email.isStarred || labels.has('STARRED')) {
    score += 35;
    reasons.push('Starred');
  }
  if (email.isGmailImportant || labels.has('IMPORTANT')) {
    score += 18;
    reasons.push('Gmail Important');
  }

  for (const rule of rules) {
    if (!rule.enabled || !rule.pattern.trim()) continue;

    if (rule.type === 'vip_sender') {
      if (fromEmail === rule.pattern.toLowerCase().trim()) {
        score += rule.weight;
        categoryScores[rule.category] += rule.weight + 10;
        reasons.push(`VIP: ${rule.label}`);
      }
    } else if (rule.type === 'vip_domain') {
      const targetDomain = rule.pattern.toLowerCase().trim().replace(/^@/, '');
      if (fromDomain === targetDomain || fromDomain.endsWith(`.${targetDomain}`)) {
        score += rule.weight;
        categoryScores[rule.category] += rule.weight + 5;
        reasons.push(`VIP domain: ${targetDomain}`);
      }
    } else if (rule.type === 'keyword') {
      const matched = matchesKeywordPattern(rule.pattern, haystack);
      if (matched) {
        const subjectBoost = matchesKeywordPattern(rule.pattern, subject.toLowerCase()) ? 8 : 0;
        const delta = rule.weight + subjectBoost;
        score += delta;
        categoryScores[rule.category] += delta;
        reasons.push(rule.label);
      }
    }
  }

  if (SECURITY_PATTERNS.test(haystack)) {
    categoryScores.SECURITY += 15;
    score += 10;
    reasons.push('Security / OTP');
  }
  if (FINANCE_PATTERNS.test(haystack)) {
    categoryScores.FINANCE += 16;
    score += 8;
    reasons.push('Billing / Finance');
  }
  if (
    email.hasAttachments &&
    categoryScores.INTERVIEW + categoryScores.JOB + categoryScores.CLIENT + categoryScores.WORK > 0
  ) {
    score += 8;
    reasons.push('Has attachment');
  }
  if (MEETING_URL_REGEX.test(haystack) && !reasons.includes('Meeting Link')) {
    score += 15;
    categoryScores.WORK += 12;
    reasons.push('Meeting link');
  }

  const isPromo = labels.has('CATEGORY_PROMOTIONS') || labels.has('CATEGORY_SOCIAL');
  if (isPromo) {
    score -= 28;
  } else if (
    categoryScores.INTERVIEW === 0 &&
    !email.isStarred &&
    BULK_NOISE_PATTERNS.some((re) => re.test(haystack))
  ) {
    score -= 22;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));

  let tier: PriorityTier = 'NORMAL';
  if (clamped >= 60) {
    tier = 'P1';
  } else if (clamped >= 30) {
    tier = 'P2';
  }

  let bestCategory: EmailCategory = 'GENERAL';
  let bestCatScore = 0;
  for (const [cat, val] of Object.entries(categoryScores) as [EmailCategory, number][]) {
    if (val > bestCatScore) {
      bestCatScore = val;
      bestCategory = cat;
    }
  }

  return {
    score: clamped,
    tier,
    category: bestCategory,
    reasons: reasons.length > 0 ? Array.from(new Set(reasons)) : ['Regular mail'],
  };
}
