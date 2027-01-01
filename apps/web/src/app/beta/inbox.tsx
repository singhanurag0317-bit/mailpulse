'use client';

import { useEffect, useRef, useState } from 'react';
import type {Draft} from '@/lib/member-compose';
import Script from 'next/script';
import { Mail, RefreshCw, Search, X } from 'lucide-react';
import { authorize, openMailbox, MailboxError, Reconnect, type Mailbox, type Page } from '@/lib/member-gmail';
import { formatRelativeTime } from '@/lib/format';
import { MessageBody } from '@/components/MessageBody';

const filters={All:'',Unread:'is:unread',Starred:'is:starred',Files:'has:attachment'};
type Filter=keyof typeof filters;
const empty:Page={rows:[],next:''};
export function MemberInbox({email,activeTab}:{email:string;activeTab:boolean}) {
  const [draft,setDraft]=useState<Draft>();
  const [notice,setNotice]=useState('');
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [mail,setMail]=useState<Mailbox|null>(null);
  const [page,setPage]=useState(empty);
  const [filter,setFilter]=useState<Filter>('All');
  const [query,setQuery]=useState('');
  const [applied,setApplied]=useState('');
  const [selected,setSelected]=useState<Page['rows'][number]>();
  const [content,setContent]=useState<Awaited<ReturnType<Mailbox['message']>>>();
  const controller=useRef<AbortController|null>(null);
  const epoch=useRef(0);

  function clear(message='') {
    setDraft(undefined);setNotice('');
    epoch.current++;
    controller.current?.abort();
    controller.current=null;
    setContent(undefined);setSelected(undefined);setMail(null);setPage(empty);
    setFilter('All');setQuery('');setApplied('');setError(message);setBusy(false);
  }
  useEffect(()=>{
    const leave=()=>clear();
    window.addEventListener('pagehide',leave);
    return ()=>{window.removeEventListener('pagehide',leave);epoch.current++;controller.current?.abort();};
  },[]);
  useEffect(()=>{
    if(!mail) return;
    const timeout=setTimeout(()=>clear('Gmail session expired. Connect again.'),Math.max(0,mail.expires-Date.now()));
    return ()=>clearTimeout(timeout);
  },[mail]);

  async function run<T>(work:()=>Promise<T>,done:(result:T)=>void) {
    setNotice('');
    const current=++epoch.current;
    setBusy(true);setError('');
    try {
      const result=await work();
      if (current===epoch.current) done(result);
    } catch(e) {
      if (current!==epoch.current) return;
      if (e instanceof Reconnect) clear(e.message);
      else setError(e instanceof MailboxError ? e.message : 'Gmail could not load. Please retry.');
    } finally { if(current===epoch.current) setBusy(false); }
  }
  useEffect(()=>{
    if (draft || !activeTab || filter!=='All' || !mail || selected || busy || query || applied || error) return;
    let active=true,checking=false;
    const check=async()=>{
      if (document.hidden || !navigator.onLine || checking || !active) return;
      checking=true;
      const current=epoch.current;
      try {
        const id=await mail.newest();
        if(active && epoch.current===current && page.rows[0]?.id!==id)
          void run(()=>mail.list('',''),setPage);
      } catch(e) {
        if(active && epoch.current===current){
          if(e instanceof Reconnect)clear(e.message);
          else if(e instanceof MailboxError)setError(e.message);
        }
      } finally {checking=false;}
    };
    const timer=setInterval(check,30000);
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('online',check);};
  },[draft,activeTab,filter,mail,selected,busy,query,applied,error,page]);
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
    void run(()=>mail.change(row.id,action),()=>{
      const updated={...row,starred:action==='star'||(action!=='unstar'&&row.starred),
        unread:action==='unread'||(action!=='read'&&row.unread)};
      const remove=action==='archive'||action==='trash'||(filter==='Unread'&&!updated.unread)||(filter==='Starred'&&!updated.starred);
      setPage(prev=>({...prev,rows:prev.rows.map(r=>r.id===row.id?updated:r).filter(r=>!remove||r.id!==row.id)}));
      setSelected(remove?undefined:updated);
      if(remove)setContent(undefined);
      setNotice(action==='archive'?'Archived in Gmail.':action==='trash'?'Moved to Trash.':'Updated in Gmail.');
    });
  }
  function connect(edit=false) {
    controller.current?.abort();
    const session=new AbortController();
    controller.current=session;
    void run(async()=>{
      const grant=await authorize(email,edit);
      const inbox=await openMailbox(grant,email,session.signal,edit);
      return {inbox,first:edit?page:await inbox.list('','')};
    },({inbox,first})=>{setMail(inbox);setPage(first);});
  }
  function load(cursor='',choice:Filter=filter,term=query) {
    if(!mail||busy) return;
    const search=cursor?applied:term;
    const expression=[filters[choice],search.trim()].filter(Boolean).join(' ');
    void run(()=>mail.list(cursor,expression),next=>{
      setFilter(choice);setApplied(search);
      setPage(cursor?{...next,rows:[...page.rows,...next.rows]}:next);
    });
  }
  return <section aria-label="Gmail inbox" className="min-h-0 flex-1 overflow-auto">
    <Script src="https://accounts.google.com/gsi/client" onReady={()=>setReady(true)}
      onError={()=>setError('Could not load Google. Check your connection and reload.')}/>
    <div className="mx-auto max-w-3xl space-y-3 p-3 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[32px] font-extrabold tracking-tight">Inbox</h1>
        {mail && <button disabled={busy} className="btn-secondary" onClick={()=>{if(!draft||confirm("Discard this draft and disconnect?"))clear();}}>Disconnect</button>}
      </div>
      {mail && <div className="space-y-2 rounded-2xl border border-line bg-panel p-3">
        <p className="break-all text-sm font-semibold">{email}</p>
        {!mail.edit?<><p className="text-sm text-muted">Read only. Optionally allow sending, archiving, starring, read status and Trash for this tab. Background checks stay read only.</p>
          <button disabled={busy} className="btn-secondary" onClick={()=>connect(true)}>Enable sending and organizing</button></>:
          !draft&&<button className="btn-primary" disabled={busy} onClick={()=>{setNotice('');setError('');setDraft({to:'',subject:'',text:''});}}>Compose</button>}
      </div>}
      {notice&&<p role="status">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-line bg-panel p-3 text-sm">{error}</p>}
      {!mail ? <div className="space-y-4 rounded-2xl border border-line bg-panel p-5">
        <Mail size={30}/><h2 className="text-xl font-bold">Read your Gmail inbox</h2>
        <p className="break-all font-medium">{email}</p>
        <p className="text-sm leading-6 text-muted">Allow read-only access for this tab. MailPulse won’t send, mark as read or change messages. Reloading or signing out clears the connection.</p>
        <button onClick={()=>connect()} disabled={busy||!ready} className="btn-primary w-full disabled:opacity-50">{busy?'Connecting…':'Connect Gmail'}</button>
        {busy && <button className="btn-secondary w-full" onClick={()=>clear()}>Cancel</button>}
      </div> : draft ? <form className="space-y-3 rounded-xl border border-line bg-panel p-4" onSubmit={event=>{
        event.preventDefault();
        if(!busy && confirm('Send from '+email+' to '+draft.to+'?')){
          void run(()=>mail.send(draft),()=>{setDraft(undefined);setNotice('Sent via Gmail.');});
        }
      }}>
        <h2 className="text-xl font-bold">{draft.reply?'Reply':'New message'}</h2>
        <input required type="email" aria-label="To" placeholder="To" maxLength={254} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/>
        <input required aria-label="Subject" placeholder="Subject" maxLength={250} readOnly={!!draft.reply} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.subject} onChange={e=>setDraft({...draft,subject:e.target.value})}/>
        <textarea required aria-label="Message" placeholder="Write your message" rows={8} maxLength={100000} className="w-full rounded-xl border border-line bg-transparent p-3" disabled={busy} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/>
        <p className="text-xs text-muted">Text only. Drafts are temporary and clear when this session ends.</p>
        <div className="flex gap-2"><button className="btn-primary" disabled={busy}>Send</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={()=>{if(confirm('Discard this draft?')){setDraft(undefined);setError('');}}}>Discard</button></div>
      </form> : selected && content ? <>
        <button className="btn-secondary" disabled={busy} onClick={()=>{setError('');setSelected(undefined);setContent(undefined);}}>‹ Back</button>
        <h2 className="break-words text-2xl font-bold">{selected.subject}</h2>
        <article className="rounded-xl border border-line bg-panel p-3.5">
          <p className="break-all font-semibold">{selected.from}</p>
          <p className="text-sm text-muted">{formatRelativeTime(selected.time)}</p>
          {mail.edit&&<div className="my-3 flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={()=>setDraft({to:content.to,subject:/^re:/i.test(selected.subject)?selected.subject:'Re: '+selected.subject,text:'',reply:content.reply})}>Reply</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>setDraft({to:'',subject:'Fwd: '+selected.subject,text:'\n\n---------- Forwarded message ----------\nFrom: '+selected.from+'\nSubject: '+selected.subject+'\n\n'+content.bodyText})}>Forward text</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change(selected.starred?'unstar':'star')}>{selected.starred?'Unstar':'Star'}</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change(selected.unread?'read':'unread')}>{selected.unread?'Mark read':'Mark unread'}</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change('archive')}>Archive</button>
            <button className="btn-secondary" disabled={busy} onClick={()=>change('trash')}>Trash</button>
          </div>}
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
      </> : <>
        <form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();load();}}>
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-panel px-3">
            <Search size={18}/><input aria-label="Search inbox" placeholder="Search inbox" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent"/>
            {query && <button type="button" aria-label="Clear search" onClick={()=>{setQuery('');if(applied)load('',filter,'');}} disabled={busy}><X size={18}/></button>}
          </div>
          <button className="btn-secondary flex min-h-11 items-center gap-1" disabled={busy}>{applied===query?<><RefreshCw size={16}/>Refresh</>:'Search'}</button>
        </form>
        <div role="group" aria-label="Inbox filters" className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-panel p-1">
          {(Object.keys(filters) as Filter[]).map(label=><button key={label} type="button" disabled={busy}
            aria-pressed={filter===label} onClick={()=>{if(label!==filter||query!==applied)load('',label);}}
            className="min-h-11 rounded-xl text-xs font-semibold text-muted aria-pressed:bg-ink aria-pressed:text-canvas sm:text-sm">{label}</button>)}
        </div>
        {busy && <p role="status">Loading mail…</p>}
        {!busy && !error && !page.rows.length && <p className="p-6 text-center text-muted">{applied||filter!=='All'?'No matching messages.':'Your inbox is empty.'}</p>}
        {page.rows.map(row=><button key={row.id} disabled={busy} className="mail-card block w-full rounded-2xl border border-line bg-panel p-3.5 text-left hover:border-accent"
          onClick={()=>void run(()=>mail.message(row.id),value=>{setContent(value);setSelected(row);})}>
          <div className="flex items-center gap-2">
            {row.starred&&<span aria-label="Starred">★</span>}
            {row.unread && <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-full bg-accent"/>}
            <span className={'flex-1 truncate '+(row.unread?'font-bold':'font-medium')}>{row.from}</span>
            <time className="text-xs text-muted">{formatRelativeTime(row.time).split(',')[0]}</time>
          </div>
          <p className={'mt-2 line-clamp-2 break-words '+(row.unread?'font-bold':'font-medium')}>{row.subject}</p>
          <p className="truncate text-sm text-muted">{row.snippet}</p>
        </button>)}
        {page.next && <button disabled={busy} className="btn-secondary w-full" onClick={()=>load(page.next)}>Load more mail</button>}
      </>}
    </div>
  </section>;
}
