'use client';

import {
  Mail, X, LogOut, Archive,
  Briefcase,
  Layers,
  Calendar,
  SquareCheck,
  Clock,
  Inbox,
  PenSquare,
  SlidersHorizontal,
  Star,
  Bookmark,
} from 'lucide-react';
import { DashboardStats, EmailAccount, MailboxView } from '@mailpulse/shared';

interface SidebarProps {
  onClose?: () => void;
  onLock?: () => void;
  activeView: MailboxView | 'reminders' | 'applications';
  selectedAccountId: string;
  accounts: EmailAccount[];
  stats: DashboardStats;
  onSelectView: (view: MailboxView | 'reminders' | 'applications') => void;
  onSelectAccount: (accountId: string) => void;
  onOpenCompose: () => void;
  onOpenRules: () => void;
  onOpenAccounts: () => void;
}

export function Sidebar({
  onClose, onLock,
  activeView,
  selectedAccountId,
  accounts,
  stats,
  onSelectView,
  onSelectAccount,
  onOpenCompose,
  onOpenRules,
  onOpenAccounts,
}: SidebarProps) {
  const navItems: {
    id: MailboxView | 'reminders' | 'applications';
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'priority',
      label: 'Important',
      icon: <Bookmark className="h-4 w-4" />,
      badge: stats.p1Count + stats.p2Count || undefined,
    },
    {
      id: 'unified',
      label: 'Inbox',
      icon: <Inbox className="h-4 w-4" />,
      badge: stats.totalUnread || undefined,
    },
    {
      id: 'jobs',
      label: 'Jobs & Interviews',
      icon: <Briefcase className="h-4 w-4" />,
      badge: stats.jobsCount || undefined,
    },
    {
      id: 'work',
      label: 'Work & Clients',
      icon: <Layers className="h-4 w-4" />,
      badge: stats.workCount || undefined,
    },
    {
      id: 'starred',
      label: 'Starred',
      icon: <Star className="h-4 w-4" />,
    },
    {
      id: 'snoozed',
      label: 'Snoozed',
      icon: <Clock className="h-4 w-4" />,
      badge: stats.snoozedCount || undefined,
    },
    {
      id: 'archived',
      label: 'Archived',
      icon: <Archive className="h-4 w-4" />,
    },
    { id: 'applications', label: 'Tracker', icon: <SquareCheck className="h-4 w-4" /> },
    {
      id: 'reminders',
      label: 'Reminders',
      icon: <Calendar className="h-4 w-4" />,
      badge: stats.pendingReminders || undefined,
    },
  ];

  return (
    <aside className="flex h-full w-[280px] max-w-[90vw] shrink-0 flex-col border-r border-line bg-panel">
      {onClose && <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <Mail size={16}/><span className="flex-1 text-[21px] font-extrabold tracking-tight">MailPulse</span>
        <button aria-label="Close menu" className="grid h-11 w-11 place-items-center" onClick={onClose}><X size={18}/></button>
      </div>}
      <div className="p-3">
        <button
          onClick={onOpenCompose}
          disabled={accounts.length === 0}
          className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"
        >
          <PenSquare className="h-[18px] w-[18px]" />
          Compose
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectView(item.id)}
                aria-current={active ? 'page' : undefined}
                className="nav-item w-full"
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="ml-auto rounded-md bg-canvas px-2 py-0.5 font-mono text-xs text-ink/80 tabular-nums border border-line">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-between px-3 pb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">
            Accounts
          </span>
          <button
            onClick={onOpenAccounts}
            className="text-xs font-semibold text-ink hover:underline"
          >
            + Add
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="px-2.5 py-2 text-xs text-muted">
            No Gmail accounts connected yet.
          </div>
        ) : (
          <div className="space-y-0.5">
            <button
              onClick={() => onSelectAccount('')}
              className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition ${
                selectedAccountId === ''
                  ? 'bg-elevated font-medium text-ink'
                  : 'text-muted hover:bg-elevated/60 hover:text-ink'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-ink/60" />
              <span className="truncate">All Accounts</span>
            </button>

            {accounts.map((acc) => {
              const active = selectedAccountId === acc.id;
              return (
                <button
                  key={acc.id}
                  onClick={() => onSelectAccount(active ? '' : acc.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition ${
                    active
                      ? 'bg-elevated text-ink'
                      : 'text-muted hover:bg-elevated/60 hover:text-ink'
                  }`}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium leading-tight">
                      {acc.label}
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {acc.email}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      <div className="border-t border-line p-3">
        <button
          onClick={onOpenRules}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted transition hover:bg-elevated hover:text-ink"
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" />
          Priority Rules
        </button>
        {onLock && <button onClick={onLock} className="nav-item w-full"><LogOut size={20}/>Lock App</button>}
      </div>
    </aside>
  );
}
