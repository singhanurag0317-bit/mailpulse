import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';
import { ThemeToggle } from './WorkspaceTheme';

export function WorkspaceHeader({ leading, children, actions }: { leading?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="workspace-bar flex h-16 shrink-0 items-center gap-1 sm:gap-2 border-b border-line bg-panel px-2 sm:gap-3 sm:px-5">
      {leading}
      <div className="flex shrink-0 items-center gap-1.5">
        <Mail className="hidden min-[350px]:block h-8 w-8 rounded-[10px] bg-white p-1.5 text-black" aria-hidden="true" />
        <span className="text-[17px] min-[380px]:text-[21px] font-extrabold tracking-tight text-white">MailPulse</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center">{children}</div>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  );
}
