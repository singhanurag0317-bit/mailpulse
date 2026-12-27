import { previewText } from '@/lib/mail-reader';
import { applicationCandidate, EmailThread, MailboxView } from '@mailpulse/shared';
import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

function mapRowToThread(row: Record<string, unknown>): EmailThread & { applicationCandidate: ReturnType<typeof applicationCandidate> } {
  const rawAcc = row.email_accounts as
    | { email: string; label: string; color: string }
    | { email: string; label: string; color: string }[];
  const account = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;

  return {
    id: String(row.id),
    accountId: String(row.account_id),
    accountEmail: account?.email || '',
    accountLabel: account?.label || '',
    accountColor: account?.color || '#52525b',
    gmailThreadId: String(row.gmail_thread_id),
    subject: String(row.subject || '(No subject)'),
    applicationCandidate: applicationCandidate(String(row.id), String(row.subject || ''), String(row.snippet || '')),
    snippet: previewText(String(row.snippet || '')),
    fromName: String(row.from_name || ''),
    fromEmail: String(row.from_email || ''),
    to: (row.to_addresses as string[]) || [],
    lastMessageAt: String(row.last_message_at),
    messageCount: Number(row.message_count || 1),
    isUnread: Boolean(row.is_unread),
    isStarred: Boolean(row.is_starred),
    isGmailImportant: Boolean(row.is_gmail_important),
    isArchived: Boolean(row.is_archived),
    isTrashed: Boolean(row.is_trashed),
    snoozedUntil: row.snoozed_until && (row.is_archived || Date.parse(String(row.snoozed_until)) > Date.now()) ? String(row.snoozed_until) : null,
    labels: (row.labels as string[]) || [],
    priorityScore: Number(row.priority_score || 0),
    priorityTier: (row.priority_tier as EmailThread['priorityTier']) || 'NORMAL',
    category: (row.category as EmailThread['category']) || 'GENERAL',
    priorityReasons: (row.priority_reasons as string[]) || [],
    hasAttachments: Boolean(row.has_attachments),
    attachments: (row.attachments as EmailThread['attachments']) || [],
    extractedEvents: (row.extracted_events as EmailThread['extractedEvents']) || [],
  };
}

export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();

  if (!isLiveMode()) {
    return NextResponse.json({ mode: 'setup', threads: [] });
  }

  const view = (req.nextUrl.searchParams.get('view') || 'unified') as MailboxView | 'all';
  const accountId = req.nextUrl.searchParams.get('accountId') || '';
  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  const now = new Date().toISOString();
  const rawLimit = Number(req.nextUrl.searchParams.get('limit') || '500');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.floor(rawLimit)), 1000) : 500;

  const pageRaw = Number(req.nextUrl.searchParams.get('page') || '0');
  const page = Number.isInteger(pageRaw) && pageRaw >= 0 && pageRaw <= 9999 ? pageRaw : 0;
  const first = page * limit;
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('email_threads')
    .select('*, email_accounts!inner(email, label, color)')
    .eq('is_trashed', false);

  if (accountId) query = query.eq('account_id', accountId);
  const filter = req.nextUrl.searchParams.get('filter');
  if (filter === 'Unread') query = query.eq('is_unread', true);
  if (filter === 'Files') query = query.eq('has_attachments', true);
  if (['unified', 'priority', 'jobs', 'work'].includes(view)) {
    query = query.or(`snoozed_until.is.null,snoozed_until.lte.${now}`);
  }
  if (q) {
    // PostgREST quoted literal protects filter delimiters. Escape LIKE wildcard characters.
    const pattern = '%' + q.slice(0, 160).replace(/[\\%_*]/g, c => '\\' + c) + '%';
    const literal = '"' + pattern.replace(/[\\"]/g, c => '\\' + c) + '"';
    query = query.or(['subject','from_name','from_email','snippet','category'].map(column => `${column}.ilike.${literal}`).join(','));
  }

  if (view === 'all') {
    query = query.order('last_message_at', { ascending: false });
  } else if (view === 'priority') {
    query = query
      .eq('is_archived', false)
      .in('priority_tier', ['P1', 'P2'])
      .order('priority_score', { ascending: false })
      .order('last_message_at', { ascending: false });
  } else if (view === 'jobs') {
    query = query
      .eq('is_archived', false)
      .in('category', ['INTERVIEW', 'JOB'])
      .order('last_message_at', { ascending: false });
  } else if (view === 'work') {
    query = query
      .eq('is_archived', false)
      .in('category', ['WORK', 'CLIENT'])
      .order('last_message_at', { ascending: false });
  } else if (view === 'starred') {
    query = query.eq('is_starred', true).order('last_message_at', { ascending: false });
  } else if (view === 'snoozed') {
    query = query
      .not('snoozed_until', 'is', null)
      .or(`snoozed_until.gt.${now},is_archived.eq.true`)
      .order('snoozed_until', { ascending: true });
  } else if (view === 'archived') {
    query = query.eq('is_archived', true).order('last_message_at', { ascending: false });
  } else {
    query = query.eq('is_archived', false).order('last_message_at', { ascending: false });
  }

  const { data, error } = await query.order('id', { ascending: true }).range(first, first + limit);
  if (error) {
    return NextResponse.json({ error: 'Could not load cached threads.' }, { status: 500 });
  }

  const threads = (data || []).slice(0, limit).map((row) => mapRowToThread(row as Record<string, unknown>));
  return NextResponse.json({ mode: 'live', threads, hasMore: (data || []).length > limit }, { headers: { 'Cache-Control': 'private, no-store' } });
}
