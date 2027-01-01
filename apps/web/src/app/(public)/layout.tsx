import { Mail } from 'lucide-react';
import { ThemeToggle } from '@/components/WorkspaceTheme';
import type { ReactNode } from 'react';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="h-dvh overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col px-5 sm:px-10">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-5">
          <a href="/about" className="flex items-center gap-2 text-xl font-bold tracking-tight text-accent">
            <Mail aria-hidden size={23} /> MailPulse
          </a>
          <div className="flex items-center gap-3">
            <ThemeToggle />
             {process.env.MAILPULSE_DEMO_ONLY==='1'?<a href="/workspace/" className="btn-secondary">Open workspace</a>:<a href="/inbox" className="btn-secondary">Open inbox</a>}
          </div>
        </header>
        <main className="flex-1 py-12 sm:py-16">{children}</main>
        <footer className="flex flex-wrap gap-x-6 gap-y-3 border-t border-line py-6 text-sm font-medium text-muted">
          <a className="hover:underline" href="/about">About MailPulse</a>
          <a className="hover:underline" href="/privacy">Privacy policy</a>
          <a className="hover:underline" href="/terms">Terms of service</a>
          <a className="hover:underline" href="mailto:singhanurag0317@gmail.com">Contact support</a>
        </footer>
      </div>
    </div>
  );
}
