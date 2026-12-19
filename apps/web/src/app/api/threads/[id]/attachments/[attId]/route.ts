import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { isLiveMode } from '@/lib/env';
import { gmailDownloadAttachment, refreshAccessToken } from '@/lib/gmail';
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
  const filename = req.nextUrl.searchParams.get('filename') || 'attachment';
  const mimeType = req.nextUrl.searchParams.get('mimeType') || 'application/octet-stream';

  if (!messageId) {
    return NextResponse.json({ error: 'Missing messageId query param' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from('email_threads')
    .select('id, email_accounts!inner(encrypted_refresh_token)')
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
  const buffer = await gmailDownloadAttachment(accessToken, messageId, attId);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(filename)}"`,
    },
  });
}
