import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  if(process.env.MAILPULSE_DEMO_ONLY==='1')return {
    name:'MailPulse',short_name:'MailPulse',start_url:'/workspace/',scope:'/',display:'standalone',
    background_color:'#141414',theme_color:'#141414',
    icons:[192,512].map(size=>({src:'/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))
  };
  return {
    name: 'MailPulse — Unified Email Inbox',
    short_name: 'MailPulse',
    description: 'Simple, free unified Gmail inbox.',
    start_url: '/inbox',
    display: 'standalone',
    background_color: '#fafafa',
    theme_color: '#fafafa',
  };
}
