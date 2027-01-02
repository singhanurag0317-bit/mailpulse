'use client';

import { useMemo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {Draft} from '@/lib/member-compose';
import Script from 'next/script';
import { Mail, RefreshCw, Search, X, SquarePen, Layers, ChevronDown, MailOpen } from 'lucide-react';
import { googleCode, type LinkService, accountLimit, combinedPage, authorize, openMailbox, MailboxError, Reconnect, type Mailbox, type Page } from '@/lib/member-gmail';
import { HiringHint } from '@/components/HiringHint';
import { extractEvents, applicationCandidate, type ApplicationCandidate, scoreEmail, type PriorityRule } from '@mailpulse/shared';
import { categoryMeta, formatRelativeTime } from '@/lib/format';
import { MessageBody } from '@/components/MessageBody';

const filters={All:'',Unread:'is:unread',Starred:'is:starred',Files:'has:attachment'};
type Filter=keyof typeof filters;
const empty:Page={rows:[],next:''};
export function MemberInbox({links,email,activeTab,composeHost,searchHost,view="Inbox",rules,onCounts,onCandidates,snoozes={},onSnooze,onReminder}:{
  links?:LinkService;snoozes?:Record<string,string>;onSnooze?:(id:string,hours:number)=>Promise<boolean>;
  onReminder?:(item:{title:string;dueAt:string})=>Promise<boolean>;
  onCandidates?:(c:ApplicationCandidate[])=>void;view?:string;rules?:PriorityRule[];onCounts?:(counts:Record<string,number>)=>void;composeHost?:HTMLDivElement|null;searchHost?:HTMLDivElement|null;email:string;activeTab:boolean}) {
  const [wide,setWide]=useState(false);
  useEffect(()=>{
    const viewport=matchMedia('(min-width:1024px)');
    const resize=()=>setWide(viewport.matches);
    resize();
    viewport.addEventListener('change',resize);
    return ()=>viewport.removeEventListener('change',resize);
  },[]);
  const [draft,setDraft]=useState<Draft>();
  const [notice,setNotice]=useState('');
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [accounts,setAccounts]=useState<Mailbox[]>([]);
  const [checking,setChecking]=useState(!!links);
  const [persistent,setPersistent]=useState(false);
  const [temporary,setTemporary]=useState(false);
  const [missing,setMissing]=useState<string[]>([]);
  const [scope,setScope]=useState('');
  const picker=useRef<HTMLDetailsElement>(null);
  const sessions=useRef(new Map<string,AbortController>());
  const visible=useMemo(()=>scope?accounts.filter(a=>a.email===scope):accounts,[scope,accounts]);
  const [page,setPage]=useState(empty);
  const [filter,setFilter]=useState<Filter>('All');
  const [query,setQuery]=useState('');
  const [applied,setApplied]=useState('');
  const [selected,setSelected]=useState<Page['rows'][number]>();
  const [content,setContent]=useState<Awaited<ReturnType<Mailbox['message']>>>();
  const mail=selected?accounts.find(a=>a.email===selected.account):visible[0];
  const controller=useRef<AbortController|null>(null);
  const epoch=useRef(0);

  const folder=view==='Snoozed'||view==='Archived'||view==='Starred'?view:'Inbox';
  const previous=useRef(view);
  const events=useMemo(()=>selected&&content?extractEvents({subject:selected.subject,text:content.bodyText.slice(0,20000),referenceDateIso:selected.time}):[],[content,selected]);
  const scored=useMemo(()=>page.rows.filter(row=>{
    if(folder==='Inbox')return !snoozes[row.id];
    if(folder!=='Snoozed')return true;
    return !!snoozes[row.id]&&(filter!=='Unread'||row.unread)&&(filter!=='Starred'||row.starred)&&(filter!=='Files'||row.hasAttachments)&&
      [row.subject,row.from,row.snippet,row.bodyText].join(' ').toLowerCase().includes(applied.toLowerCase());
  }).map(row=>({...row,priority:scoreEmail({
    ...row,isStarred:row.starred,isGmailImportant:row.labels.includes('IMPORTANT')
  },rules)})),[page,rules,snoozes,folder,filter,applied]);
  useEffect(()=>{
    onCandidates?.(page.rows.flatMap(r=>applicationCandidate(r.id,r.subject,r.snippet)??[]));
  },[page,onCandidates]);
  const groups=useMemo(()=>({
    Important:scored.filter(r=>r.priority.tier!=='NORMAL').sort((a,b)=>b.priority.score-a.priority.score||b.time.localeCompare(a.time)),
    'Jobs & Interviews':scored.filter(r=>['JOB','INTERVIEW'].includes(r.priority.category)),
    'Work & Clients':scored.filter(r=>['WORK','CLIENT'].includes(r.priority.category))
  }),[scored]);
  const rows=groups[view as keyof typeof groups]??scored;
  const currentPriority=scored.find(r=>r.id===selected?.id)?.priority;
  useEffect(()=>{
    onCounts?.(folder==='Inbox'&&mail&&!applied&&filter==='All'?{
      Inbox:scored.length,Important:groups.Important.length,'Jobs & Interviews':groups['Jobs & Interviews'].length,
      'Work & Clients':groups['Work & Clients'].length
    }:{});
  },[groups,folder,mail,applied,filter,onCounts,scored]);
  useEffect(()=>{
    if(previous.current===view||busy||draft)return;
    const old=previous.current;
    previous.current=view;
    setSelected(undefined);setContent(undefined);setQuery('');setNotice('');
    if(mail&&(folder!=='Inbox'||old==='Snoozed'||old==='Archived'||old==='Starred'||filter!=='All'||applied)){
      setPage(empty);load('','All','');
    }
  },[view,busy,draft,mail,filter,applied,folder]);
  // Check additional pages for priority views without flooding the Gmail API.
  useEffect(()=>{
    if(!activeTab||folder!=='Inbox'||view==='Inbox'||busy||draft||selected||error||!page.next||
      page.rows.length>=60||rows.length>=12||query!==applied)return;
    const timer=setTimeout(()=>load(page.next),750);
    return ()=>clearTimeout(timer);
  },[activeTab,folder,view,busy,draft,selected,error,page,rows,query,applied]);
  function defer(hours:number){
    if(!selected||!onSnooze||busy)return;
    void run(()=>onSnooze(selected.id,hours),ok=>{
      if(!ok){setError('Could not update snooze. Please retry.');return;}
      setNotice(hours?'Snoozed in MailPulse.':'Returned to your MailPulse inbox.');
      setSelected(undefined);setContent(undefined);
    });
  }
  function clear(message='') {
    setDraft(undefined);setNotice('');
    epoch.current++;
    controller.current?.abort();
    controller.current=null;
    sessions.current.forEach(c=>c.abort());sessions.current.clear();setAccounts([]);setScope('');
    setContent(undefined);setSelected(undefined);setPage(empty);
    setFilter('All');setQuery('');setApplied('');setError(message);setBusy(false);
  }
  useEffect(()=>{
    const leave=()=>clear();
    const resume=(e:PageTransitionEvent)=>{if(e.persisted)location.reload();};
    window.addEventListener('pageshow',resume);
    window.addEventListener('pagehide',leave);
    return ()=>{window.removeEventListener('pageshow',resume);window.removeEventListener('pagehide',leave);epoch.current++;controller.current?.abort();sessions.current.forEach(c=>c.abort());sessions.current.clear();};
  },[]);
  useEffect(()=>{
    let active=true;
    if(!links)return;
    const restored=new Map<string,AbortController>();
    void (async()=>{
      try{
        const state=await links('list');
        if(!active)return;
        setPersistent(!!state.enabled);
        if(!state.enabled)return;
        const saved=(state.accounts||[]).slice(0,accountLimit);
        const result=await Promise.allSettled(saved.map(async address=>{
          const c=new AbortController();restored.set(address,c);
          const renew=()=>links('refresh',address);
          const grant=await renew();
          if(!active)throw new Error();
          return openMailbox(grant,address,c.signal,true,email,renew);
        }));
        if(!active)return;
        const connected:Mailbox[]=[],failed:string[]=[];
        result.forEach((r,i)=>{
          if(r.status==='fulfilled'){
            connected.push(r.value);
            sessions.current.set(r.value.email,restored.get(saved[i])!);
          }else failed.push(saved[i]);
        });
        setMissing(failed);
        if(connected.length)switchTo(connected,'');
      }catch{if(active)setNotice('Could not restore Gmail. Reload to retry or connect temporarily.');}
      finally{if(active)setChecking(false);}
    })();
    return ()=>{active=false;restored.forEach(c=>c.abort());};
  },[links,email]);
  useEffect(()=>{
    const temporaryAccounts=accounts.filter(a=>!a.remembered);
    if(!temporaryAccounts.length)return;
    const timeout=setTimeout(()=>{
      const expired=temporaryAccounts.filter(a=>a.expires<=Date.now());
      if(!expired.length)return;
      const keep=accounts.filter(a=>!expired.includes(a));
      expired.forEach(a=>{sessions.current.get(a.email)?.abort();sessions.current.delete(a.email);});
      if(!keep.length){clear('Gmail session expired. Connect again.');return;}
      setAccounts(keep);
      if(!keep.some(a=>a.email===scope))setScope('');
      if(expired.includes(mail!)){setDraft(undefined);setSelected(undefined);setContent(undefined);}
      setPage(prev=>({...prev,rows:prev.rows.filter(r=>keep.some(a=>a.email===r.account))}));
      setNotice('Reconnect expired Gmail accounts: '+expired.map(a=>a.email).join(', '));
    },Math.max(0,Math.min(...temporaryAccounts.map(a=>a.expires))-Date.now()+30));
    return ()=>clearTimeout(timeout);
  },[accounts,scope,mail]);

  async function run<T>(work:()=>Promise<T>,done:(result:T)=>void) {
    setNotice('');
    const current=++epoch.current;
    setBusy(true);setError('');
    try {
      const result=await work();
      if (current===epoch.current) done(result);
    } catch(e) {
      if (current!==epoch.current) return;
      if (e instanceof Reconnect && !accounts.length) clear(e.message);
      else setError(e instanceof MailboxError ? e.message : 'Gmail could not load. Please retry.');
    } finally { if(current===epoch.current) setBusy(false); }
  }
  useEffect(()=>{
    if (folder!=='Inbox' || draft || !activeTab || filter!=='All' || !mail || selected || busy || query || applied || error) return;
    let active=true,checking=false;
    const check=async()=>{
      if (document.hidden || !navigator.onLine || checking || !active) return;
      checking=true;
      const current=epoch.current;
      try {
        const heads=await Promise.allSettled(visible.map(a=>a.newest()));
        if(active && epoch.current===current && heads.some((h,i)=>h.status==='fulfilled'&&
          page.rows.find(r=>r.account===visible[i].email)?.gmailId!==h.value))
          void run(()=>combinedPage(visible,'','','Inbox',[]),setPage);
      } catch(e) {
        if(active && epoch.current===current){
          if(e instanceof Reconnect)setError(e.message);
          else if(e instanceof MailboxError)setError(e.message);
        }
      } finally {checking=false;}
    };
    const timer=setInterval(check,30000);
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('online',check);};
  },[visible,folder,draft,activeTab,filter,mail,selected,busy,query,applied,error,page]);
  function saveFile(file:Awaited<ReturnType<Mailbox['message']>>['files'][number]){
    if(busy || !activeTab)return;
    void run(file.download,blob=>{
      const link=document.createElement('a');
      const url=URL.createObjectURL(blob);
      link.href=url;
      link.download=file.name;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    });
  }
  function change(action:Parameters<Mailbox['change']>[1]){
    if(!mail?.edit||!selected||busy)return;
    if(action==='trash'&&!window.confirm('Move this message to Gmail Trash?'))return;
    const row=selected;
    void run(()=>mail.change(row.gmailId,action),()=>{
      const updated={...row,starred:action==='star'||(action!=='unstar'&&row.starred),
        unread:action==='unread'||(action!=='read'&&row.unread)};
      const remove=action==='restore'||(view==='Starred'&&!updated.starred)||action==='archive'||action==='trash'||(filter==='Unread'&&!updated.unread)||(filter==='Starred'&&!updated.starred);
      setPage(prev=>({...prev,rows:prev.rows.map(r=>r.id===row.id?updated:r).filter(r=>!remove||r.id!==row.id)}));
      setSelected(remove?undefined:updated);
      if(remove)setContent(undefined);
      setNotice(action==='restore'?'Moved to Inbox.':action==='archive'?'Archived in Gmail.':action==='trash'?'Moved to Trash.':'Updated in Gmail.');
    });
  }
  function switchTo(next:Mailbox[],address:string) {
    if(picker.current)picker.current.open=false;
    setSelected(undefined);setContent(undefined);setQuery('');setApplied('');setFilter('All');
    setScope(address);setAccounts(next);setPage(empty);
    if(!next.length){clear();return;}
    const targets=address?next.filter(a=>a.email===address):next;
    void run(()=>combinedPage(targets,'','',folder,Object.keys(snoozes)),setPage);
  }
  function disconnect(address:string){
    const remove=()=>{
      sessions.current.get(address)?.abort();sessions.current.delete(address);
      setMissing(prev=>prev.filter(a=>a!==address));
      switchTo(accounts.filter(a=>a.email!==address),scope===address?'':scope);
    };
    if(links&&(missing.includes(address)||accounts.some(a=>a.email===address&&a.remembered)))
      void run(()=>links('remove',address),remove);
    else remove();
  }
  function connect(upgrade=false,additional=false,readOnly=false,retry=''){
    if(busy||draft||checking||(!retry&&!upgrade&&accounts.length+missing.length>=accountLimit))return;
    const expected=retry||(upgrade?mail?.email:additional?'':email);
    if(expected===undefined)return;
    const session=new AbortController();
    controller.current=session;
    void run(async()=>{
      const save=links&&persistent&&(!temporary||!!retry)&&!readOnly;
      const grant=save?await links!('link',expected,await googleCode(expected)):await authorize(expected,!readOnly);
      if(session.signal.aborted)throw new MailboxError('Cancelled.');
      const address=save&&'email' in grant?String(grant.email):expected;
      const inbox=await openMailbox(grant,address,session.signal,!readOnly,email,save?()=>links!('refresh',address):undefined);
      if(!upgrade&&!retry&&!save&&accounts.some(a=>a.email===inbox.email))throw new MailboxError(inbox.email+' is already connected. Choose a different account.');
      return inbox;
    },inbox=>{
      controller.current=null;
      sessions.current.get(inbox.email)?.abort();
      sessions.current.set(inbox.email,session);
      setMissing(prev=>prev.filter(a=>a!==inbox.email));
      if(upgrade){
        setAccounts(prev=>prev.map(a=>a.email===inbox.email?inbox:a));
        return;
      }
      switchTo([...accounts.filter(a=>a.email!==inbox.email),inbox],'');
    });
  }
  function load(cursor='',choice:Filter=filter,term=query) {
    if(!mail||busy||draft) return;
    const search=cursor?applied:term;
    const expression=[filters[choice],search.trim()].filter(Boolean).join(' ');
    void run(()=>combinedPage(visible,cursor,expression,folder,Object.keys(snoozes)),next=>{
      if(!cursor){setSelected(undefined);setContent(undefined);}
      setFilter(choice);setApplied(search);
      setPage(cursor?{...next,rows:[...new Map([...page.rows,...next.rows].map(r=>[r.id,r])).values()].sort((a,b)=>b.time.localeCompare(a.time))}:next);
    });
  }
  const sender=(from:string)=>from.replace(/\s*<[^>]+>\s*$/, '').replace(/^"|"$/g,'').trim() || from;
  const search=(
        <form className="flex items-center gap-2 text-ink" onSubmit={e=>{e.preventDefault();load();}}>
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-panel px-3">
            <Search size={18}/><input aria-label="Search inbox" placeholder="Search inbox" value={query} disabled={!!draft} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent"/>
            {query && <button type="button" aria-label="Clear search" onClick={()=>{setQuery('');if(applied)load('',filter,'');}} disabled={busy||!!draft}><X size={18}/></button>}
          </div>
          <button className="btn-secondary flex min-h-11 items-center gap-1" disabled={busy||!!draft}>{applied===query?<><RefreshCw size={16}/>Refresh</>:'Search'}</button>
        </form>
  );
  const compose=mail?.edit && !draft && <button className="btn-primary flex items-center justify-center gap-2 px-4 py-2 lg:mb-3 lg:w-full" disabled={busy} onClick={()=>{setNotice('');setError('');setDraft({to:'',subject:'',text:''});}}><SquarePen size={18}/>Compose</button>;
  const reading=!!draft || !!(selected && content);
  return <section aria-label="Gmail inbox" className="flex min-h-0 min-w-0 flex-1 flex-col">
    <Script src="https://accounts.google.com/gsi/client" onReady={()=>setReady(true)}
      onError={()=>setError('Could not load Google. Check your connection and reload.')}/>
    {activeTab && wide && composeHost && compose && createPortal(compose,composeHost)}
    {activeTab && wide && searchHost && mail && createPortal(search,searchHost)}
    {notice&&<p className="bg-panel px-4 py-2 text-sm" role="status">{notice}</p>}
    {error && <p role="alert" className="border-b border-line bg-panel p-3 text-sm">{error}</p>}
    {page.warnings?.map(w=><div role="alert" className="break-words p-2 text-sm" key={w}>{w}</div>)}
    {missing.map(address=><div className="flex flex-wrap items-center gap-2 p-2 text-sm" key={address}>
      <span className="break-all">{address}</span>
      <button disabled={busy} className="btn-secondary" onClick={()=>connect(false,false,false,address)}>Reconnect</button>
      <button disabled={busy} className="btn-secondary" onClick={()=>{if(confirm('Forget '+address+'?'))disconnect(address);}}>Forget</button>
    </div>)}
    {checking?<p role="status" className="m-auto text-muted">Opening your mailboxes…</p>:!mail ? <div className="flex min-h-0 flex-1 overflow-auto p-4"><div className="m-auto w-full max-w-md space-y-4 rounded-2xl border border-line bg-panel p-5">
        <Mail size={30}/><h2 className="text-xl font-bold">Connect your Gmail</h2>
        <p className="break-all font-medium">{email}</p>
        <p className="text-sm leading-6 text-muted">Connect up to six Gmail accounts. Allow reading, sending and organizing together. MailPulse only sends when you confirm.</p>
        {persistent?<label className="flex gap-2 text-sm"><input type="checkbox" checked={!temporary} onChange={e=>setTemporary(!e.target.checked)}/>Remember connected accounts with encrypted access until disconnected</label>:<p className="text-sm text-muted">Temporary access only. Saved connections are unavailable.</p>}
        <p className="sr-only">Google authorization required.</p>
        <button onClick={()=>connect()} disabled={busy||!ready} className="btn-primary w-full disabled:opacity-50">{busy?'Connecting…':'Connect Gmail'}</button>
        <button className="btn-secondary w-full" disabled={busy||!ready} onClick={()=>connect(false,false,true)}>Read only for this tab</button>
        {busy && <button className="btn-secondary w-full"  onClick={()=>clear()}>Cancel</button>}
      </div></div> :
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className={(reading?'hidden lg:flex':'flex')+' min-w-0 w-full shrink-0 flex-col gap-3 overflow-y-auto border-line bg-canvas lg:w-[370px] lg:border-r xl:w-[440px]'}>
        <div className="shrink-0 space-y-3 px-4 pt-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[32px] font-extrabold leading-tight tracking-tight">{view}</h1>
            {(!wide||!composeHost) && compose}
          </div>
          <details ref={picker} className="group">
            <summary className="mailbox-banner flex cursor-pointer list-none items-center gap-3 p-3">
              <Layers size={23} className="shrink-0"/>
              <span className="min-w-0 flex-1"><strong className="block truncate" title={scope||mail.email}>{!scope&&accounts.length>1?'All accounts · '+accounts.length:mail.email}</strong>
                <span className="text-xs">{accounts.length} of {accountLimit} · Switch or add account</span></span>
              <ChevronDown size={18} className="shrink-0 group-open:rotate-180"/>
            </summary>
            <div className="mt-2 space-y-2 rounded-xl border border-line bg-panel p-3">
              {accounts.length>1&&<button disabled={busy||!!draft} className="nav-item min-h-11 w-full rounded-xl px-3 text-left font-semibold" aria-pressed={!scope} onClick={()=>switchTo(accounts,'')}>All accounts · {accounts.length}</button>}
              {accounts.map(a=><div key={a.email} className="flex items-center gap-1">
                <button disabled={busy||!!draft} className="nav-item min-w-0 flex-1 rounded-xl p-2 text-left" aria-pressed={scope===a.email} onClick={()=>switchTo(accounts,a.email)}>
                  <span className="block break-all text-sm font-semibold">{a.email}</span>
                  <span className="text-xs text-muted">{a.remembered?'Connected · Remembered':a.edit?'Connected · Temporary':'Read only'}</span>
                </button>
                <button disabled={busy||!!draft} className="icon-button h-11 w-11 shrink-0" aria-label={'Disconnect '+a.email} title="Disconnect" onClick={()=>{if(confirm('Disconnect '+a.email+' from MailPulse? This removes saved access.'))disconnect(a.email);}}><X size={17}/></button>
              </div>)}
              <p className="text-xs text-muted">{persistent&&!temporary?'New accounts will be remembered. Disconnect to remove saved access.':'Temporary connections expire when this tab closes or Google access expires.'}</p>
            </div>
          </details>
          <button className="btn-secondary min-h-11 w-full" disabled={!ready||busy||!!draft||accounts.length+missing.length>=accountLimit} onClick={()=>connect(false,true)}>{accounts.length+missing.length>=accountLimit?'6 accounts linked':'+ Add account'}</button>
          {accounts.length>1&&<p className="break-all text-xs text-muted">Sending account · {mail.email}</p>}
          {persistent&&!mail.remembered&&mail.edit&&<button className="btn-secondary" disabled={busy||!!draft} onClick={()=>connect(false,false,false,mail.email)}>Remember {mail.email}</button>}
          {!mail.edit && <button disabled={busy} className="btn-secondary w-full" onClick={()=>connect(true)}>Enable sending and organizing</button>}
          {(!wide||!searchHost) && search}
        </div>
        <div role="group" aria-label="Inbox filters" className="grid shrink-0 grid-cols-4 border-b border-line">
          {(Object.keys(filters) as Filter[]).map(label=><button key={label} type="button" disabled={busy||!!draft}
            aria-pressed={filter===label} onClick={()=>{if(label!==filter||query!==applied)load('',label);}}
            className="min-h-11 border-b-2 border-transparent text-xs font-semibold text-muted aria-pressed:border-accent aria-pressed:text-ink sm:text-sm">{label}</button>)}
        </div>
        <div className="min-h-[135px] flex-1 space-y-2.5 overflow-y-auto px-3 pb-4">
        {busy && <p role="status">Loading mail…</p>}
        {!busy && !error && !rows.length && <p className="p-6 text-center text-muted">{page.next?'No matches yet. Load older mail to check more.':view!=='Inbox'||applied||filter!=='All'?'No matching messages.':'Your inbox is empty.'}</p>}
        {rows.map(row=><button key={row.id} aria-pressed={selected?.id===row.id} disabled={busy||!!draft} className="mail-card block w-full rounded-2xl border border-line bg-panel p-3.5 text-left hover:border-accent aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent"
          onClick={()=>void run(()=>accounts.find(a=>a.email===row.account)!.message(row.gmailId),value=>{setContent(value);setSelected(row);})}>
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="relative grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-elevated font-bold">
              {sender(row.from).slice(0,1).toUpperCase()}
              {row.unread && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-panel bg-accent"/>}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {row.unread && <span className="sr-only">Unread</span>}
                <span title={row.from} className={'flex-1 truncate '+(row.unread?'font-bold':'font-medium')}>{sender(row.from)}</span>
                {row.starred&&<span aria-label="Starred">★</span>}
                <time className="text-xs text-muted">{formatRelativeTime(row.time).split(',')[0]}</time>
              </div>
              <p className="truncate text-[13px] font-medium text-muted">{row.account}</p>
            </div>
          </div>
          <p className={'mt-2 line-clamp-2 break-words '+(row.unread?'font-bold':'font-medium')}>{row.subject}</p>
          <p className="truncate text-sm text-muted">{row.snippet}</p>
          {snoozes[row.id]&&<p className="text-sm font-semibold">Until {new Date(snoozes[row.id]).toLocaleString()}</p>}
          {(row.priority.tier!=='NORMAL'||row.priority.category!=='GENERAL')&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            {row.priority.tier!=='NORMAL'&&<span className="rounded-md bg-ink px-2 py-1 text-canvas">Important · {row.priority.tier}</span>}
            {row.priority.category!=='GENERAL'&&<span className="rounded-md border border-line bg-elevated px-2 py-1">{categoryMeta(row.priority.category).label}</span>}
          </div>}
        </button>)}
        {page.next && <button disabled={busy||!!draft} className="btn-secondary w-full" onClick={()=>load(page.next)}>Load more mail</button>}
        </div>
      </div>
      <div key={draft?'draft':selected?.id||'empty'} className={(reading?'block':'hidden lg:flex')+' min-w-0 flex-1 space-y-4 overflow-y-auto bg-canvas p-4 xl:p-7 [&_.btn-primary]:px-4'}>
        {!wide && reading && !mail.edit && <button disabled={busy} className="btn-secondary" onClick={()=>connect(true)}>Enable sending and organizing</button>}
        {draft ? <form className="space-y-3 rounded-xl border border-line bg-panel p-4" onSubmit={event=>{
        event.preventDefault();
        if(!busy && confirm('Send from '+mail.email+' to '+draft.to+'?')){
          void run(()=>mail.send(draft),()=>{setDraft(undefined);setNotice('Sent via Gmail.');});
        }
      }}>
        <h2 className="text-xl font-bold">{draft.reply?'Reply':'New message'}</h2>
        <p className="break-all text-sm">From · {mail.email}</p>
        <input required type="email" aria-label="To" placeholder="To" maxLength={254} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/>
        <input required aria-label="Subject" placeholder="Subject" maxLength={250} readOnly={!!draft.reply} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.subject} onChange={e=>setDraft({...draft,subject:e.target.value})}/>
        <textarea required aria-label="Message" placeholder="Write your message" rows={8} maxLength={100000} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/>
        <p className="text-xs text-muted">Text only. Drafts are temporary and clear when this session ends.</p>
        <div className="flex gap-2"><button className="btn-primary" disabled={busy}>Send</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={()=>{if(confirm('Discard this draft?')){setDraft(undefined);setError('');}}}>Discard</button></div>
      </form> : selected && content ? <>
        <div className="flex items-center justify-between gap-2">
          <button className="btn-secondary" disabled={busy} onClick={()=>{setError('');setSelected(undefined);setContent(undefined);}}>‹ Back</button>
          {!wide && compose}
        </div>
        <p className="break-all text-sm font-semibold">Mailbox · {selected.account}</p>
        <h2 className="break-words text-2xl font-bold">{selected.subject}</h2>
        {currentPriority&&<p className="break-words text-sm text-muted">
          <strong className="text-ink">{currentPriority.tier==='NORMAL'?'Regular':currentPriority.tier+' · Important'}</strong> · {currentPriority.score}/100 · {currentPriority.reasons.join(' · ')}
        </p>}
        <article className="rounded-xl border border-line bg-panel p-3.5">
          <p className="break-all font-semibold">{selected.from}</p>
          <p className="text-sm text-muted">{formatRelativeTime(selected.time)}</p>
          {mail.edit&&<div className="my-3 flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={()=>setDraft({to:content.to,subject:/^re:/i.test(selected.subject)?selected.subject:'Re: '+selected.subject,text:'',reply:content.reply})}>Reply</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>setDraft({to:'',subject:'Fwd: '+selected.subject,text:'\n\n---------- Forwarded message ----------\nFrom: '+selected.from+'\nSubject: '+selected.subject+'\n\n'+content.bodyText})}>Forward text</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change(selected.starred?'unstar':'star')}>{selected.starred?'Unstar':'Star'}</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change(selected.unread?'read':'unread')}>{selected.unread?'Mark read':'Mark unread'}</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change(folder==='Archived'?'restore':'archive')}>{folder==='Archived'?'Move to inbox':'Archive'}</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change('trash')}>Trash</button>
          </div>}
          <HiringHint subject={selected.subject} snippet={selected.snippet}/>
          {onSnooze&&folder==='Inbox'&&<details className="my-3">
            <summary className="cursor-pointer py-2 text-sm font-semibold">Snooze in MailPulse</summary>
            <div className="flex flex-wrap gap-2">{[3,24,72,168].map((hours,i)=>
              <button className="btn-secondary" key={hours} disabled={busy} onClick={()=>defer(hours)}>{['In 3 hours','In 1 day','In 3 days','Next week'][i]}</button>)}</div>
          </details>}
          {folder==='Snoozed'&&<button className="btn-secondary" disabled={busy} onClick={()=>defer(0)}>Unsnooze</button>}
          {events.length>0&&<details className="my-3">
            <summary className="cursor-pointer py-2 font-semibold">Dates in this email ({events.length})</summary>
            {events.map((ev,i)=><div key={i} className="space-y-2 rounded-xl bg-elevated p-3">
              <p className="text-sm">{ev.displayLabel}</p>
              <div className="flex flex-wrap gap-2">
              {onReminder&&<button disabled={busy} className="btn-secondary" onClick={()=>{
                const when=new Date(ev.dateIso+(ev.hasTime?'':'T09:00:00'));
                if(!window.confirm('Save reminder for '+when.toLocaleString()+' (your local time)?'))return;
                void run(()=>onReminder({title:ev.title,dueAt:when.toISOString()}),ok=>{if(ok)setNotice('Reminder saved.');});
              }}>Remind</button>}
              <a href={ev.calendarUrl} className="btn-primary" target="_blank" rel="noopener noreferrer">Add to Calendar</a>
              </div>
            </div>)}
          </details>}
          <MessageBody message={content}/>
          {content.files.length>0 && <section aria-label="Attachments" className="mt-4 space-y-2 border-t border-line pt-3">
            <h3 className="text-sm font-semibold">Attachments · {content.files.length}</h3>
            {content.files.map((file,i)=><div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-panel p-2">
              <span className="min-w-0 flex-1 break-all text-sm"><bdi>{file.name}</bdi>
                {file.size!==undefined && <span className="block text-xs text-muted">{Math.ceil(file.size/1024).toLocaleString()} KB</span>}
              </span>
              {file.tooLarge?<span className="text-xs text-muted">Over 10 MB · Use Gmail</span>:
                <button className="btn-secondary" aria-label={'Download '+file.name} disabled={busy} onClick={()=>saveFile(file)}>Download</button>}
            </div>)}
          </section>}
        </article>
      </> : <div className="m-auto text-center">
          <MailOpen size={42} strokeWidth={1.4} className="mx-auto mb-4 text-muted"/>
          <h2 className="text-xl font-bold">Select a message</h2>
          <p className="mt-1 text-sm text-muted">Choose an email from your inbox to read it here.</p>
        </div>}
      </div>
    </div>}
  </section>;
}
