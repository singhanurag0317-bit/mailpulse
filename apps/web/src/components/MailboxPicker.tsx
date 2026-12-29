'use client';

import { useEffect, useRef, useState } from 'react';
import type { EmailAccount } from '@mailpulse/shared';
import { Check, ChevronDown, Layers, Mail, X } from 'lucide-react';
import { formatRelativeTime } from '@/lib/format';
import styles from './MailboxPicker.module.css';

function accountStatus(account: EmailAccount) {
  if (account.syncStatus === 'error') return 'Sync needs attention';
  if (account.syncStatus === 'syncing') return 'Checking Gmail…';
  const time = account.lastSyncedAt && formatRelativeTime(account.lastSyncedAt);
  return time ? 'Synced ' + time : 'Waiting for first sync';
}

interface Props {
  accounts: EmailAccount[];
  selectedId: string;
  syncLabel: string;
  onSelect: (id: string) => void;
  onManage: () => void;
}

export function MailboxPicker({ accounts, selectedId, syncLabel, onSelect, onManage }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const current = accounts.find(a => a.id === selectedId);
  const title = current?.email ?? 'All accounts · ' + accounts.length;
  const Icon = current ? Mail : Layers;

  useEffect(() => {
    if (!open) return;
    const dialog = panel.current!;
    function position() {
      const bounds = trigger.current!.getBoundingClientRect();
      dialog.style.setProperty('--anchor-left', bounds.left + 'px');
      dialog.style.setProperty('--anchor-top', bounds.bottom + 8 + 'px');
      dialog.style.setProperty('--anchor-width', bounds.width + 'px');
    }
    position();
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      dialog.close();
    };
  }, [open]);

  const options = [
    { id: '', name: 'All accounts', detail: '' },
    ...accounts.map(account => ({ id: account.id, name: account.email, detail: accountStatus(account) })),
  ];

  return (
    <>
      <button ref={trigger} type="button" aria-label={'Switch mailbox: ' + title}
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
        className="mailbox-banner flex w-full items-center gap-2.5 p-3.5 text-left">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/15"><Icon size={20}/></span>
        <span className="relative min-w-0 flex-1">
          <span className="block break-all font-bold">{title}</span>
          <span className="mt-0.5 block text-xs text-[#ededed]" role="status">{syncLabel}</span>
        </span>
        <ChevronDown size={20} className="relative shrink-0 transition-transform" style={{transform:open ? 'rotate(180deg)' : undefined}}/>
      </button>
      <dialog ref={panel} className={styles.panel} aria-label="Switch mailbox"
        onClose={e => { if (!e.currentTarget.open) setOpen(false); }}
        onClick={e => { if (e.target === e.currentTarget) panel.current?.close(); }}
        onKeyDown={e => {
          // Keep inbox shortcuts inactive while the native modal owns focus.
          e.stopPropagation();
          const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[aria-pressed]'));
          const index = rows.indexOf(e.target as HTMLButtonElement);
          if (index < 0) return;
          const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: rows.length - 1 };
          if (Object.prototype.hasOwnProperty.call(next, e.key)) {
            e.preventDefault();
            rows[(next[e.key as keyof typeof next] + rows.length) % rows.length].focus();
          }
        }}>
        <div className={styles.sheet}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[clamp(24px,8.9vw,32px)] leading-tight font-extrabold tracking-tight">Switch mailbox</h2>
            <button type="button" aria-label="Close mailbox picker" className={styles.close} onClick={() => panel.current?.close()}><X size={19}/></button>
          </div>
          <div className={styles.rows}>
            {options.map(({id, name, detail}, index) => {
              const selected = id === (current?.id ?? '');
              return (
                <button key={id} type="button" aria-pressed={selected} className={styles.row}
                  onClick={() => { panel.current?.close(); onSelect(id); }}>
                  <span className={styles.dot} aria-hidden="true" style={{backgroundColor: index ? ['#242424','#585858','#383838','#606060','#494949','#303030'][(index-1)%6] : 'var(--accent)'}}/>
                  <span className="min-w-0 flex-1">
                    <span className="block break-all text-[15px] leading-5 font-bold">{name}</span>
                    {detail && <span className="mt-0.5 block text-[13px] leading-[17px] text-muted">{detail}</span>}
                  </span>
                  {selected && <Check size={19} strokeWidth={2.5} aria-hidden="true" className="shrink-0"/>}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn-primary flex min-h-11 items-center justify-center gap-2 text-[15px] font-semibold"
            onClick={() => { panel.current?.close(); onManage(); }}>Manage accounts</button>
        </div>
      </dialog>
    </>
  );
}
