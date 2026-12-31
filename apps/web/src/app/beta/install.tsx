'use client';
import {useEffect,useState} from 'react';

type Prompt=Event & {prompt:()=>Promise<void>};
export function Install({signedIn}:{signedIn:boolean}) {
  const [desktop,setDesktop]=useState(false);
  const [prompt,setPrompt]=useState<Prompt>();
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{
    if(matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone) return;
    const iosTablet=navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
    if(!iosTablet&&!/Android|iPhone|iPad|iPod/.test(navigator.userAgent)){setDesktop(true);return;}
    setMobile(true);
    const capture=(e:Event)=>{e.preventDefault();setPrompt(e as Prompt);};
    const installed=()=>setMobile(false);
    window.addEventListener('beforeinstallprompt',capture);
    window.addEventListener('appinstalled',installed);
    return ()=>{window.removeEventListener('beforeinstallprompt',capture);window.removeEventListener('appinstalled',installed);};
  },[]);
  if(desktop&&!signedIn)return <p className="border-b border-line bg-panel px-4 py-2 text-center text-sm text-muted">The app is available on mobile. Open this page on your phone to install MailPulse.</p>;
  if(!mobile)return null;
  return <details className="border-b border-line bg-panel px-4 py-2 text-sm">
    <summary className="cursor-pointer font-bold">Install MailPulse on your phone</summary>
    {prompt?<button className="btn-primary my-2" onClick={()=>{void prompt.prompt();setPrompt(undefined);}}>Install app</button>:
      <p className="py-2">On Android, open the Chrome menu and choose Add to Home screen. On iPhone, use Share in Safari, then Add to Home Screen.</p>}
  </details>;
}
