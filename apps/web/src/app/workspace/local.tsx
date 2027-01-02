'use client';
import {Calendar,Mail,SquareCheck} from 'lucide-react';
import {useEffect,useState} from 'react';
import {extractEvents,hiringHint,type ReminderItem} from '@mailpulse/shared';
import {deviceStore as store} from '@/lib/device-store';
import {ApplicationTracker} from '@/components/ApplicationTracker';
import {RemindersPanel} from '@/components/RemindersPanel';
import {WorkspaceHeader} from '@/components/WorkspaceHeader';
import {Install} from '../beta/install';

function Review(){
  const [text,setText]=useState('');
  const [result,setResult]=useState<{hint:ReturnType<typeof hiringHint>,events:ReturnType<typeof extractEvents>}>();
  return <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8">
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">Review an email</h1>
      <p className="text-sm text-muted">Paste a job update to find hiring signals and dates. Your browser processes the text here and clears it when you leave this tab.</p>
      <textarea className="w-full rounded-2xl border border-line bg-panel p-4" aria-label="Email text" rows={7} placeholder="Paste the email text here" value={text} maxLength={12000} onChange={e=>{setText(e.target.value);setResult(undefined);}}/>
      <div className="flex gap-2"><button className="btn-primary" disabled={!text.trim()} onClick={()=>setResult({hint:hiringHint('',text),events:extractEvents({subject:'',text})})}>Find next steps</button>
      <button className="btn-secondary" onClick={()=>{setText('');setResult(undefined);}}>Clear</button></div>
      {result&&<section role="status" className="space-y-2 rounded-2xl border border-line bg-panel p-4">
        <h2 className="text-xl font-bold">{result.hint?.stage||'No clear hiring signal'}</h2>
        <p>{result.hint?.action||'Check the original email for any actions.'}</p>
        {result.events.map((item,i)=><p key={i}>{item.displayLabel}</p>)}
        <p className="text-sm text-muted">Verify dates and time zones before adding a reminder.</p>
      </section>}
    </div>
  </main>;
}

export function Local(){
  const [tab,setTab]=useState('Tracker');
  const [items,setItems]=useState<ReminderItem[]>([]);
  const [error,setError]=useState('');
  async function save(change?:Promise<void>){
    try{await change;setItems(await store.reminders());setError('');return true;}
    catch{setError('Could not access device storage. Allow site storage and try again.');return false;}
  }
  useEffect(()=>{void save();},[tab]);
  const add=(item:{title:string;dueAt:string})=>save(store.add(item));
  return <div className="mail-workspace flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
    <WorkspaceHeader actions={<a className="btn-secondary hidden lg:inline-flex" href="/">Home</a>}/>
    <Install signedIn={false}/>
    <details className="border-b border-line bg-panel px-4 py-2 text-sm">
      <summary className="cursor-pointer font-semibold">Saved on this browser only</summary>
      <p className="my-2 text-muted">Anyone using this browser profile can see saved records. Clearing site data removes them. Reminders appear here only. Gmail sync and phone alerts are unavailable.</p>
      <a href="/privacy" className="underline">Privacy policy</a>
    </details>
    {error&&<p role="alert" className="p-3">{error}</p>}
    {tab==='Tracker'?<ApplicationTracker member={store} candidates={[]} onCreateFollowUp={add}/>:tab==='Review'?<Review/>:
      <RemindersPanel member isConnected reminders={items} onCreate={add}
      onToggle={(id,value)=>save(store.change(id,value))} onDelete={id=>save(store.change(id))}/>}
    <nav aria-label="Workspace" className="flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
      {['Review','Tracker','Reminders'].map(label=><button key={label} aria-pressed={tab===label}
        className="m-1 flex min-h-14 flex-1 flex-col items-center justify-center rounded-xl text-xs font-semibold aria-pressed:bg-[var(--accent-soft)]"
        onClick={()=>setTab(label)}>{label==='Review'?<Mail size={21}/>:label==='Tracker'?<SquareCheck size={21}/>:<Calendar size={21}/>}{label}</button>)}
    </nav>
  </div>;
}
