import { NextRequest } from 'next/server';
import { getAppUrl, isLiveMode } from '@/lib/env';
import { eventMailbox, validEventIdentity } from '@/lib/gmail-events';
import { syncGmailEvent } from '@/lib/sync-engine';

export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const email = process.env.GMAIL_PUSH_IDENTITY || '';
  const subscription = process.env.GMAIL_PUSH_SUBSCRIPTION || '';
  if (process.env.VERCEL_ENV !== 'production' || !isLiveMode() || !subscription ||
      !await validEventIdentity(req.headers.get('authorization'),email,getAppUrl()+'/api/sync/gmail')) {
    return new Response(null,{status:401});
  }
  if (Number(req.headers.get('content-length')) > 16384) return new Response(null,{status:413});
  const mailbox = eventMailbox(await req.json().catch(()=>null),subscription);
  if (!mailbox) return new Response(null,{status:400});
  try {
    const synced = await syncGmailEvent(mailbox);
    return new Response(null, { status: synced ? 204 : 503 });
  } catch { return new Response(null,{status:503}); }
}
