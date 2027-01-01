import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MailPulse — Unified Email Inbox',
    short_name: 'MailPulse',
    description: 'Simple, free unified Gmail inbox.',
    start_url: process.env.MAILPULSE_DEMO_ONLY==='1'?'/demo':'/inbox',
    display: 'standalone',
    background_color: '#fafafa',
    theme_color: '#fafafa',
  };
}
