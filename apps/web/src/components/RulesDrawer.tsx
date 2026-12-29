'use client';

import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { EmailCategory, PriorityRule, RuleType } from '@mailpulse/shared';

interface RulesDrawerProps {
  open: boolean;
  isConnected: boolean;
  rules: PriorityRule[];
  onClose: () => void;
  onAddRule: (rule: Omit<PriorityRule, 'id' | 'createdAt'>) => void;
  onDeleteRule: (id: string) => void;
}

export function RulesDrawer({
  open,
  isConnected,
  rules,
  onClose,
  onAddRule,
  onDeleteRule,
}: RulesDrawerProps) {
  const [type, setType] = useState<RuleType>('vip_sender');
  const [pattern, setPattern] = useState('');
  const [label, setLabel] = useState('');
  const [category, setCategory] = useState<EmailCategory>('INTERVIEW');
  const [weight, setWeight] = useState(35);

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pattern.trim() || !label.trim()) return;
    onAddRule({
      type,
      pattern: pattern.trim(),
      label: label.trim(),
      category,
      weight: Number(weight),
      enabled: true,
    });
    setPattern('');
    setLabel('');
  };

  return (
    <div className="workspace-modal fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-full w-full max-w-md flex-col border-l border-line bg-canvas shadow-xl">
        <div className="flex items-center justify-between border-b border-line bg-panel px-2.5 py-[7px]">
          <div>
            <h3 className="text-sm font-semibold">Priority Rules</h3>
            <p className="text-xs text-muted">
              Decide which emails count as important.
            </p>
          </div>
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center rounded p-1 text-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <form
            onSubmit={handleAdd}
            className="space-y-2.5 rounded-xl border border-line bg-panel p-3.5"
          >
            <div className="text-xs font-medium">Add a rule</div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as RuleType)}
                className="rounded-md border border-line bg-panel px-2 py-1.5 text-xs outline-none focus:border-ink/40"
              >
                <option value="vip_sender">VIP sender email</option>
                <option value="vip_domain">VIP domain</option>
                <option value="keyword">Keywords (| separated)</option>
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EmailCategory)}
                className="rounded-md border border-line bg-panel px-2 py-1.5 text-xs outline-none focus:border-ink/40"
              >
                <option value="INTERVIEW">Interview</option>
                <option value="JOB">Job</option>
                <option value="WORK">Work</option>
                <option value="CLIENT">Client</option>
                <option value="SECURITY">Security</option>
                <option value="FINANCE">Billing</option>
              </select>
            </div>
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Name (e.g. My Manager)"
              className="w-full rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
            />
            <div className="flex gap-2">
              <input
                required
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder={
                  type === 'vip_sender'
                    ? 'name@company.com'
                    : type === 'vip_domain'
                      ? 'company.com'
                      : 'interview|offer|urgent'
                }
                className="flex-1 rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs outline-none focus:border-ink/40"
              />
              <input
                type="number"
                min={-100}
                max={100}
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-16 rounded-md border border-line bg-panel px-2 py-1.5 font-mono text-xs outline-none focus:border-ink/40"
                title="Priority weight"
              />
            </div>
            <button
              type="submit"
              disabled={!isConnected}
              className="btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {isConnected ? 'Save rule' : 'Connect database to save rules'}
            </button>
          </form>

          <div className="space-y-2">
            <div className="text-xs font-medium text-muted">
              Active rules ({rules.length})
            </div>
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-line bg-panel p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium">{rule.label}</span>
                    <span className="rounded border border-line bg-panel px-1.5 py-0.5 text-[10px] text-muted">
                      {rule.category}
                    </span>
                    <span className="font-mono text-[10px] text-muted">
                      {rule.weight >= 0 ? `+${rule.weight}` : rule.weight}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-muted">
                    {rule.pattern}
                  </div>
                </div>
                {isConnected && (
                  <button
                    onClick={() => onDeleteRule(rule.id)}
                    title="Delete rule"
                    className="grid h-11 w-11 shrink-0 place-items-center rounded p-1 text-muted hover:bg-elevated hover:text-ink"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
