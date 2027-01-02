'use client';
import Image from 'next/image';
import {Smartphone, Check, Copy, ArrowRight} from 'lucide-react';
import {useEffect,useState} from 'react';

type Prompt=Event & {prompt:()=>Promise<void>};
function useInstallation() {
  const [installed,setInstalled]=useState(false);
  const [desktop,setDesktop]=useState(false);
  const [prompt,setPrompt]=useState<Prompt>();
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{
    if(matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone) {setInstalled(true);return;}
    const iosTablet=navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
    if(!iosTablet&&!/Android|iPhone|iPad|iPod/.test(navigator.userAgent)){setDesktop(true);return;}
    setMobile(true);
    const capture=(e:Event)=>{e.preventDefault();setPrompt(e as Prompt);};
    const installed=()=>{setMobile(false);setInstalled(true);};
    window.addEventListener('beforeinstallprompt',capture);
    window.addEventListener('appinstalled',installed);
    return ()=>{window.removeEventListener('beforeinstallprompt',capture);window.removeEventListener('appinstalled',installed);};
  },[]);
  async function install(){
    if(!prompt)return;
    setPrompt(undefined);
    try {await prompt.prompt();} catch { /* The browser menu remains available. */ }
  }
  return {desktop,mobile,installed,install,prompt};
}

export function Install({signedIn}:{signedIn:boolean}) {
  const {desktop,mobile,prompt,install}=useInstallation();
  if(desktop&&!signedIn)return <p className="border-b border-line bg-panel px-4 py-2 text-center text-sm text-muted">The app is available on mobile. Open this page on your phone to install MailPulse.</p>;
  if(!mobile)return null;
  return <details className="border-b border-line bg-panel px-4 py-2 text-sm">
    <summary className="cursor-pointer font-bold">Install MailPulse on your phone</summary>
    {prompt?<button className="btn-primary my-2" onClick={install}>Install app</button>:
      <p className="py-2">On Android, open the Chrome menu and choose Add to Home screen. On iPhone, use Share in Safari, then Add to Home Screen.</p>}
  </details>;
}

// This public URL contains no account, authorization code or session data.
const setupUrl='https://mailpulse-e3qx.onrender.com/#mobile';
const setupCode='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZoAAAGaAQMAAAAMyBcgAAAABlBMVEX///8AAABVwtN+AAAACXBIWXMAAAPoAAAD6AG1e1JrAAACRElEQVR4nO1aSQ7jMAwj0AfkSf56n9QHFODAWqxsHWAwN4U8JE1j5kAItkQJEARBEARB+B8w8AXGvL+3L8gPgDEv2HLBW6SHCPG22/aNizPta5/1otaJxP5CbBE8GDOWgBcxPi+S8+JRxa9I2/OE4Pxl24kv8G+IhMcKgbnKgidiyZaKhMcJgYkMo9hOJin++/v5RJHQTYhAhszlkgtEeogQBQuefGd5x8+lBZH6CTEyx/ADpkoVRyYkIvEhQtD3j7XgpkDxx1PG8hUJTYXgcrQclY4a09+e01GK1FYI+PrPJSc9PJ7SUYjUVwguwyIN74wgdzvd6jqBIjUWgmlduK21+5DHUhw/192IIqGjELW7hKl5iCV7ebMbGURqKQTtHwsj9yrKCU+L46ZAoUi9hUB1z83jrAiKBkk8ivTqLwR8bGIxLRP1jSU/tGuZiYT+Qoy0voueacixUSYSHiEE12FSh071SjMhueawFAk9hQjkzFXN2njysYqWO2widRRiuM0dh8mpj34evREJ7YWgmxh5mJxKlWyd3vnlFAkdhUC0RC0JTctzN09x8D1FevUXgmVdRJVyjKpVtOxBkfoKUcjaZJ9/ni5XUKRuQjBQSehqgWy/x3UDInUU4m23NZU7ka7F6pret9AhElsKsaWfuXaXHclw2Ygo0iOEGOVorS1mTV/9CqMhErsKwRrgrlkbr2BvJjopEroKgYldjpHFqycftrtcB7ghUlshAjmn7VilyiL9ymGHSOwlhCAIgiAIAv4ZfwD9jRp/mGSG/gAAAABJRU5ErkJggg==';

export function PhoneSetup({workspace,registration}:{workspace:string;registration:boolean}){
  const {mobile,installed,prompt,install}=useInstallation();
  const desktop=!mobile && !installed;
  const [copy,setCopy]=useState<'idle'|'copied'|'manual'>('idle');
  useEffect(()=>{
    // The landing page scrolls inside its own container. Reposition after hydration.
    if(location.hash==='#mobile') document.getElementById('mobile')?.scrollIntoView();
  },[desktop,installed]);
  async function copyLink(){
    try {await navigator.clipboard.writeText(setupUrl);setCopy('copied');}
    catch {setCopy('manual');}
  }
  const account=registration?'Sign in with the same Google account to see your applications and reminders.':'Guest records stay in the browser where you created them.';
  return <>
    <div className="min-w-0">
      <Smartphone size={26} aria-hidden/>
      <h2>App for mobile</h2>
      {desktop ? <>
        <p>Scan the QR code with your phone’s camera to open MailPulse in Chrome or Safari. You can also copy the link and send it to your phone.</p>
        <p>{account}</p>
        <button type="button" onClick={copyLink} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/30 px-5 font-semibold hover:bg-white/10">
          {copy==='copied'?<Check size={17}/>:<Copy size={17}/>}<span aria-live="polite">{copy==='copied'?'Link copied':'Copy phone link'}</span>
        </button>
        {copy==='manual' && <input className="mt-3 block w-full rounded-lg bg-white p-3 text-black" aria-label="Phone link" value={setupUrl} readOnly onFocus={e=>e.target.select()}/>}
      </> : <>
        {!installed && <div className="mt-5 space-y-3">
          <p><strong className="text-white">Android</strong> · In Chrome, tap ⋮ → Add to Home screen → Install or Create shortcut.</p>
          <p><strong className="text-white">iPhone</strong> · In Safari, tap Share → Add to Home Screen → Add.</p>
          {prompt && <button type="button" className="mt-4 rounded-full bg-white px-5 py-3 font-semibold text-black" onClick={install}>Install MailPulse</button>}
        </div>}
        <p>{installed?'MailPulse is installed. ':''}{account}</p>
        {registration && <p>For email, choose Inbox → Connect Gmail on this phone.</p>}
        <a href={workspace} className="inline-flex min-h-11 items-center gap-2 font-semibold">Open workspace on this phone <ArrowRight size={16}/></a>
      </>}
    </div>
    {desktop && <figure className="shrink-0 rounded-3xl border border-white/15 bg-white/5 p-4 text-center">
      <Image unoptimized loading="eager" src={setupCode} alt="Scan to set up MailPulse on your phone" width={205} height={205} className="rounded-xl"/>
      <figcaption className="mt-3 text-sm font-semibold">Scan with your camera</figcaption>
    </figure>}
  </>;
}
