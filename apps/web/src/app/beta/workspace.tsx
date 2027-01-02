'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { Calendar, Lock, Mail, SquareCheck, Menu, X, LogOut } from 'lucide-react';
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
  const [checking,setChecking] = useState(true);
  const menu = useRef<HTMLDialogElement>(null);
  const [searchHost,setSearchHost] = useState<HTMLDivElement|null>(null);
  const [failure,setFailure] = useState('');
  useEffect(() => {
    const entry = new URL(location.href);
    // Only redirect a bare, signed-out visit. OAuth and inbox deep links keep their destination.
    const standalone = matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & {standalone?:boolean}).standalone;
    const welcome = publicSite && !standalone && !entry.search && !entry.hash;
    const client = ref.current ??= createClient(url,publishableKey,{
      auth:{flowType:'pkce',storageKey:'mailpulse-member-'+new URL(url).hostname,detectSessionInUrl:true},
    });
    let active = true;
    let revision = 0;
    const {data:{subscription}} = client.auth.onAuthStateChange((event, session) => {
      const version = ++revision;
      if (!session) {
        if (event === 'INITIAL_SESSION' && welcome && active) {
          location.replace('/');
          return;
        }
        setChecking(false);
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
        setChecking(false);
        setUser(valid ? data.user : null);
        setFailure(valid ? '' : 'Could not verify your account. Sign in again.');
        setBusy(false);
      },0);
    });
    return () => { active=false; subscription.unsubscribe(); };
  },[url,publishableKey,callback,publicSite]);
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
    <WorkspaceHeader
      leading={user && <button type="button" className="icon-button shrink-0 lg:hidden" aria-label="Menu"
        aria-haspopup="dialog" aria-controls="member-menu" onClick={()=>menu.current?.showModal()}>
        <Menu size={22} aria-hidden/><span className="text-[11px] font-semibold md:hidden">Menu</span>
      </button>}
      actions={user ? <button className="icon-button hidden text-xs lg:inline-flex" onClick={signOut}>Sign out</button> :
        publicSite && <a href="/" className="icon-button hidden text-sm lg:inline-flex">Home</a>}>
      <div ref={setSearchHost} className="hidden w-full max-w-xl lg:block"/>
    </WorkspaceHeader>
    <Install signedIn={!!user}/>
    {publicSite && checking ? <div role="status" className="m-auto text-muted">Opening MailPulse…</div> :
    user && ref.current ? <Tools menu={menu} signOut={signOut} searchHost={searchHost} publicSite={publicSite} gmail={gmail} background={background} key={user.id} client={ref.current} user={user}/> :
      <main className="unlock-page member-login min-h-0">
        <style>{`
          @media(max-height:610px) {
            .mail-workspace:has(.member-login)>p,.mail-workspace:has(.member-login)>details {display:none}
          }
          .member-login {padding:clamp(8px, 2dvh, 24px); overscroll-behavior:contain}
          .member-login .unlock-card {flex:none;min-height:0;width:min(100%,440px);border-radius:24px;overflow:hidden}
          .member-login .unlock-art {height:clamp(96px, 100dvh - 552px, 200px)}
          .member-login .glass-seal {transform:scale(.78)}
          .member-login .unlock-pane {border:0;border-radius:0;padding:clamp(16px,3dvh,30px) clamp(16px,5vw,30px);background:var(--bg-panel)}
          .member-login .unlock-pane>p:last-of-type {margin:12px 0 18px}
          .member-login .unlock-pane h1 {font-size:clamp(24px,6vw,30px);line-height:1.15}
          @media(max-height:610px) {
            .member-login .unlock-art {display:none}
            .member-login .unlock-pane {padding:12px 16px}
            .member-login .unlock-pane>p:last-of-type {margin:6px 0 10px}
            .member-login .unlock-pane>div:last-child,.member-login .btn-secondary {margin-top:8px}
          }
          @media(max-height:440px) and (min-width:510px) {
            .member-login .unlock-card {width:min(100%,760px)}
            .member-login .unlock-pane {display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;align-items:center}
            .member-login .unlock-pane>p:last-of-type {grid-area:2/1;margin:0}
            .member-login .unlock-pane>div {grid-column:1/-1;margin:0}
            .member-login .btn-secondary {margin:0}
          }
        `}</style>
        <div className="unlock-card">
        <div className="unlock-art"><span className="glass-seal"><Mail size={49}/><Lock size={34}/></span></div>
        <div className="unlock-pane p-6">
          <h1 className="text-3xl">Welcome to MailPulse</h1>
          <p className="my-4 text-sm text-muted">Sign in or create an account to track applications and reminders. {gmail?'Connecting Gmail is optional.':'Gmail access is unavailable.'}</p>
          {failure && <div role="alert" className="mb-4 text-sm font-semibold">{failure}</div>}
          <button disabled={busy} onClick={signIn} className="btn-primary w-full">{busy?'Please wait…':'Continue with Google'}</button>
          {publicSite&&<a href="/device/" className="btn-secondary mt-3 block text-center">Continue as guest</a>}
          <div className="mt-5 flex justify-center gap-5 text-sm text-muted">
            <a className="underline underline-offset-4" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy policy</a>
            <a className="underline underline-offset-4" href="/terms" target="_blank" rel="noopener noreferrer">Terms of service</a>
          </div>
        </div>
      </div></main>}
  </div>;
}

function Tools({client,user,background,gmail,publicSite,searchHost,menu,signOut}:{
  menu:React.RefObject<HTMLDialogElement|null>;signOut:()=>Promise<void>;
  publicSite:boolean;searchHost:HTMLDivElement|null;gmail:boolean;background:boolean;client:SupabaseClient;user:User}) {
  const store = useMemo(()=>memberStore(client,user.id),[client,user.id]);
  const [tab,setTab] = useState(gmail && (publicSite || new URL(location.href).searchParams.get('view')==='inbox')?'Inbox':'Tracker');
  const [composeHost,setComposeHost] = useState<HTMLDivElement|null>(null);
  const [visited,setVisited] = useState(tab==='Inbox');
  const tabs=gmail?['Inbox','Tracker','Reminders']:['Tracker','Reminders'];
  function navigate(label:string){
    menu.current?.close();
    if(label==='Inbox')setVisited(true);
    setTab(label);
  }
  useEffect(()=>{
    const desktop=matchMedia('(min-width:1024px)');
    const close=()=>{if(desktop.matches)menu.current?.close();};
    desktop.addEventListener('change',close);
    return ()=>desktop.removeEventListener('change',close);
  },[menu]);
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
    <dialog id="member-menu" ref={menu} aria-label="Workspace menu"
      className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-[min(86vw,340px)] max-w-none overflow-y-auto border-r border-line bg-panel text-ink backdrop:bg-black/60"
      onClick={event=>{if(event.target===event.currentTarget)menu.current?.close();}}>
      <div className="flex min-h-full flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><Mail size={22}/>MailPulse</span>
          <button className="icon-button h-11 w-11" aria-label="Close menu" onClick={()=>menu.current?.close()}><X size={20}/></button>
        </div>
        <div className="mailbox-banner p-4">
          <p className="text-xs text-white/80">Signed in as</p>
          <p className="mt-1 break-all text-sm font-bold">{user.email}</p>
        </div>
        <nav aria-label="Mobile navigation" className="space-y-1">
          {tabs.map(label=><button key={label} aria-pressed={tab===label}
            className="nav-item flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base" onClick={()=>navigate(label)}>
            {label==='Inbox'?<Mail size={21}/>:label==='Tracker'?<SquareCheck size={21}/>:<Calendar size={21}/>}{label}
          </button>)}
        </nav>
        <div className="mt-auto border-t border-line pt-3">
          <button className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 font-semibold hover:bg-elevated"
            onClick={()=>{menu.current?.close();void signOut();}}><LogOut size={20}/>Sign out</button>
        </div>
      </div>
    </dialog>
    {tab!=='Inbox' && <div className="truncate border-b border-line bg-panel px-4 py-2 text-sm font-semibold lg:hidden">{user.email}</div>}
    {failure && <div role="alert" className="p-2 text-sm">{failure} <button className="underline" onClick={refresh}>Refresh</button></div>}
    {background && <Background client={client} ownerId={user.id}/>}
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    {visited && user.email && <div className={tab==='Inbox'?'flex min-h-0 flex-1 flex-col':'hidden'}>
      <MemberInbox searchHost={searchHost} composeHost={composeHost} email={user.email} activeTab={tab==='Inbox'}/>
    </div>}
    {tab==='Inbox' ? null : tab==='Tracker' ? <ApplicationTracker member={store} candidates={[]} onCreateFollowUp={add}/> :
      <RemindersPanel member isConnected reminders={items} onCreate={add}
        onToggle={(id,value)=>save(store.change(id,value))} onDelete={id=>save(store.change(id))}/>}
    </div>
    <nav aria-label="Workspace" className="flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:order-first lg:w-[222px] lg:flex-col lg:gap-1 lg:overflow-auto lg:border-r lg:border-t-0 lg:p-3 xl:w-[260px]">
      <div className="hidden lg:block lg:empty:hidden" ref={setComposeHost}/>

      {tabs.map(label=><button key={label} aria-pressed={tab===label}
        className="m-1 flex min-h-14 flex-1 flex-col items-center justify-center rounded-xl text-xs font-semibold aria-pressed:bg-[var(--accent-soft)] lg:m-0 lg:min-h-12 lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-base lg:hover:bg-elevated"
        onClick={()=>navigate(label)}>{label==='Inbox'?<Mail size={21}/>:label==='Tracker'?<SquareCheck size={21}/>:<Calendar size={21}/>}{label}</button>)}
      <div className="mt-auto hidden border-t border-line px-2 pt-5 lg:block">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Account</p>
        <p className="mt-2 break-all text-sm font-semibold">{user.email}</p>
        {publicSite && <a href="/" className="mt-4 inline-block py-2 text-sm font-medium text-muted hover:underline">← Back to home</a>}
      </div>
    </nav>
    </div>
  </>;
}
