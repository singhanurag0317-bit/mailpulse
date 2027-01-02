'use client';

import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

const issues:Record<string,string>={
  client:'Google rejected the beta OAuth client. The owner needs to check the Google client secret.',
  expired:'The Google authorization code expired or was rejected. Start again.',
  permission:'Google did not return the expected read-only Gmail permission.',
  offline:'Google did not grant offline access. Reconnect and allow background checks.',
  session:'The connection session was lost. Keep cookies enabled and start again in this browser.',
  cancelled:'The connection was cancelled or timed out.',
  profile:'Gmail did not return the mailbox profile. Try again later.',
  refresh:'Could not renew the Gmail access token.',
  policy:'Gmail reports an organization policy blocking this connection. Contact the account administrator.',
  service:'Google reports Gmail API access is disabled for the OAuth project. Check the project linked to the beta client.',
  project:'Google could not identify an active project for this request. Check the beta OAuth client.',
  scope:'Gmail reports insufficient permissions for this read-only request. No mail was changed.',
  limit:'The Gmail API quota is exhausted. Check project usage before reconnecting.',
  forbidden:'The Gmail request returned 403 without a recognized reason. Background access is off.',
  access:'Gmail did not accept the access token.',
  accountRate:'Gmail is limiting requests for this mailbox.',
  busy:'Gmail is temporarily limiting requests (HTTP 429).',
  quota:'Gmail reported a rate limit (HTTP 403).',
  baseline:'Your address matched, but the first inbox check failed.',
  mismatch:'Select the Gmail account you signed in with.',
  storage:'Unable to save the encrypted connection. Please try again later.',
  exchange:'Could not complete authorization with Google. Try again later.',
};
type Status={reason?:string;enabled:boolean;paused:boolean;checked?:string;due?:string;push:string;subscribed:boolean;deviceHash:string|null;local?:boolean};
function supported(){
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
async function identify(data:Status){
  if(!data.deviceHash || !supported())return data;
  try{
    const worker=await navigator.serviceWorker.getRegistration('/beta');
    const device=await worker?.pushManager.getSubscription();
    if(!device)return data;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(device.endpoint));
    const id=btoa(String.fromCharCode(...new Uint8Array(hash))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    data.local=id===data.deviceHash;
  }catch{/* The saved device cannot be identified in this browser. */}
  return data;
}
export async function unsubscribeDevice(){
  if(!('serviceWorker' in navigator))return;
  const worker=await navigator.serviceWorker.getRegistration('/beta');
  if(!worker?.active?.scriptURL.endsWith('/member-worker.js'))return;
  const subscription=await worker.pushManager?.getSubscription();
  if(subscription && !await subscription.unsubscribe())throw Error();
  for(const n of await worker.getNotifications())n.close();
}
export function Background({client,ownerId}:{client:SupabaseClient;ownerId:string}){
  const [status,setStatus]=useState<Status>();
  const [notice,setNotice]=useState('');
  const [expanded,setExpanded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{if(error)setExpanded(true);},[error]);
  async function request(action:string,device?:PushSubscription|{deviceHash:string}){
    const session=(await client.auth.getSession()).data.session;
    if(!session || session.user.id!==ownerId)throw Error();
    const response=await fetch('/api/member/sync?action='+action,{
      method:'POST',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+session.access_token},
      body:device?JSON.stringify(device):undefined
    });
    if(action==='test' && response.status===410)return {expired:true};
    if(!response.ok)throw Error();
    return response.json();
  }
  useEffect(()=>{
    let live=true;
    const result=new URL(location.href).searchParams.get('sync');
    if(result && result!=='connected')setError(Object.hasOwn(issues,result)?issues[result]:'Background access was not enabled. Try again.');
    if(result){setExpanded(true);history.replaceState(null,'','/beta');}
    void request('status').then(identify).then(data=>{if(live)setStatus(data);}).catch(()=>{if(live)setError('Could not check background access. Reload to retry.');});
    return ()=>{live=false;};
  },[client,ownerId]);
  async function change(action:'start'|'stop'|'subscribe'|'unsubscribe'|'status'|'test'){
    setBusy(true);setError('');setNotice('');
    try{
      if(action==='start'){
        const result=await request('start');
        if(new URL(result.url).origin!=='https://accounts.google.com')throw Error();
        location.assign(result.url);
        return;
      }
      if(action==='test'){
        const worker=await navigator.serviceWorker.getRegistration('/beta');
        const device=await worker?.pushManager.getSubscription();
        if(!status?.local||!device||Notification.permission!=='granted')throw Error();
        const result=await request('test',device);
        if(result.expired){
          await device.unsubscribe();
          setError('This device registration expired. Enable previews again.');
        }else if(result.accepted){
          setNotice('Push service accepted the test. Check this device for a MailPulse notification.');
          return;
        }else throw Error();
      }
      if(action==='stop')await request('stop');
      if(action==='unsubscribe' && status?.deviceHash){
        await request(action,{deviceHash:status.deviceHash});
      }
      if(action==='subscribe' && status?.push){
        if(await Notification.requestPermission()!=='granted'){setError('Allow notifications for MailPulse in your browser settings, then try again.');return;}
        await navigator.serviceWorker.register('/member-worker.js',{scope:'/beta'});
        const worker=await navigator.serviceWorker.ready;
        const device=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:status.push});
        try{await request(action,device);}catch{await device.unsubscribe();throw Error();}
      }
      setStatus(await identify(await request('status')));
    }catch{setError(action==='test'?'Test failed. Check notification permissions and refresh the device status.':'Could not update settings. Check permissions and try again.');}
    finally{setBusy(false);}
  }
  const due=Date.parse(status?.due||'');
  const last=Date.parse(status?.checked||'');
  const delayed=status?.enabled && (!!status.reason || Date.now()-last>150000 || (due-last>150000 && due>Date.now()));
  return <details className="max-h-[45dvh] shrink-0 overflow-y-auto border-b border-line bg-panel px-4 py-2 text-sm" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Background checks · {delayed?'Delayed':status?.enabled?'On':status?.paused?'Reconnect':status?'Off':'Checking'}</summary>
    {error&&<p role="alert">{error}</p>}
    {status && <div className="my-2 space-y-2">
      <p>Check for new mail while the app is closed. MailPulse stores an encrypted Google credential and a mailbox change number. Checks continue after sign-out. Stop checks to remove the saved connection and phone alerts.</p>
      {status.enabled&&status.checked&&<p>Last successful check · {new Date(status.checked).toLocaleString()}</p>}
      {delayed&&<p role="status">{status.reason&&Object.hasOwn(issues,status.reason)?issues[status.reason]:'Checks are delayed.'} {due>Date.now()?'The scheduler can retry after '+new Date(due).toLocaleTimeString()+'.':'The scheduler will retry automatically.'} Use Check status to refresh.</p>}
      {status.enabled&&<div className="space-y-2 rounded-xl border border-line p-3">
        <p className="font-semibold" role="status">Email previews · {status.local?'This device':status.subscribed?'Saved device unconfirmed here':'Off'}</p>
        {!status.push?<p>Notification delivery is unavailable. Background checks can still run.</p>
          :!supported()?<p>Open MailPulse in a browser with push support. On iPhone, add it to the Home Screen and open it there.</p>
          :Notification.permission==='denied'?<p>Notifications are blocked. Allow them in your browser settings and reload.</p>
          :!status.local&&<>
            <p>Previews can appear on your lock screen. Enabling them here replaces any previous device.</p>
            <button disabled={busy} className="btn-secondary" onClick={()=>change('subscribe')}>{status.subscribed?'Use this device for previews':'Enable email previews'}</button>
          </>}
        {status.local&&status.push&&supported()&&Notification.permission==='granted'&&<div className="space-y-2">
          <button disabled={busy} className="btn-primary" onClick={()=>change('test')}>Send test notification</button>
          <p className="text-xs text-muted">Tests delivery on this device without accessing Gmail.</p>
          {notice&&<p role="status">{notice}</p>}
        </div>}
        {status.subscribed&&<>
          <p>Turning off previews keeps background checks running.</p>
          <button disabled={busy} className="btn-secondary" onClick={()=>change('unsubscribe')}>Turn off previews</button>
        </>}
      </div>}
      <div className="flex flex-wrap gap-2">
        {!status.enabled&&<button disabled={busy} className="btn-primary" onClick={()=>change('start')}>Allow background checks</button>}
        {(status.enabled||status.paused)&&<button disabled={busy} className="btn-secondary" onClick={()=>change('stop')}>Stop checks and alerts</button>}
        <button disabled={busy} className="btn-secondary" onClick={()=>change('status')}>Check status</button>
      </div>
    </div>}
  </details>;
}
