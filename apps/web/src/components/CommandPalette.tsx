'use client';

import { useEffect, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Building2,
  CalendarClock,
  Inbox,
  PenSquare,
  RefreshCw,
  Search,
  SlidersHorizontal,
  SunMoon,
  Users,
} from 'lucide-react';
import { EmailThread, MailboxView } from '@mailpulse/shared';

interface CommandPaletteProps {
  open: boolean;
  threads: EmailThread[];
  onClose: () => void;
  onSelectView: (view: MailboxView | 'reminders') => void;
  onSelectThread: (thread: EmailThread) => void;
  onAction: (action: 'compose' | 'rules' | 'accounts' | 'sync' | 'theme') => void;
}

export function CommandPalette({
  open,
  threads,
  onClose,
  onSelectView,
  onSelectThread,
  onAction,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const commands = [
    { id: 'v-priority', label: 'Go to Important', icon: <Bookmark className="h-4 w-4" />, run: () => onSelectView('priority') },
    { id: 'v-unified', label: 'Go to Inbox', icon: <Inbox className="h-4 w-4" />, run: () => onSelectView('unified') },
    { id: 'v-jobs', label: 'Go to Jobs & Interviews', icon: <Briefcase className="h-4 w-4" />, run: () => onSelectView('jobs') },
    { id: 'v-work', label: 'Go to Work & Clients', icon: <Building2 className="h-4 w-4" />, run: () => onSelectView('work') },
    { id: 'v-rem', label: 'Open Reminders', icon: <CalendarClock className="h-4 w-4" />, run: () => onSelectView('reminders') },
    { id: 'a-compose', label: 'Compose email', icon: <PenSquare className="h-4 w-4" />, run: () => onAction('compose') },
    { id: 'a-rules', label: 'Priority rules', icon: <SlidersHorizontal className="h-4 w-4" />, run: () => onAction('rules') },
    { id: 'a-accounts', label: 'Manage Gmail accounts', icon: <Users className="h-4 w-4" />, run: () => onAction('accounts') },
    { id: 'a-sync', label: 'Refresh mail', icon: <RefreshCw className="h-4 w-4" />, run: () => onAction('sync') },
    { id: 'a-theme', label: 'Toggle light / dark theme', icon: <SunMoon className="h-4 w-4" />, run: () => onAction('theme') },
  ];

  const q = query.trim().toLowerCase();
  const matchedCommands = q
    ? commands.filter((c) => c.label.toLowerCase().includes(q))
    : commands;
  const matchedThreads = q
    ? threads
        .filter((t) =>
          `${t.subject} ${t.fromName} ${t.fromEmail} ${t.accountEmail}`.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emails or jump to…"
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <span className="kbd">ESC</span>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-2">
          {matchedCommands.length > 0 && (
            <div>
              {matchedCommands.map((cmd) => (
                <button
                  key={cmd.id}
                  onClick={() => {
                    cmd.run();
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs hover:bg-elevated"
                >
                  {cmd.icon}
                  <span>{cmd.label}</span>
                </button>
              ))}
            </div>
          )}

          {matchedThreads.length > 0 && (
            <div className="border-t border-line pt-2">
              {matchedThreads.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelectThread(t);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-elevated"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{t.subject}</div>
                    <div className="truncate text-[11px] text-muted">
                      {t.fromName} · {t.accountLabel}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {matchedCommands.length === 0 && matchedThreads.length === 0 && (
            <div className="p-6 text-center text-xs text-muted">No matches found.</div>
          )}
        </div>
      </div>
    </div>
  );
}
