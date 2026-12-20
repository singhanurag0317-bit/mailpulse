import { NextRequest, NextResponse } from 'next/server';
import { SendSchema, replyHeaders, normalizedReplySubject } from '@/lib/mail-validation';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { isLiveMode } from '@/lib/env';
import { gmailGetThread, gmailSendMessage, refreshAccessToken } from '@/lib/gmail';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json(
      { error: 'Connect a real Gmail account first before sending mail.' },
      { status: 400 }
    );
  }

  const parsed = SendSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid compose payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: account, error } = await supabase
    .from('email_accounts')
    .select('id, email, encrypted_refresh_token')
    .eq('id', parsed.data.accountId)
    .single();

  if (error || !account) {
    return NextResponse.json({ error: 'Sending account not found' }, { status: 404 });
  }

  try {
    const accessToken = await refreshAccessToken(decryptSecret(account.encrypted_refresh_token));
    let threading: { inReplyTo: string; references: string } | undefined;
    if (parsed.data.threadId) {
      const raw = await gmailGetThread(accessToken, parsed.data.threadId, 'metadata');
      const latest = raw.messages?.at(-1);
      const headers = replyHeaders(latest?.payload?.headers);
      if (!headers || normalizedReplySubject(headers.subject) !== normalizedReplySubject(parsed.data.subject)) {
        return NextResponse.json({ error: 'Cannot confirm threading headers or matching subject. Send a new message instead.' }, { status: 400 });
      }
      threading = { inReplyTo: headers.inReplyTo, references: headers.references };
    }
    const sent = await gmailSendMessage(accessToken, { fromEmail: account.email, ...parsed.data, ...threading });
    return NextResponse.json({ ok: true, mode: 'live', ...sent });
  } catch (err) {
    return NextResponse.json(
      { error: 'Gmail send could not be confirmed. Check Sent mail before retrying; draft retained.' },
      { status: 500 }
    );
  }
}
