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
const setupUrl='https://mailpulse-preview.onrender.com/#mobile';
const setupCode='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZoAAAGaAQAAAAAefbjOAAADFElEQVR4nO2cQW7bMBBF31QCvKQAHyBHoW/WM/UG0lFygALiMgCF3wVJWXYXRdFASuXRyrD1kBHyPfwzHNrEX1/Tt79nwCGHHHLIIYccOidk9eoBFmMawGxYzG7JDFK74XZIeA7tD0VJ0gxAJ7slM410Yho62Y1OkqRHaL/wHNofSjUBVDEECVIPhFxuaBnkmPAc2g3qn9+Y3nJPfDeIAuKPPn/OX3Lo/4B+UwR0sjjmXqRr1vT2YSIdFZ5Du0NNEUFAAuIIkAaMkDG4FPew7WR98Wdy6BOgyczMBqjugU7E9x7iDHZjKaXGUeE5tHeO2CaA8GHAUtYKTUNHzSBHhOfQ7hClqowzAJ00BkkjAKFWpPeytFzjF38mh/4Fov6TgwQhIyk/qCTkooiikuiKODvUFEEn4tyJmgoy0tzVD4qtmNebv/gzOfQZUMhoDBmiPgzSRXYrjqKlh2k4MDyHdoPq114lPVCKi9bU7tRUkmlriueIk0MPq4YyxVkWKxlU37vbS/cRp4e2LjLOnZqL3L5i4y1cEWeHtjmi1hW1BL2vFdB8pyvi/FDzEWWru4mhvsrU+qOYCclXjfNDDztdYcYIS0/8ccXqh4uJ1KPJurYL+sWfyaF/gZ5rjeoeQqb1LKuF8H7Ei0DrqtHKjJFtX2o7OeVd7JeAHpwlLVHUYnQVQ/B+xMtArfqUVJaJUmbMcO9QPdQfroiTQ5t+RF0wNv3sVQJr/8pzxOmhVREPPajSpCxigHtF6jnidaDwYXZLF1HOa7zlsrVl3+c6n123wA4Kz6HdoHWGqhOQsfIqXWRxXnqmN2FxBCNdZXuH59DuUFFE+/J3WaUlFX6aqgSWHtI1Uz7YOTyHjoJicw92Sz1tPiKzOcZTT3cdEp5D+0NpPdQZcnEPGtfTXZOZtZHcY8Jz6EAoXcQ0LGa3INWTwEEivl/83OcLQM/zEXW+7t6ZWEcsyyiNV59nh57PdInUQ5yvWJyXYjk1DV026H3v8wUgnvay2pxMa05pM2LpPctXgEx/vuf58l8mc8ghhxxyyCGHAH4BHmukQQe6DDoAAAAASUVORK5CYII=';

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
