import {NextRequest,NextResponse} from 'next/server';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import webpush from 'web-push';
import {connectProfile,nextDelay,throttled,GmailFailure,baseline,ClientRejected,BadScope,publicPushKey,workerConfig,clientId,config,Credentials,digest,gmail,changes,previews,origin,redirect,Revoked,scope,seal,subscription,token,unseal} from '../../../../lib/member-server';

const cookie='__Host-mp-sync';
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const failed=()=>reply({error:'Unavailable'},503);
type State={id:string,email:string,verifier:string,state:string,until:number};
type Job={owner_id:string,version:string,sealed:string,cursor_id:string};
type Settings=NonNullable<ReturnType<typeof config>>;
const push=()=>publicPushKey();

async function check(c:Settings,row:Job){
  const id=row.owner_id;
  const update=(data:Record<string,unknown>)=>c.db.from('member_sync').update(data).eq('owner_id',id).eq('version',row.version);
  try {
    const creds=unseal<Credentials>(c.key,id,row.sealed);
    const {data,error}=await c.db.auth.admin.getUserById(id);
    if(error)throw Error();
    if(!data.user.email_confirmed_at||data.user.email?.toLowerCase()!==creds.email)throw new Revoked();
    const auth=await token(c.secret,{grant_type:'refresh_token',refresh_token:creds.refresh});
    const {next:current,ids}=await changes(auth.access_token,row.cursor_id);
    if(ids.length && creds.device){
      const messages=await previews(auth.access_token,ids);
      if(messages.length){
        const live=await c.db.from('member_sync').select('version').eq('owner_id',id).eq('version',row.version).maybeSingle();
        if(live.error || !live.data || !push()) throw Error();
        try {
          await webpush.sendNotification(subscription.parse(creds.device),JSON.stringify({tag:digest(id+current),body:(messages.length>1?'Multiple new messages · ':'')+messages[0]}),
            {TTL:120,timeout:5000,vapidDetails:{subject:'mailto:singhanurag0317@gmail.com',publicKey:push(),privateKey:process.env.MEMBER_VAPID_PRIVATE!}});
        }catch(err){
          if(![404,410].includes((err as {statusCode:number}).statusCode))throw err;
          delete creds.device;
        }
      }
    }
    delete creds.delay;
    const saved=await update({cursor_id:current,checked_at:new Date().toISOString(),sealed:seal(c.key,id,creds),endpoint_hash:creds.device?digest(creds.device.endpoint):null});
    if(saved.error)throw Error();
  }catch(err){
    if(throttled(err)){
      const original=unseal<Credentials>(c.key,id,row.sealed);
      const {delay,state}=nextDelay(err,original.delay?.count);
      original.delay=state;
      if(Number.isFinite(delay)&&delay<8e15)await update({sealed:seal(c.key,id,original),due_at:new Date(Date.now()+delay).toISOString()});
    }
    if(err instanceof Revoked) await update({paused:true,sealed:'',endpoint_hash:null});
    throw Error('Check failed');
  }
}

export async function POST(req:NextRequest){
  const c=workerConfig();
  if(!c || req.nextUrl.origin!==origin)return failed();
  const bearer=req.headers.get('authorization')||'';
  if(timingSafeEqual(Buffer.from(digest(bearer)),Buffer.from(digest('Bearer '+c.cron)))){
    // A preflight checks scheduler auth and server-only database access
    // without claiming a job or contacting Google.
    if(req.nextUrl.searchParams.get('action')==='preflight'){
      const {error}=await c.db.from('member_sync').select('owner_id',{count:'exact',head:true});
      if(error)return failed();
      return reply({database:true,notifications:!!push(),google:!!c.secret});
    }
    if(!c.secret)return failed();
    const {data,error}=await c.db.rpc('claim_member_sync');
    if(error)return failed();
    const results=await Promise.allSettled((data as Job[]).map(row=>check(c,row)));
    return reply({checked:results.length,failed:results.filter(r=>r.status==='rejected').length});
  }
  if(!c.secret)return failed();
  if(req.headers.get('origin')!==origin || !bearer.startsWith('Bearer '))return reply({},401);
  try{
    const {data:{user},error}=await c.db.auth.getUser(bearer.slice(7));
    if(error||!user?.email_confirmed_at||!user.email||user.is_anonymous)return reply({},401);
    const id=user.id;
    const action=req.nextUrl.searchParams.get('action');
    const db=c.db.from('member_sync');
    if(action==='start'){
      const verifier=randomBytes(48).toString('base64url'),state=randomBytes(32).toString('base64url');
      const params=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',scope,
        state,code_challenge:digest(verifier),code_challenge_method:'S256',access_type:'offline',prompt:'consent',
        login_hint:user.email,include_granted_scopes:'false'});
      const res=reply({url:'https://accounts.google.com/o/oauth2/v2/auth?'+params});
      res.cookies.set(cookie,seal(c.key,cookie,{id,email:user.email.toLowerCase(),verifier,state,until:Date.now()+600000}),
        {httpOnly:true,sameSite:'lax',secure:true,path:'/',maxAge:600});
      return res;
    }
    if(action==='stop'){
      const deleted=await db.delete().eq('owner_id',id);
      const result=deleted.error?failed():reply({enabled:false});
      result.cookies.delete(cookie);
      return result;
    }
    const record=await db.select('version,sealed,checked_at,due_at,paused,endpoint_hash').eq('owner_id',id).maybeSingle();
    if(record.error)return failed();
    const row=record.data;
    if(action==='status'){
      const reason=row&&!row.paused?unseal<Credentials>(c.key,id,row.sealed).delay?.reason:undefined;
      return reply({reason,enabled:!!row&&!row.paused,paused:!!row?.paused,checked:row?.checked_at,due:row?.due_at,push:push(),subscribed:!!row?.endpoint_hash,deviceHash:row?.endpoint_hash??null});
    }
    if(action==='test' && row && !row.paused && row.endpoint_hash && push()){
      // Require the current browser's subscription. Never send to a URL supplied by the test request.
      const device=unseal<Credentials>(c.key,id,row.sealed).device;
      const current=subscription.safeParse(await req.json());
      if(!device || !current.success || digest(device.endpoint)!==row.endpoint_hash ||
         current.data.endpoint!==device.endpoint || current.data.keys.auth!==device.keys.auth ||
         current.data.keys.p256dh!==device.keys.p256dh)return reply({},409);
      try{
        await webpush.sendNotification(subscription.parse(device),JSON.stringify({
          test:true,tag:'mailpulse-preview-test',body:'Test notification from MailPulse. No email was sent.'
        }),{TTL:60,timeout:5000,topic:'mailpulse-preview-test',
          vapidDetails:{subject:'mailto:singhanurag0317@gmail.com',publicKey:push(),privateKey:process.env.MEMBER_VAPID_PRIVATE!}});
      }catch(err){
        if([404,410].includes((err as {statusCode:number}).statusCode))return reply({expired:true},410);
        throw err;
      }
      return reply({accepted:true});
    }
    if(action==='unsubscribe' && row && !row.paused){
      if(!row.endpoint_hash || (await req.json()).deviceHash!==row.endpoint_hash)return reply({},409);
      const creds=unseal<Credentials>(c.key,id,row.sealed);
      delete creds.device;
      const saved=await db.update({version:crypto.randomUUID(),sealed:seal(c.key,id,creds),endpoint_hash:null})
        .eq('owner_id',id).eq('version',row.version).eq('endpoint_hash',row.endpoint_hash).select('version').single();
      return saved.error?failed():reply({subscribed:false});
    }
    if(action==='subscribe' && row && !row.paused && push()){
      const creds=unseal<Credentials>(c.key,id,row.sealed);
      creds.device=subscription.parse(await req.json());
      const saved=await db.update({version:crypto.randomUUID(),sealed:seal(c.key,id,creds),endpoint_hash:digest(creds.device.endpoint)}).eq('owner_id',id).eq('version',row.version).select('version').single();
      return saved.error?failed():reply({subscribed:true});
    }
    return reply({},400);
  }catch{return failed();}
}

export async function GET(req:NextRequest){
  const c=config();
  if(!c || req.nextUrl.origin!==origin)return failed();
  const finish=(status:string)=>{
    const res=NextResponse.redirect(origin+'/beta?sync='+status,303);
    res.cookies.delete(cookie);
    res.headers.set('Cache-Control','no-store');
    res.headers.set('Referrer-Policy','no-referrer');
    return res;
  };
  let step='session';
  try {
    const s=unseal<State>(c.key,cookie,req.cookies.get(cookie)?.value||'');
    const code=req.nextUrl.searchParams.get('code');
    if(!code||s.state!==req.nextUrl.searchParams.get('state')||Date.now()>s.until)return finish('cancelled');
    step='exchange';
    const grant=await token(c.secret,{code,grant_type:'authorization_code',redirect_uri:redirect,code_verifier:s.verifier});
    if(!grant.refresh_token)return finish('offline');
    step='profile';
    let access=grant.access_token;
    let profile;
    try {profile=await connectProfile(access);}
    catch(err){
      if(err instanceof GmailFailure && ![401,500,502,503,504].includes(err.status))throw err;
      step='refresh';
      const renewed=await token(c.secret,{grant_type:'refresh_token',refresh_token:grant.refresh_token});
      access=renewed.access_token;
      step='profile';
      profile=await gmail(access,'profile?fields=emailAddress,historyId');
    }
    if(profile.emailAddress?.toLowerCase()!==s.email)return finish('mismatch');
    const creds:Credentials={email:s.email,refresh:grant.refresh_token};
    step='baseline';
    const cursor_id=await baseline(access,profile.historyId);
    step='storage';
    const {error}=await c.db.from('member_sync').upsert({owner_id:s.id,version:crypto.randomUUID(),sealed:seal(c.key,s.id,creds),
      endpoint_hash:null,cursor_id,paused:false,checked_at:new Date().toISOString(),due_at:new Date().toISOString()});
    return finish(error?'storage':'connected');
  }catch(error){
    // Return only fixed labels. Never forward tokens or raw provider responses.
    if(error instanceof GmailFailure && error.status===403)return finish(error.category);
    if(error instanceof GmailFailure && error.status===401)return finish('access');
    if(error instanceof GmailFailure && error.status===429)return finish('quota');
    if(error instanceof ClientRejected)return finish('client');
    if(error instanceof Revoked)return finish('expired');
    if(error instanceof BadScope)return finish('permission');
    return finish(step);
  }
}
