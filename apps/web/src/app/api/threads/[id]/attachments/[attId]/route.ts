import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { isLiveMode } from '@/lib/env';
import { gmailDownloadAttachment, gmailGetThread, parseGmailMessage, refreshAccessToken } from '@/lib/gmail';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; attId: string }> }
) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json({ error: 'Gmail is not connected yet.' }, { status: 400 });
  }

  const { id, attId } = await context.params;
  const messageId = req.nextUrl.searchParams.get('messageId') || '';
  if (!messageId) {
    return NextResponse.json({ error: 'Missing messageId query param' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: row, error } = await supabase
      .from('email_threads')
      .select('id, gmail_thread_id, email_accounts!inner(encrypted_refresh_token)')
      .eq('id', id)
      .single();
    if (error || !row) {
      return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
    }

    const rawAcc = row.email_accounts as
      | { encrypted_refresh_token: string }
      | { encrypted_refresh_token: string }[];
    const account = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
    const accessToken = await refreshAccessToken(decryptSecret(account.encrypted_refresh_token));

    // Authorize the attachment using Gmail's actual thread and message metadata,
    // not client-supplied file names, MIME types, or unrelated message IDs.
    const thread = await gmailGetThread(accessToken, row.gmail_thread_id, 'full');
    const message = thread.messages?.find((item) => item.id === messageId);
    const attachment = message && parseGmailMessage(message).attachments.find((item) => item.id === attId);
    if (!attachment) {
      return NextResponse.json({ error: 'Attachment not found in this thread' }, { status: 404 });
    }
    const buffer = await gmailDownloadAttachment(accessToken, messageId, attachment.id);
    const filename = encodeURIComponent(attachment.filename || 'attachment').replace(/['()*]/g, (char) => '%' + char.charCodeAt(0).toString(16));
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="attachment"; filename*=UTF-8''${filename}`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to download attachment' }, { status: 502 });
  }
}
