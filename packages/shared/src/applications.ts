import { hiringHint } from './hiring';

export const APPLICATION_STATUSES = [
  'Applied', 'Application received', 'Shortlisted', 'Assessment', 'Interview',
  'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Delivery failed', 'Follow-up needed',
] as const;
export type ApplicationStatus = typeof APPLICATION_STATUSES[number];

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  sourceThreadId: string | null;
  evidence: string | null;
  notes: string;
  history: { status: ApplicationStatus; at: string }[];
  updatedAt: string;
}

export interface ApplicationCandidate {
  sourceId: string;
  subject: string;
  suggestedStatus: ApplicationStatus | null;
  evidence: string;
  action: string;
}

export function applicationCandidate(id: string, subject: string, snippet: string): ApplicationCandidate | null {
  const hint = hiringHint(subject, snippet);
  if (!hint) return null;
  const suggestedStatus = hint.stage === 'Rejection' ? 'Rejected' :
    hint.stage === 'Review needed' ? null : hint.stage;
  return { sourceId: id, subject, suggestedStatus, evidence: hint.evidence, action: hint.action };
}

export function sameApplication(a: Pick<ApplicationRecord, 'company' | 'role'>, b: Pick<ApplicationRecord, 'company' | 'role'>) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return normalize(a.company) === normalize(b.company) && normalize(a.role) === normalize(b.role);
}

export function applicationCsv(records: ApplicationRecord[]): string {
  const cell = (v: string) => {
    // Prevent spreadsheet formulas, including those preceded by whitespace or control chars.
    const safe = /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(v) ? "'" + v : v;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return ['Company,Role,Status,Source thread,Evidence,Notes,Updated at',
    ...records.map(r => [r.company, r.role, r.status, r.sourceThreadId || '', r.evidence || '', r.notes, r.updatedAt].map(cell).join(','))].join('\r\n');
}
