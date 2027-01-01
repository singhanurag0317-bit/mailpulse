'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { Calendar, Lock, Mail, SquareCheck } from 'lucide-react';
import type { ReminderItem } from '@mailpulse/shared';
import { WorkspaceHeader } from '@/components/WorkspaceHeader';
import { ApplicationTracker } from '@/components/ApplicationTracker';
import { RemindersPanel } from '@/components/RemindersPanel';
import {Background,unsubscribeDevice} from './background';
import { Install } from './install';
import { MemberInbox } from './inbox';
import { memberStore } from '@/lib/member-store';

export function MemberWorkspace({url,publishableKey,background,publicSite=false,gmail=true}:{url:string;publishableKey:string;background:boolean;publicSite?:boolean;gmail?:boolean}) {
  const callback=publicSite?'/workspace/':'/beta';
  const ref = useRef<SupabaseClient|null>(null);
  const [user,setUser] = useState<User|null>(null);
  const [busy,setBusy] = useState(true);
  const [failure,setFailure] = useState('');
  useEffect(() => {
    const client = ref.current ??= createClient(url,publishableKey,{
      auth:{flowType:'pkce',storageKey:'mailpulse-member-'+new URL(url).hostname,detectSessionInUrl:true},
    });
    let active = true;
    let revision = 0;
    const {data:{subscription}} = client.auth.onAuthStateChange((event, session) => {
      const version = ++revision;
      if (!session) {
        setUser(null);
        setBusy(false);
        if (event==='INITIAL_SESSION' && new URL(location.href).searchParams.has('error')) {
          setFailure('Sign-in was cancelled or expired. Try again.');
          history.replaceState(null,'',callback);
        }
        return;
      }
      // Validate identity with Auth before rendering any workspace.
      setTimeout(async () => {
        if (!active || revision !== version) return;
        const {data,error} = await client.auth.getUser(session.access_token);
        if (!active || revision !== version) return;
        const valid = !error && data.user?.email_confirmed_at && !data.user.is_anonymous;
        setUser(valid ? data.user : null);
        setFailure(valid ? '' : 'Could not verify your account. Sign in again.');
        setBusy(false);
      },0);
    });
    return () => { active=false; subscription.unsubscribe(); };
  },[url,publishableKey,callback]);
  async function signIn() {
    if (!ref.current) return;
    setBusy(true);
    setFailure('');
    const {error} = await ref.current.auth.signInWithOAuth({
      provider:'google',options:{redirectTo:location.origin+callback, scopes:'openid email profile',queryParams:{prompt:'select_account'}},
    });
    if(error){ setFailure('Google sign-in is unavailable. Try again.'); setBusy(false); }
  }
  async function signOut() {
    setUser(null);
    setBusy(true);
    if(background)await unsubscribeDevice().catch(()=>setFailure('Check your browser notification settings before sharing this device.'));
    const result = await ref.current?.auth.signOut({scope:'local'});
    if (result?.error) setFailure('Sign-out failed. Reconnect and retry before leaving this device.');
    setBusy(false);
  }
  return <div className="mail-workspace flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
    <WorkspaceHeader actions={user && <button className="icon-button text-xs" onClick={signOut}>Sign out</button>}/>
    <Install signedIn={!!user}/>
    {user && ref.current ? <Tools gmail={gmail} background={background} key={user.id} client={ref.current} user={user}/> :
      <main className="unlock-page"><div className="unlock-card">
        <div className="unlock-art"><span className="glass-seal"><Mail size={49}/><Lock size={34}/></span></div>
        <div className="unlock-pane p-6">
          <h1 className="text-3xl">Your MailPulse workspace</h1>
          <p className="my-4 text-sm text-muted">Track applications and set reminders in your own account. {gmail?'You can connect your Gmail inbox separately for read-only access.':'Gmail access is unavailable. Sign-in only uses your basic profile and email.'}</p>
          {failure && <div role="alert" className="mb-4 text-sm font-semibold">{failure}</div>}
          <button disabled={busy} onClick={signIn} className="btn-primary w-full">{busy?'Please wait…':'Continue with Google'}</button>
          {publicSite&&<a href="/device/" className="btn-secondary mt-3 block text-center">Use this browser without signing in</a>}
          <div className="mt-5 flex justify-center gap-5 text-sm text-muted">
            <a className="underline underline-offset-4" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy policy</a>
            <a className="underline underline-offset-4" href="/terms" target="_blank" rel="noopener noreferrer">Terms of service</a>
          </div>
        </div>
      </div></main>}
  </div>;
}

function Tools({client,user,background,gmail}:{gmail:boolean;background:boolean;client:SupabaseClient;user:User}) {
  const store = useMemo(()=>memberStore(client,user.id),[client,user.id]);
  const [tab,setTab] = useState(gmail && new URL(location.href).searchParams.get('view')==='inbox'?'Inbox':'Tracker');
  const [visited,setVisited] = useState(tab==='Inbox');
  const [items,setItems] = useState<ReminderItem[]>([]);
  const [failure,setFailure] = useState('');
  const revision = useRef(0);
  async function refresh() {
    const version = ++revision.current;
    try {
      const rows = await store.reminders();
      if (version === revision.current) {setItems(rows);setFailure('');}
    } catch {if (version === revision.current) setFailure('Unable to refresh reminders.');}
  }
  useEffect(()=>{ void refresh(); },[store,tab]);
  async function save(change:Promise<void>) {
    try { await change; await refresh(); return true; }
    catch { setFailure('Could not save that reminder. Refresh and try again.'); return false; }
  }
  const add = (item:{title:string;dueAt:string})=>save(store.add(item));
  return <>
    <div className="border-b border-line bg-panel px-4 py-2">
      <div className="break-all text-sm font-bold">{user.email}</div>
      <span className="text-xs text-muted">{background?'Private beta':'Member workspace'} · In-app reminders only</span>
    </div>
    {failure && <div role="alert" className="p-2 text-sm">{failure} <button className="underline" onClick={refresh}>Refresh</button></div>}
    {background && <Background client={client} ownerId={user.id}/>}
    {visited && user.email && <div className={tab==='Inbox'?'flex min-h-0 flex-1 flex-col':'hidden'}>
      <MemberInbox email={user.email} activeTab={tab==='Inbox'}/>
    </div>}
    {tab==='Inbox' ? null : tab==='Tracker' ? <ApplicationTracker member={store} candidates={[]} onCreateFollowUp={add}/> :
      <RemindersPanel member isConnected reminders={items} onCreate={add}
        onToggle={(id,value)=>save(store.change(id,value))} onDelete={id=>save(store.change(id))}/>}
    <nav aria-label="Workspace" className="flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
      {(gmail?['Inbox','Tracker','Reminders']:['Tracker','Reminders']).map(label=><button key={label} aria-pressed={tab===label}
        className="m-1 flex min-h-14 flex-1 flex-col items-center justify-center rounded-xl text-xs font-semibold aria-pressed:bg-[var(--accent-soft)]"
        onClick={()=>{if(label==='Inbox') setVisited(true);setTab(label);}}>{label==='Inbox'?<Mail size={21}/>:label==='Tracker'?<SquareCheck size={21}/>:<Calendar size={21}/>}{label}</button>)}
    </nav>
  </>;
}
