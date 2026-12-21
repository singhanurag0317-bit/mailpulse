import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';
import { ThemeToggle } from './WorkspaceTheme';

export function WorkspaceHeader({ leading, children, actions }: { leading?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex h-16 sm:h-14 shrink-0 items-center gap-1 sm:gap-2 border-b border-line bg-panel px-2 sm:gap-3 sm:px-5">
      {leading}
      <div className="flex shrink-0 items-center gap-2.5">
        <Mail className="hidden h-5 w-5 text-[var(--accent)] sm:block" aria-hidden="true" />
        <span className="text-[20px] sm:text-[22px] font-bold tracking-tight text-[var(--accent)]">MailPulse</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center">{children}</div>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  );
}
