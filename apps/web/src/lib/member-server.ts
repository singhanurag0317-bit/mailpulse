import {createECDH,createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';

export const origin='https://mailpulse-git-feature-isol-55f2eb-singhanurag0317-bits-projects.vercel.app';
export const clientId='848741686430-fnba5m6u7k1jj6ivt7kp2sq9r431fh5o.apps.googleusercontent.com';
export const scope='https://www.googleapis.com/auth/gmail.readonly';
export const redirect=origin+'/api/member/sync';
export const digest=(v:string)=>createHash('sha256').update(v).digest('base64url');
export const subscription=z.object({
  endpoint:z.string().max(2048).regex(/^https:\/\/(?:fcm\.googleapis\.com\/fcm\/send|updates\.push\.services\.mozilla\.com\/wpush\/v2|web\.push\.apple\.com)\/[A-Za-z0-9_:-]+$/),
  keys:z.object({p256dh:z.string().regex(/^[a-zA-Z0-9_-]{87}$/),auth:z.string().regex(/^[a-zA-Z0-9_-]{22}$/)})
});
export type Credentials={email:string,refresh:string,delay?:{reason:string,count:number},device?:z.infer<typeof subscription>};
// Derive the matching public key on the server so a stale second variable
// cannot silently break notification delivery during a key rotation.
export function publicPushKey(privateKey=process.env.MEMBER_VAPID_PRIVATE){
  if(!privateKey || !/^[A-Za-z0-9_-]{43}$/.test(privateKey))return '';
  try {
    const key=createECDH('prime256v1');
    key.setPrivateKey(Buffer.from(privateKey,'base64url'));
    return key.getPublicKey().toString('base64url');
  }catch{return '';}
}
export function workerConfig(){
  const e=process.env;
  if(e.MAILPULSE_MEMBER_BETA!=='enabled'||e.VERCEL_ENV!=='preview'||
    e.MAILPULSE_MEMBER_URL!=='https://quiozhzhcbfniisuegfv.supabase.co'||
    !e.MEMBER_DATABASE_SECRET || !e.MEMBER_SYNC_KEY ||
    !/^[a-f0-9]{64}$/i.test(e.MEMBER_SYNC_KEY)||!e.MEMBER_CRON_KEY||e.MEMBER_CRON_KEY.length<32) return null;
  return {db:createClient(e.MAILPULSE_MEMBER_URL,e.MEMBER_DATABASE_SECRET,{auth:{persistSession:false,autoRefreshToken:false}}),
    key:Buffer.from(e.MEMBER_SYNC_KEY,'hex'),secret:e.MEMBER_GOOGLE_SECRET?.trim() || '',cron:e.MEMBER_CRON_KEY};
}
export function config(){
  const c=workerConfig();
  return c?.secret?c:null;
}
export function seal(key:Buffer,context:string,value:unknown){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(context));
  const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}
export function unseal<T>(key:Buffer,context:string,value:string):T{
  const bytes=Buffer.from(value,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
}
export class Missing extends Error {}
export class ClientRejected extends Error {}
export class BadScope extends Error {}
export class Revoked extends Error {}
export async function token(secret:string,params:Record<string,string>){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(7500),body:new URLSearchParams({...params,client_id:clientId,client_secret:secret})});
  const data=await r.json();
  if(data.error==='invalid_client'||data.error==='unauthorized_client')throw new ClientRejected();
  if(data.error==='invalid_grant')throw new Revoked();
  if(!r.ok||!data.access_token)throw Error('Grant failed');
  if(data.scope?.trim()!==scope)throw new BadScope();
  return data;
}
// Only a fixed category can cross the OAuth redirect. Provider messages
// may contain addresses, resource identifiers or other private details.
function forbiddenReason(body:unknown){
  const value=z.object({error:z.object({
    errors:z.array(z.object({reason:z.string().optional()})).optional(),
    details:z.array(z.object({
      reason:z.string().optional(),
      metadata:z.object({quota_limit:z.string().optional(),quota_unit:z.string().optional()}).nullish().catch(undefined)
    })).optional()
  })}).safeParse(body);
  if(!value.success)return 'forbidden';
  const error=value.data.error;
  const reasons=[...error.errors||[],...error.details||[]].map(r=>r.reason);
  // Prefer an explicit user limit over a generic rate reason in the same response.
  if(reasons.includes('userRateLimitExceeded'))return 'accountRate';
  const rate=reasons.some(r=>r==='rateLimitExceeded'||r==='RATE_LIMIT_EXCEEDED');
  if(rate){
    for(const detail of error.details||[]){
      const limit=detail.metadata?.quota_limit||'';
      const unit=detail.metadata?.quota_unit||'';
      if(/per[_ -]?user/i.test(limit)||/\{user\}/i.test(unit))return 'accountRate';
    }
  }
  for(const reason of reasons){
    switch(reason){
      case 'domainPolicy':case 'ORG_RESTRICTION_VIOLATION':return 'policy';
      case 'accessNotConfigured':case 'SERVICE_DISABLED':return 'service';
      case 'insufficientPermissions':case 'ACCESS_TOKEN_SCOPE_INSUFFICIENT':return 'scope';
      case 'dailyLimitExceeded':case 'quotaExceeded':case 'QUOTA_EXCEEDED':return 'limit';
      case 'rateLimitExceeded':case 'RATE_LIMIT_EXCEEDED':return 'quota';
      case 'CONSUMER_INVALID':case 'PROJECT_DELETED':return 'project';
    }
  }
  return 'forbidden';
}
export class GmailFailure extends Error {
  constructor(public status:number,public category='forbidden',public retryAfterMs=0){super('Gmail request unavailable');}
}
function retryDelay(response:Response){
  const value=response.headers.get('retry-after')?.trim();
  if(!value)return 0;
  if(/^\d+$/.test(value))return Number(value)*1000;
  const parsed=Date.parse(value);
  return Number.isFinite(parsed)?Math.max(0,parsed-Date.now()):0;
}
export function throttled(err:unknown):err is GmailFailure{
  return err instanceof GmailFailure && (err.status===429 || err.category==='quota' || err.category==='accountRate');
}
// Save only a fixed reason code. Never persist provider messages or email content.
export function nextDelay(err:GmailFailure,previous=0){
  const count=Math.min(5,previous+1);
  const reason=err.category==='accountRate'?'accountRate':err.status===429?'busy':'quota';
  const delay=Math.max(err.retryAfterMs,Math.min(900000,60000*2**(count-1)));
  return {delay,state:{reason,count}};
}
// Retry only read operations. Longer delays belong to the scheduler.
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export function connectProfile(access:string,wait=sleep){
  return readWithBackoff(access,'profile',2,wait);
}
async function readWithBackoff(access:string,path:string,retries:number,wait=sleep){
  for(let attempt=0;;attempt++){
    try{return await gmail(access,path);}
    catch(err){
      if(!throttled(err)||attempt>=retries)throw err;
      const delay=Math.max(err.retryAfterMs,1000*2**attempt)+Math.floor(Math.random()*250);
      if(delay>5000)throw err;
      await wait(delay);
    }
  }
}
export async function gmail(access:string,path:string){
  const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{cache:'no-store',redirect:'error',
    headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(7500)});
  if(r.status===404)throw new Missing();
  if(r.status===403){
    const body=await r.json().catch(()=>null);
    throw new GmailFailure(403,forbiddenReason(body),retryDelay(r));
  }
  if(r.status===429){
    const category=forbiddenReason(await r.json().catch(()=>null));
    throw new GmailFailure(429,category==='accountRate'?'accountRate':'quota',retryDelay(r));
  }
  if(!r.ok)throw new GmailFailure(r.status);
  return r.json();
}
// A verified mailbox can still lack a history cursor. Poll only the recent
// inbox IDs in that case, storing digests so no message text is persisted.
async function recent(access:string,previous?:string,wait=sleep){
  const page=await readWithBackoff(access,'messages?labelIds=INBOX&maxResults=50&fields=messages(id)',previous?1:0,wait);
  const ids:string[]=(page.messages||[]).map((m:{id:string})=>m.id);
  const seen=new Set(previous?.slice(5).split(','));
  const next='list:'+ids.map(digest).join(',');
  return {next,ids:previous?ids.filter(id=>!seen.has(digest(id))):[]};
}
export async function baseline(access:string,historyId?:string):Promise<string>{
  return historyId || (await recent(access)).next;
}
// Use history instead of comparing only the newest message. Archiving a message
// should never trigger a notification about the previous one.
export async function changes(access:string,cursor:string,wait=sleep){
  if(cursor.startsWith('list:'))return recent(access,cursor,wait);
  const ids=new Set<string>();
  const params=new URLSearchParams({startHistoryId:cursor,historyTypes:'messageAdded',labelId:'INBOX',maxResults:'100'});
  let next=cursor;
  for(let page=0;page<4;page++){
    try{
      const result=await readWithBackoff(access,'history?'+params,page===0?1:0,wait);
      for(const entry of result.history||[]){
        next=entry.id;
        for(const event of entry.messagesAdded||[])if(event.message?.id)ids.add(event.message.id);
      }
      if(!result.nextPageToken){next=result.historyId||next;break;}
      params.set('pageToken',result.nextPageToken);
    }catch(e){
      if(!(e instanceof Missing))throw e;
      return {next:await baseline(access,(await gmail(access,'profile')).historyId),ids:[]};
    }
  }
  return {next,ids:Array.from(ids).reverse()};
}
export async function previews(access:string,ids:string[]){
  const rows:string[]=[];
  for(const id of ids.slice(0,10)){
    try{
      const msg=await gmail(access,'messages/'+encodeURIComponent(id)+'?format=metadata&fields=internalDate,labelIds,snippet');
      if(msg.labelIds?.includes('INBOX') && msg.labelIds.includes('UNREAD') && !msg.labelIds.includes('SENT') && Number(msg.internalDate)>Date.now()-600000)
        rows.push(String(msg.snippet||'New email').slice(0,140));
    }catch(e){if(!(e instanceof Missing))throw e;}
    // Only the newest preview and the multiple-message flag are displayed.
    if(rows.length===2)break;
  }
  return rows;
}
