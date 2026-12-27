'use client';

import { ImageIcon, Text as TextIcon } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';

export function MessageBody({message}: {message: {readerHtml?: string; bodyText: string}}) {
  const [images, setImages] = useState(false);
  const [plain, setPlain] = useState(false);
  const [height, setHeight] = useState(300);
  const html = message.readerHtml;
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(()=>{
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const body = element.contentDocument?.body;
      if (body) setHeight(Math.min(24000, Math.max(65, body.scrollHeight + 4)));
    };
    const observer = new ResizeObserver(measure);
    const watch = () => {
      observer.disconnect();
      const body = element.contentDocument?.body;
      if (body) observer.observe(body);
      measure();
    };
    element.addEventListener('load',watch);
    watch();
    return ()=>{element.removeEventListener('load',watch);observer.disconnect();};
  },[html,images,plain]);
  return <div className="mt-3 min-w-0">
    {html && <div className="mb-2 flex flex-wrap items-center justify-end gap-2 text-xs font-medium text-muted [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1.5 [&_button]:rounded-lg [&_button]:px-2 [&_button]:py-2 [&_button:hover]:bg-elevated">
      {!plain && !images && /<img [^>]*src="https:/i.test(html) &&
        <button type="button" onClick={()=>setImages(true)} className="bg-elevated text-accent"><ImageIcon size={14}/> Show images</button>}
      <button type="button" onClick={()=>setPlain(!plain)}><TextIcon size={14}/>{plain ? 'Formatted email' : 'Plain text'}</button>
    </div>}
    {html && !plain ? <iframe title="Email content"
      className="block w-full rounded-lg border-0 bg-white" style={{height}}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={images ? html.replace("img-src 'none'", "img-src https:") : html}
      ref={frame} /> :
      <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink">
        {message.bodyText.split(/(https?:\/\/[^\s<>"]+)/gi).map((part,i)=>i%2 ?
          <a key={i} href={part} rel="noopener noreferrer" target="_blank" className="text-accent underline">{part}</a> : part)}
      </div>}
  </div>;
}
