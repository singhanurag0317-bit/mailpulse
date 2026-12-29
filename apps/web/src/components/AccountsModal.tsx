'use client';

import { useState } from 'react';
import { Check, Circle, Plus, Trash2, X } from 'lucide-react';
import { EmailAccount } from '@mailpulse/shared';
import { formatRelativeTime } from '@/lib/format';

export interface SetupStatus {
  supabaseConfigured: boolean;
  googleOAuthConfigured: boolean;
  encryptionKeyConfigured: boolean;
}

interface AccountsModalProps {
  open: boolean;
  mode: 'setup' | 'live';
  setupStatus: SetupStatus;
  accounts: EmailAccount[];
  onClose: () => void;
  onDisconnect: (id: string) => void;
}

export function AccountsModal({
  open,
  mode,
  setupStatus,
  accounts,
  onClose,
  onDisconnect,
}: AccountsModalProps) {
  const [label, setLabel] = useState('');

  if (!open) return null;

  const connectHref = `/api/auth/google/start?label=${encodeURIComponent(
    label.trim()
  )}&color=${encodeURIComponent('#525252')}`;

  return (
    <div className="workspace-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-canvas shadow-xl">
        <div className="flex items-center justify-between border-b border-line bg-panel px-2.5 py-[7px]">
          <div>
            <h3 className="text-[22px] font-bold">Gmail Accounts</h3>
            <p className="text-xs text-muted">Connect your real Gmail accounts via Google OAuth.</p>
          </div>
          <button
            aria-label="Close accounts" onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center rounded p-1 text-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {mode !== 'live' && (
            <div className="rounded-xl border border-line bg-panel p-3.5 space-y-2 text-xs">
              <div className="font-medium">Finish setup in apps/web/.env.local</div>
              <p className="text-muted">
                All three free keys below are needed before you can sign in with Google:
              </p>
              <div className="space-y-1.5 pt-1">
                <StatusRow ok={setupStatus.supabaseConfigured} label="Supabase URL & Service Key" />
                <StatusRow ok={setupStatus.googleOAuthConfigured} label="Google OAuth Client ID & Secret" />
                <StatusRow ok={setupStatus.encryptionKeyConfigured} label="Token Encryption Key" />
              </div>
              <p className="pt-1 text-[11px] text-muted">
                Step-by-step instructions are in <span className="font-mono">SETUP_FREE_CLOUD.md</span>.
              </p>
            </div>
          )}

          {accounts.length > 0 && (
            <div className="space-y-2">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-panel px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="break-all text-sm font-semibold">{acc.label}</div>
                    <div className="break-all text-xs text-muted">
                      {acc.email}
                      {acc.lastSyncedAt ? ` · synced ${formatRelativeTime(acc.lastSyncedAt)}` : ' · never synced'}
                    </div>
                    <p className="mt-1 text-[11px] text-muted" role="status">
                      {acc.syncStatus === 'syncing' ? 'Checking Gmail…' :
                        acc.syncStatus === 'error' ? (acc.syncError || 'Sync needs attention. Refresh to retry.') :
                          acc.lastSyncedAt ? 'Last Gmail sync completed' : 'Waiting for initial sync'}
                    </p>
                  </div>
                  <button
                    onClick={() => onDisconnect(acc.id)}
                    className="rounded p-1.5 text-muted hover:bg-elevated hover:text-ink"
                    title="Disconnect"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-line bg-panel p-3.5">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Account label (e.g. Personal, Work, Jobs)"
              className="w-full rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            />
            {mode === 'live' ? (
              <a
                href={connectHref}
                className="btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" /> Connect Gmail Account
              </a>
            ) : (
              <button
                disabled
                className="inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-md border border-line bg-elevated px-3 py-2 text-xs text-muted"
              >
                <Plus className="h-3.5 w-3.5" /> Connect Gmail Account
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {ok ? (
        <Check className="h-3.5 w-3.5 text-ink" />
      ) : (
        <Circle className="h-3.5 w-3.5 text-muted" />
      )}
      <span className={ok ? 'text-ink' : 'text-muted'}>{label}</span>
    </div>
  );
}
