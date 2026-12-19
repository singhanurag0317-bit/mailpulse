import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { isLiveMode } from '@/lib/env';
import { gmailSendMessage, refreshAccessToken } from '@/lib/gmail';
import { getSupabaseAdmin } from '@/lib/supabase';

const SendSchema = z.object({
  accountId: z.string().min(1),
  to: z.string().min(3),
  cc: z.string().optional(),
  subject: z.string().min(1),
  body: z.string().min(1),
  threadId: z.string().optional(),
  inReplyTo: z.string().optional(),
  references: z.string().optional(),
});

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
    const sent = await gmailSendMessage(accessToken, {
      fromEmail: account.email,
      ...parsed.data,
    });
    return NextResponse.json({ ok: true, mode: 'live', ...sent });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send email' },
      { status: 500 }
    );
  }
}
