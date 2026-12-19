import { ThreadActionPayload } from '@mailpulse/shared';
import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { isLiveMode } from '@/lib/env';
import {
  gmailGetThread,
  gmailModifyThreadLabels,
  gmailTrashThread,
  parseGmailMessage,
  refreshAccessToken,
} from '@/lib/gmail';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json({ error: 'Gmail is not connected yet.' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from('email_threads')
    .select('*, email_accounts!inner(id, email, label, color, encrypted_refresh_token)')
    .eq('id', id)
    .single();

  if (error || !row) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }

  try {
    const rawAcc = row.email_accounts as
      | { email: string; label: string; color: string; encrypted_refresh_token: string }
      | { email: string; label: string; color: string; encrypted_refresh_token: string }[];
    const account = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
    const refreshToken = decryptSecret(account.encrypted_refresh_token);
    const accessToken = await refreshAccessToken(refreshToken);
    const rawThread = await gmailGetThread(accessToken, row.gmail_thread_id, 'full');
    const messages = (rawThread.messages || []).map(parseGmailMessage);

    return NextResponse.json({
      mode: 'live',
      thread: {
        id: row.id,
        accountId: row.account_id,
        accountEmail: account.email,
        accountLabel: account.label,
        accountColor: account.color,
        gmailThreadId: row.gmail_thread_id,
        subject: row.subject,
        snippet: row.snippet,
        fromName: row.from_name,
        fromEmail: row.from_email,
        to: row.to_addresses || [],
        lastMessageAt: row.last_message_at,
        messageCount: messages.length,
        isUnread: row.is_unread,
        isStarred: row.is_starred,
        isGmailImportant: row.is_gmail_important,
        isArchived: row.is_archived,
        isTrashed: row.is_trashed,
        snoozedUntil: row.snoozed_until,
        labels: row.labels || [],
        priorityScore: row.priority_score,
        priorityTier: row.priority_tier,
        category: row.category,
        priorityReasons: row.priority_reasons || [],
        hasAttachments: row.has_attachments,
        attachments: messages.flatMap((m) => m.attachments),
        extractedEvents: row.extracted_events || [],
        messages,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch thread from Gmail' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json({ error: 'Gmail is not connected yet.' }, { status: 400 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as ThreadActionPayload;

  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from('email_threads')
    .select('id, gmail_thread_id, email_accounts!inner(encrypted_refresh_token)')
    .eq('id', id)
    .single();

  if (error || !row) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }

  try {
    const rawAcc = row.email_accounts as
      | { encrypted_refresh_token: string }
      | { encrypted_refresh_token: string }[];
    const account = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
    const accessToken = await refreshAccessToken(decryptSecret(account.encrypted_refresh_token));
    const updates: Record<string, unknown> = {};

    switch (body.action) {
      case 'archive':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, [], ['INBOX']);
        updates.is_archived = true;
        break;
      case 'unarchive':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['INBOX'], []);
        updates.is_archived = false;
        break;
      case 'trash':
        await gmailTrashThread(accessToken, row.gmail_thread_id);
        updates.is_trashed = true;
        break;
      case 'star':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['STARRED'], []);
        updates.is_starred = true;
        break;
      case 'unstar':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, [], ['STARRED']);
        updates.is_starred = false;
        break;
      case 'read':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, [], ['UNREAD']);
        updates.is_unread = false;
        break;
      case 'unread':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['UNREAD'], []);
        updates.is_unread = true;
        break;
      case 'snooze':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, [], ['INBOX']);
        updates.is_archived = true;
        updates.snoozed_until = body.snoozedUntil || new Date(Date.now() + 24 * 3600_000).toISOString();
        break;
      case 'unsnooze':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['INBOX'], []);
        updates.is_archived = false;
        updates.snoozed_until = null;
        break;
      default:
        return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    await supabase.from('email_threads').update(updates).eq('id', id);
    return NextResponse.json({ ok: true, id, action: body.action });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Action failed' },
      { status: 500 }
    );
  }
}
