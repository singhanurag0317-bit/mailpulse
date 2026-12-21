import { NextRequest } from 'next/server';
import { getAppUrl, isLiveMode } from '@/lib/env';
import { eventMailbox, validEventIdentity } from '@/lib/gmail-events';
import { syncAllGmailAccounts } from '@/lib/sync-engine';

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
    const results = await syncAllGmailAccounts({mailbox,incrementalOnly:true});
    // A disconnected mailbox is an intentional no-op. Retry a busy lease or failed batch.
    return new Response(null,{status:results.some(r=>r.error) ? 503 : 204});
  } catch { return new Response(null,{status:503}); }
}
