import {buildMessage,replyAddress,type Draft} from './member-compose';
const modify='https://www.googleapis.com/auth/gmail.modify';
import { htmlText, previewText, readerDocument } from './mail-reader';

// Public identifier for the beta web client. Never use a client secret in the browser.
const clientId = '848741686430-fnba5m6u7k1jj6ivt7kp2sq9r431fh5o.apps.googleusercontent.com';
const scope = 'https://www.googleapis.com/auth/gmail.readonly';
type Grant = {access_token?:string;expires_in?:number;scope?:string;error?:string};
type GoogleWindow = Window & { google?: {accounts?: {oauth2?: {
  initCodeClient(options:{client_id:string;scope:string;ux_mode:string;hint?:string;select_account:boolean;include_granted_scopes:boolean;callback:(r:{code?:string})=>void;error_callback:()=>void}):{requestCode():void};
  initTokenClient(options: {
    client_id:string;scope:string;login_hint?:string;prompt?:string;include_granted_scopes:boolean;
    callback:(result:Grant)=>void;error_callback:()=>void;
  }):{requestAccessToken():void}
}}}};
export class MailboxError extends Error {}
export class Reconnect extends MailboxError {
  constructor(message:string,readonly account=''){super(message);}
}

export function authorize(email:string,edit=false) {
  return new Promise<Grant>((resolve,reject)=>{
    const oauth = (window as GoogleWindow).google?.accounts?.oauth2;
    if (!oauth) return reject(new MailboxError('Google could not load. Reload this page and try again.'));
    oauth.initTokenClient({
      client_id:clientId,scope:edit?modify:scope,...(email?{login_hint:email}:{prompt:"select_account"}),include_granted_scopes:false,
      callback:resolve,
      error_callback:()=>reject(new MailboxError('Google sign-in closed. Allow pop-ups and try again.')),
    }).requestAccessToken();
  });
}

export function googleCode(email:string){
  return new Promise<string>((resolve,reject)=>{
    const oauth=(window as GoogleWindow).google?.accounts?.oauth2;
    const cancel=()=>reject(new MailboxError('Google connection cancelled. Please allow pop-ups.'));
    if(!oauth)return cancel();
    oauth.initCodeClient({client_id:clientId,scope:modify,ux_mode:'popup',include_granted_scopes:false,
      ...(email?{hint:email}:{}),select_account:!email,
      callback:result=>result.code?resolve(result.code):cancel(),error_callback:cancel}).requestCode();
  });
}
export type LinkResult=Grant & {email?:string;accounts?:string[];enabled?:boolean;removed?:boolean};
export type LinkService=(op:string,address?:string,code?:string)=>Promise<LinkResult>;

interface Part {
  mimeType?:string; filename?:string; body?:{data?:string;attachmentId?:string;size?:number};
  headers?:{name:string; value:string}[]; parts?:Part[];
}
interface Message { id:string;threadId?:string;snippet?:string;internalDate:string;labelIds?:string[];payload?:Part }
const downloadLimit=10*1024*1024;
function attachments(part:Part,load:(id:string)=>Promise<{data?:string}>) {
  const files:{name:string;size?:number;tooLarge:boolean;download:()=>Promise<Blob>}[]=[];
  function visit(node:Part){
    const {attachmentId,data,size}=node.body||{};
    if(node.filename && (attachmentId || data!==undefined)){
      const name=node.filename.replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^[. ]+|[. ]+$/g,'')||'attachment';
      const tooLarge=(size||0)>downloadLimit;
      files.push({name,size,tooLarge,async download(){
        if(tooLarge)throw new MailboxError('Open Gmail to download files over 10 MB.');
        const raw=attachmentId?(await load(attachmentId)).data:data;
        if(typeof raw!=='string'||raw.length>4*Math.ceil(downloadLimit/3))
          throw new MailboxError('Unable to download this file. Open it in Gmail.');
        const decoded=atob(raw.replace(/-/g,'+').replace(/_/g,'/'));
        if(decoded.length>downloadLimit || (size!==undefined && decoded.length!==size))
          throw new MailboxError('Download incomplete. Please try again.');
        const bytes=new Uint8Array(decoded.length);
        for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
        return new Blob([bytes],{type:'application/octet-stream'});
      }});
    }else for(const child of node.parts||[])visit(child);
  }
  visit(part);
  return files;
}
function hasFile(part:Part):boolean {
  return !!part.filename||!!part.parts?.some(hasFile);
}
function body(part:Part, type:string):string {
  if (part.filename) return '';
  if (part.mimeType===type && part.body?.data) {
    const bytes=atob(part.body.data.replace(/-/g,'+').replace(/_/g,'/'));
    return new TextDecoder().decode(Uint8Array.from(bytes,c=>c.charCodeAt(0)));
  }
  for (const child of part.parts||[]) {
    const value=body(child,type);
    if (value) return value;
  }
  return '';
}

export async function openMailbox(grant:Grant,email:string,signal:AbortSignal,edit=false,owner=email,renew?:()=>Promise<LinkResult>) {
  let token=grant.access_token;
  const lifetime=Number(grant.expires_in);
  if (!token || grant.error || !grant.scope?.split(' ').includes(edit?modify:scope) || !Number.isFinite(lifetime) || lifetime<=30)
    throw new Reconnect('Requested Gmail access was not granted. Connect Gmail to try again.');
  let expires=Date.now()+Math.min(lifetime-30,3600)*1000;
  let renewal:Promise<void>|undefined;
  function refresh(){
    if(!renew)throw new Reconnect('Gmail session expired. Connect again.',email);
    return renewal??=renew().then(g=>{
      if(!g.access_token||g.email!==email||!g.scope?.split(' ').includes(modify)||!(Number(g.expires_in)>30))
        throw new Reconnect('Reconnect this Gmail account.',email);
      token=g.access_token;expires=Date.now()+Math.min(Number(g.expires_in)-30,3600)*1000;
    }).finally(()=>{renewal=undefined;});
  }
  let retryAt=0;
  const limited=()=>new MailboxError('Gmail is limiting requests. Try again after '+new Date(retryAt).toLocaleTimeString()+'.');
  async function read<T>(path:string,payload?:object):Promise<T> {
    if (Date.now()>=expires)await refresh();
    if(Date.now()<retryAt)throw limited();
    if(payload && !edit)throw new MailboxError('Enable sending and organizing first.');
    const res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{
      method:payload?'POST':'GET',body:payload?JSON.stringify(payload):undefined,
      headers:{Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    });
    if(res.status===403||res.status===429){
      const body=await res.json().catch(()=>null);
      const rate=[body?.error?.errors,body?.error?.details].some(items=>Array.isArray(items)&&
        items.some(item=>['rateLimitExceeded','userRateLimitExceeded','RATE_LIMIT_EXCEEDED','quotaExceeded','dailyLimitExceeded','QUOTA_EXCEEDED'].includes(item?.reason)));
      if(res.status===429||rate){
        const hint=res.headers.get('retry-after')||'';
        const until=/^\d+$/.test(hint)?Date.now()+Number(hint)*1000:Date.parse(hint);
        retryAt=Math.max(retryAt,Date.now()+60000,Number.isFinite(until)?until:0);
        throw limited();
      }
    }
    if (res.status===401 || res.status===403) throw new Reconnect('Gmail access is unavailable. Check permissions and reconnect.',email);
    if(res.status===404&&path.includes('?format=full&fields='))return null as T;
    if (!res.ok) throw new MailboxError('Unable to load mail. Try again.');
    return res.json();
  }
  const profile=await read<{emailAddress:string}>('profile');
  const verified=profile.emailAddress?.trim().toLowerCase();
  if(!verified||!owner||!verified.includes('@'))throw new MailboxError('Google did not identify the mailbox.');
  if (email && verified!==email.toLowerCase())
    throw new Reconnect('Choose the same Gmail address you used to sign in to MailPulse.');
  email=verified;
  // Preserve primary snoozes. Namespace additional mailboxes without storing addresses.
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email));
  const prefix=email===owner.toLowerCase()?'':Array.from(new Uint8Array(digest).slice(0,16),n=>n.toString(16).padStart(2,'0')).join('')+':';
  return {
    expires,edit,email,prefix,remembered:!!renew,
    async change(id:string,action:'restore'|'archive'|'trash'|'read'|'unread'|'star'|'unstar'){
      const path='messages/'+encodeURIComponent(id);
      if(action==='trash')return read(path+'/trash',{});
      const operations={restore:{addLabelIds:['INBOX']},archive:{removeLabelIds:['INBOX']},read:{removeLabelIds:['UNREAD']},
        unread:{addLabelIds:['UNREAD']},star:{addLabelIds:['STARRED']},unstar:{removeLabelIds:['STARRED']}};
      return read(path+'/modify',operations[action]);
    },
    async send(draft:Draft){
      const payload=buildMessage(email,draft);
      if(!payload)throw new MailboxError('Check the recipient, subject and message. Use one email address.');
      try{
        const sent=await read<{id:string}>('messages/send',payload);
        if(!sent.id)throw Error();
      }catch(e){
        if(e instanceof Reconnect)throw e;
        throw new MailboxError('Sending could not be confirmed. Check Sent in Gmail before trying again.');
      }
    },
    async newest() {
      const result=await read<{messages?:{id:string}[]}>('messages?labelIds=INBOX&maxResults=1&fields=messages(id)');
      return result.messages?.[0]?.id;
    },
    async list(cursor:string,query:string,folder='Inbox',snoozed:string[]=[]) {
      const params=new URLSearchParams({labelIds:'INBOX',maxResults:'15'});
      if(folder==='Archived'||folder==='Starred'){
        params.delete('labelIds');
        query=[folder==='Archived'?'-in:inbox -in:spam -in:trash -in:drafts -in:sent':'is:starred',query].join(' ');
      }
      if (cursor) params.set('pageToken',cursor);
      if (query.trim()) params.set('q',query.trim());
      snoozed=snoozed.filter(id=>prefix?id.startsWith(prefix):!id.includes(':')).map(id=>id.slice(prefix.length));
      const offset=Number(cursor)||0;
      const page=folder==='Snoozed'?{
        messages:snoozed.slice(offset,offset+15).map(id=>({id})),
        nextPageToken:snoozed.length>offset+15?String(offset+15):''
      }:await read<{messages?:{id:string}[]; nextPageToken?:string}>('messages?'+params);
      const ids=page.messages||[];
      const rows=[];
      for(let i=0;i<ids.length;i+=2) {
        const batch=await Promise.all(ids.slice(i,i+2).map(async ({id})=>{
          if(!/^[a-zA-Z0-9_-]+$/.test(id))return null;
          const msg=await read<Message|null>('messages/'+encodeURIComponent(id)+'?format=full&fields=id,internalDate,labelIds,snippet,payload(headers,mimeType,body(data),parts(mimeType,filename,body(data),parts(mimeType,filename,body(data),parts(mimeType,filename,body(data)))))');
          if(!msg)return null;
          const header=(name:string)=>msg.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value||'';
          const bodyText=body(msg.payload||{},'text/plain')||htmlText(body(msg.payload||{},'text/html'));
          return {id:prefix+id,gmailId:id,account:email,hasAttachments:hasFile(msg.payload||{}),bodyText:bodyText.slice(0,20000),fromEmail:replyAddress(header('from')),labels:(msg.labelIds||[]).filter(l=>l!=='STARRED'),starred:!!msg.labelIds?.includes('STARRED'),subject:header('subject')||'(No subject)',from:header('from')||'Unknown sender',
            time:new Date(Number(msg.internalDate)).toISOString(),unread:msg.labelIds?.includes('UNREAD'),
            snippet:previewText(msg.snippet||'')};
        }));
        rows.push(...batch.filter(row=>row!==null));
      }
      return {rows,next:page.nextPageToken||''};
    },
    async message(id:string) {
      const msg=await read<Message>('messages/'+encodeURIComponent(id)+'?format=full');
      const html=body(msg.payload||{},'text/html');
      const text=body(msg.payload||{},'text/plain')||htmlText(html)||'No readable message body.';
      const files=attachments(msg.payload||{},file=>read<{data?:string}>(
        'messages/'+encodeURIComponent(id)+'/attachments/'+encodeURIComponent(file)));
      const header=(name:string)=>msg.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value.trim()||'';
      const messageId=header('message-id');
      const reply=msg.threadId && messageId?{threadId:msg.threadId,messageId}:undefined;
      return {reply,to:replyAddress(header('reply-to')||header('from')),bodyText:text,readerHtml:readerDocument(html,text),files};
    },
  };
}
export type Mailbox = Awaited<ReturnType<typeof openMailbox>>;
export type Page = Awaited<ReturnType<Mailbox['list']>> & {warnings?:string[]};
export const accountLimit=6;

export async function combinedPage(accounts:Mailbox[],cursor:string,query:string,folder:string,snoozed:string[]):Promise<Page>{
  const tokens:Record<string,string>=cursor?JSON.parse(cursor):{};
  const targets=accounts.filter(a=>!cursor||Object.hasOwn(tokens,a.email));
  const next:Record<string,string>={};
  const warnings:string[]=[];
  const rows:Page['rows']=[];
  const results=await Promise.allSettled(targets.map(a=>a.list(tokens[a.email]||'',query,folder,snoozed)));
  results.forEach((result,i)=>{
    const account=targets[i];
    if(result.status==='rejected'){
      warnings.push(account.email+' · '+(result.reason instanceof MailboxError?result.reason.message:'Unable to load mail.'));
      return;
    }
    rows.push(...result.value.rows);
    if(result.value.next)next[account.email]=result.value.next;
  });
  return {rows:rows.sort((a,b)=>b.time.localeCompare(a.time)),next:Object.keys(next).length?JSON.stringify(next):'',warnings};
}
