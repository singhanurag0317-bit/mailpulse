import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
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
export type Credentials={email:string,refresh:string,device?:z.infer<typeof subscription>};
export function config(){
  const e=process.env;
  if(e.MAILPULSE_MEMBER_BETA!=='enabled'||e.VERCEL_ENV!=='preview'||
    e.MAILPULSE_MEMBER_URL!=='https://quiozhzhcbfniisuegfv.supabase.co'||
    !e.MEMBER_DATABASE_SECRET || !e.MEMBER_GOOGLE_SECRET || !e.MEMBER_SYNC_KEY ||
    !/^[a-f0-9]{64}$/i.test(e.MEMBER_SYNC_KEY)||!e.MEMBER_CRON_KEY||e.MEMBER_CRON_KEY.length<32) return null;
  return {db:createClient(e.MAILPULSE_MEMBER_URL,e.MEMBER_DATABASE_SECRET,{auth:{persistSession:false,autoRefreshToken:false}}),
    key:Buffer.from(e.MEMBER_SYNC_KEY,'hex'),secret:e.MEMBER_GOOGLE_SECRET,cron:e.MEMBER_CRON_KEY};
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
export class Revoked extends Error {}
export async function token(secret:string,params:Record<string,string>){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(7500),body:new URLSearchParams({...params,client_id:clientId,client_secret:secret})});
  const data=await r.json();
  if(data.error==='invalid_grant')throw new Revoked();
  if(!r.ok||!data.access_token||data.scope!==scope)throw Error('Grant failed');
  return data;
}
export async function gmail(access:string,path:string){
  const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{cache:'no-store',redirect:'error',
    headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(7500)});
  if(!r.ok)throw Error('Inbox unavailable');
  return r.json();
}
export async function latest(access:string):Promise<string>{
  const page=await gmail(access,'messages?labelIds=INBOX&maxResults=1&fields=messages(id)');
  return page.messages?.[0]?.id||'';
}
