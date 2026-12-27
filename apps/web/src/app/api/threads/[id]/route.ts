import { previewText, readerDocument } from '@/lib/mail-reader';
import { z } from 'zod';
import { applicationCandidate } from '@mailpulse/shared';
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
    const messages = (rawThread.messages || []).map(raw => {
      const { bodyHtml, ...message } = parseGmailMessage(raw);
      return { ...message, readerHtml: readerDocument(bodyHtml, message.bodyText) };
    });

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
        applicationCandidate: applicationCandidate(String(row.id), String(row.subject || ''), String(row.snippet || '')),
        snippet: previewText(String(row.snippet || '')),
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
        snoozedUntil: row.snoozed_until && (row.is_archived || Date.parse(row.snoozed_until) > Date.now()) ? row.snoozed_until : null,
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
      { error: 'Could not fetch full thread from Gmail.' },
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
  const parsed = z.object({ action: z.enum(['archive','unarchive','trash','star','unstar','read','unread','snooze','unsnooze']),
    snoozedUntil: z.string().datetime({ offset: true }).nullable().optional() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid thread action' }, { status: 400 });
  const body = parsed.data;
  if (body.action === 'snooze' && body.snoozedUntil && Date.parse(body.snoozedUntil) <= Date.now()) {
    return NextResponse.json({ error: 'Snooze must end in the future' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from('email_threads')
    .select('id, gmail_thread_id, is_archived, snoozed_until, email_accounts!inner(encrypted_refresh_token)')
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
    const localOnly = body.action === 'snooze' || (body.action === 'unsnooze' && !row.is_archived);
    const accessToken = localOnly ? '' : await refreshAccessToken(decryptSecret(account.encrypted_refresh_token));
    const updates: Record<string, unknown> = {};

    switch (body.action) {
      case 'archive':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, [], ['INBOX']);
        updates.is_archived = true; updates.snoozed_until = null;
        break;
      case 'unarchive':
        await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['INBOX'], []);
        updates.is_archived = false; updates.snoozed_until = null;
        break;
      case 'trash':
        await gmailTrashThread(accessToken, row.gmail_thread_id);
        updates.is_trashed = true; updates.snoozed_until = null;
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
        if (row.is_archived) return NextResponse.json({ error: 'Restore this archived thread to the inbox before snoozing.' }, { status: 409 });
        // New snoozes hide cached inbox rows until the timestamp; Gmail labels stay intact.
        updates.snoozed_until = body.snoozedUntil || new Date(Date.now() + 24 * 3600_000).toISOString();
        break;
      case 'unsnooze':
        // Older app versions archived snoozed mail in Gmail. Only an explicit restore
        // may change its Gmail labels; new snoozes never do.
        if (row.is_archived && row.snoozed_until) {
          await gmailModifyThreadLabels(accessToken, row.gmail_thread_id, ['INBOX'], []);
          updates.is_archived = false;
        }
        updates.snoozed_until = null;
        break;
      default:
        return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    const { error: writeError } = await supabase.from('email_threads').update(updates).eq('id', id).select('id').single();
    if (writeError) return NextResponse.json({ error: 'Gmail action may have completed, but cache update failed. Refresh before retrying.' }, { status: 502 });
    return NextResponse.json({ ok: true, id, action: body.action, updates });
  } catch (err) {
    return NextResponse.json(
      { error: 'Action could not be confirmed. Refresh before retrying.' },
      { status: 500 }
    );
  }
}
