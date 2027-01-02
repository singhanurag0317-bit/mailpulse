import {config} from '@/lib/member-server';
import { notFound } from 'next/navigation';
import { MemberWorkspace } from './workspace';

export const dynamic = 'force-dynamic';
export const metadata = { manifest:'/member.webmanifest', icons:{apple:'/beta/icon?size=192'}, robots: { index: false, follow: false } };

export default function Beta() {
  const url = process.env.MAILPULSE_MEMBER_URL;
  const key = process.env.MAILPULSE_MEMBER_PUBLISHABLE_KEY;
  // Never serialize an admin key or fall back to the owner's Supabase project.
  if (process.env.MAILPULSE_MEMBER_BETA !== 'enabled' || !url || !key ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ||
      url === process.env.SUPABASE_URL?.replace(/\/+$/, '').toLowerCase()) notFound();
  return <MemberWorkspace background={!!config()} url={url} publishableKey={key}/>;
}
