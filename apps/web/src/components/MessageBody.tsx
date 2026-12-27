'use client';

import { useState } from 'react';

export function MessageBody({message}: {message: {readerHtml?: string; bodyText: string}}) {
  const [images, setImages] = useState(false);
  const [plain, setPlain] = useState(false);
  const [height, setHeight] = useState(300);
  const html = message.readerHtml;
  return <div className="mt-3 min-w-0">
    {html && <div className="mb-2 flex flex-wrap gap-4 text-sm font-medium text-accent">
      {!plain && !images && /<img [^>]*src="https:/i.test(html) &&
        <button type="button" onClick={()=>setImages(true)}>Show images</button>}
      <button type="button" onClick={()=>setPlain(!plain)}>{plain ? 'Formatted email' : 'Plain text'}</button>
    </div>}
    {html && !plain ? <iframe title="Email content"
      className="block w-full rounded-lg border-0 bg-white" style={{height}}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={images ? html.replace("img-src 'none'", "img-src https:") : html}
      onLoad={event=>{
        const frame=event.currentTarget;
        const body=frame.contentDocument?.body;
        if (body) setHeight(Math.min(24000,Math.max(85,body.scrollHeight+4)));
      }} /> :
      <div className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink">
        {message.bodyText.split(/(https?:\/\/[^\s<>"]+)/gi).map((part,i)=>i%2 ?
          <a key={i} href={part} rel="noopener noreferrer" target="_blank" className="text-accent underline">{part}</a> : part)}
      </div>}
  </div>;
}
