import {createClient} from 'npm:@supabase/supabase-js@2';
const client_id='848741686430-fnba5m6u7k1jj6ivt7kp2sq9r431fh5o.apps.googleusercontent.com';
const modify='https://www.googleapis.com/auth/gmail.modify';
const allowed=['https://mailpulse-e3qx.onrender.com','https://mailpulse-preview.onrender.com'];
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 if(!allowed.includes(origin))return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
 const reply=(data:unknown)=>Response.json(data,{headers});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST'||!req.headers.get('content-type')?.includes('application/json'))return new Response(null,{status:405,headers});
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!jwt)return reply({error:'session'});
  const {data:{user},error}=await db.auth.getUser(jwt);
  if(error||!user?.email_confirmed_at||user.is_anonymous)return reply({error:'session'});
  const {op,address,code}=await req.json();
  const addr=typeof address==='string'?address.toLowerCase():'';
  const client_secret=Deno.env.get('MAILPULSE_GOOGLE_CLIENT_SECRET');
  async function rpc(op:string,addr='',credential:string|null=null){
   const {data,error}=await db.rpc('mp_mailbox',{uid:user!.id,op,addr,credential});
   if(error)throw Error('storage');
   return data;
  }
  if(op==='list')return reply({accounts:await rpc('list'),enabled:!!client_secret});
  if(op==='remove'&&addr)return reply({removed:await rpc('remove',addr)});
  if(!client_secret)return reply({error:'setup'});
  const params=new URLSearchParams({client_id,client_secret});
  if(op==='link'&&typeof code==='string'&&code.length<4096){
   params.set('code',code);params.set('grant_type','authorization_code');params.set('redirect_uri',origin);
  }else if(op==='refresh'&&addr){
   const token=await rpc('get',addr);
   if(!token)return reply({error:'reconnect'});
   params.set('grant_type','refresh_token');params.set('refresh_token',token);
  }else return reply({error:'invalid'});
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:params});
  const grant=await response.json();
  if(!response.ok)return reply({error:grant.error==='invalid_client'?'setup':grant.error==='invalid_grant'?'reconnect':'retry'});
  if(!grant.access_token||!grant.scope?.split(' ').includes(modify))return reply({error:'permission'});
  const profile=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile',{headers:{Authorization:'Bearer '+grant.access_token}});
  if(!profile.ok)return reply({error:'profile'});
  const email=(await profile.json()).emailAddress?.toLowerCase();
  if(!email||(addr&&email!==addr))return reply({error:'mismatch'});
  if(op==='link'){
   if(!grant.refresh_token&&!(await rpc('get',email)))return reply({error:'offline'});
   if(grant.refresh_token&&!(await rpc('save',email,grant.refresh_token)))return reply({error:'limit'});
  }
  return reply({email,access_token:grant.access_token,expires_in:grant.expires_in,scope:modify});
 }catch{return reply({error:'retry'});}
});
