'use client';

import type { MemberStore } from '@/lib/member-store';
import { useCallback, useEffect, useState } from 'react';
import { APPLICATION_STATUSES, applicationCsv, sameApplication, buildGoogleCalendarUrl, type ApplicationCandidate, type ApplicationRecord, type ApplicationStatus } from '@mailpulse/shared';
import { CalendarClock, Download, Plus, RefreshCw, Trash2 } from 'lucide-react';

type Draft = Pick<ApplicationRecord, 'company' | 'role' | 'notes'> & { status: ApplicationStatus | '' };
type Editor = { draft: Draft; candidate?: ApplicationCandidate; record?: ApplicationRecord };
const emptyDraft = (): Draft => ({ company: '', role: '', status: 'Applied', notes: '' });
const field = 'w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

async function request(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json' } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Tracker request failed.');
  return data;
}

export function ApplicationTracker({ member, candidates, demo = false, onOpenThread, onCreateFollowUp }: {
  member?: MemberStore; candidates: ApplicationCandidate[]; demo?: boolean; onOpenThread?: (id: string) => void;
  onCreateFollowUp?: (data: { title: string; dueAt: string; calendarUrl: string; threadId?: string }) => Promise<boolean>;
}) {
  const [records, setRecords] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(!demo);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [filter, setFilter] = useState<ApplicationStatus | 'All'>('All');
  const [search, setSearch] = useState('');
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const [followUpId, setFollowUpId] = useState<string | null>(null);
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUpStatus, setFollowUpStatus] = useState('');
  async function saveFollowUp(e: React.FormEvent, record: ApplicationRecord) {
    e.preventDefault();
    if (!onCreateFollowUp || followUpBusy || !followUpDate) return;
    const due = new Date(followUpDate);
    if (Number.isNaN(due.getTime()) || due.getTime() <= Date.now()) {
      setFollowUpStatus('Choose a future date and time.');
      return;
    }
    const title = ('Follow up: ' + record.company + ' · ' + record.role).slice(0,160);
    setFollowUpBusy(true);
    setFollowUpStatus('');
    try {
      const ok = await onCreateFollowUp({
        title, dueAt: due.toISOString(), calendarUrl: buildGoogleCalendarUrl({ title, date: due, hasTime: true, details: 'Application follow-up from MailPulse' }),
        ...(record.sourceThreadId ? { threadId: record.sourceThreadId } : {}),
      });
      if (ok) {
        setFollowUpId(null); setFollowUpDate('');
        setFollowUpStatus('Follow-up reminder saved. View it in Reminders.');
      } else setFollowUpStatus('Could not save the reminder. Your selected time is retained.');
    } catch {
      setFollowUpStatus('Could not save the reminder. Your selected time is retained.');
    } finally { setFollowUpBusy(false); }
  }
  const load = useCallback(async () => {
    if (demo) return;
    setLoading(true); setError(''); setLoadFailed(false);
    try {
      const found: ApplicationRecord[] = [];
      let more = true;
      for (let page = 0; more; page++) {
        const data = member ? await member.list(page) : await request('/api/applications?page=' + page);
        found.push(...data.applications);
        more = data.hasMore;
        if (page === 99 && more) throw new Error('Tracker exceeds the 10,000-record loading limit.');
      }
      setRecords(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load applications.');
      setLoadFailed(true);
    } finally { setLoading(false); }
  }, [demo, member]);
  useEffect(() => { void load(); }, [load]);

  const pending = candidates.filter(c => !records.some(r => r.sourceThreadId === c.sourceId));
  const shown = records.filter(r => (filter === 'All' || r.status === filter) &&
    [r.company, r.role, r.status, r.notes].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const duplicate = !!editor && records.some(r => r.id !== editor.record?.id && sameApplication(r, editor.draft));

  function begin(candidate?: ApplicationCandidate, record?: ApplicationRecord) {
    setError(''); setDuplicateConfirmed(false);
    setEditor({ draft: record ? { company: record.company, role: record.role, status: record.status, notes: record.notes } :
      { ...emptyDraft(), status: candidate ? candidate.suggestedStatus || '' : 'Applied' }, candidate, record });
  }
  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setEditor(prev => prev ? { ...prev, draft: { ...prev.draft, [key]: value } } : prev);
    setDuplicateConfirmed(false);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editor || busy || (duplicate && !duplicateConfirmed)) return;
    setBusy(true); setError('');
    const draft = { ...editor.draft, company: editor.draft.company.trim(), role: editor.draft.role.trim() };
    if (!draft.company || !draft.role || !draft.status) { setError('Company, role and confirmed status are required.'); setBusy(false); return; }
    try {
      let saved: ApplicationRecord;
      if (demo) {
        const stamp = new Date().toISOString();
        const previous = editor.record;
        saved = { ...draft, status: draft.status, id: previous?.id || crypto.randomUUID(), sourceThreadId: previous?.sourceThreadId || editor.candidate?.sourceId || null,
          evidence: previous?.evidence || editor.candidate?.evidence || null, updatedAt: stamp,
          history: previous?.status === draft.status ? previous.history : [...(previous?.history || []), { status: draft.status, at: stamp }] };
      } else if (member) {
        saved = await member.save({...draft, status:draft.status}, editor.record);
      } else {
        const data = await request('/api/applications', {
          method: editor.record ? 'PATCH' : 'POST',
          body: JSON.stringify(editor.record ? { ...draft, id: editor.record.id, updatedAt: editor.record.updatedAt } :
            { ...draft, sourceThreadId: editor.candidate?.sourceId || null }),
        });
        saved = data.application;
      }
      setRecords(prev => [saved, ...prev.filter(r => r.id !== saved.id)]);
      setEditor(null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save.'); }
    finally { setBusy(false); }
  }
  async function remove(record: ApplicationRecord) {
    if (!window.confirm('Delete this tracked application and its status history?')) return;
    setBusy(true); setError('');
    try {
      if (member) await member.remove(record);
      else if (!demo) await request('/api/applications?' + new URLSearchParams({ id: record.id, updatedAt: record.updatedAt }), { method: 'DELETE' });
      setRecords(prev => prev.filter(r => r.id !== record.id));
      if (editor?.record?.id === record.id) setEditor(null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete.'); }
    finally { setBusy(false); }
  }
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([applicationCsv(shown)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = demo ? 'mailpulse-fictional-applications.csv' : 'mailpulse-applications.csv';
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="tracker-screen min-w-0 flex-1 overflow-y-auto bg-canvas text-ink">
      <div className="mx-auto max-w-5xl space-y-3 p-4 sm:p-8">
        {!editor && <header className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
            <p className="mt-1 text-sm text-muted">{demo ? 'Fictional practice tracker · changes reset on refresh.' : ''}</p></div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary rounded-lg px-3 py-2 text-sm" disabled={loading || busy || loadFailed} onClick={() => begin()}><Plus className="mr-1 inline h-4 w-4" /> Add application</button>
            {!demo && <button className="rounded-lg border border-line px-3 py-2 text-sm" disabled={loading || busy} onClick={() => void load()}><RefreshCw className="mr-1 inline h-4 w-4" /> Refresh</button>}
            {!!shown.length && <button onClick={exportCsv} disabled={!shown.length} className="rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40"><Download className="mr-1 inline h-4 w-4" /> Share CSV</button>}
          </div>
        </header>}
        {followUpStatus && <p role="status" className="rounded-lg border border-line bg-panel p-3 text-sm">{followUpStatus}</p>}
        {error && <p role="alert" className="rounded-lg border border-ink font-semibold bg-panel p-3 text-sm">{error}</p>}
        {loading ? <p role="status" className="text-muted">Loading applications…</p> : loadFailed ? null : <>
          {!editor && <>
            <div className="my-3 flex flex-wrap gap-2">
              <label className="min-w-[180px] flex-1"><span className="sr-only">Search applications</span><input className={field} placeholder="Search company, role or status" value={search} onChange={e => setSearch(e.target.value)} /></label>
              <label><span className="sr-only">Filter status</span><select className={field} value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option>All</option>{APPLICATION_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
            </div>
          <p className="text-sm text-muted">{shown.length} {shown.length === 1 ? 'application' : 'applications'}{!member && ' · All accounts'}</p>
          <details><summary className="cursor-pointer text-sm text-muted">Application overview</summary>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Tracked', records.length], ['Assessments', records.filter(r => r.status === 'Assessment').length], ['Interviews', records.filter(r => r.status === 'Interview').length], ['Offers', records.filter(r => r.status === 'Offer' || r.status === 'Accepted').length]].map(([label, count]) =>
              <div key={label} className="rounded-xl border border-line bg-panel p-4"><div className="text-xs font-medium text-muted">{label}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{count}</div></div>)}
          </div>
          </details>
          </>}
          {editor && <form onSubmit={save} className="space-y-4 rounded-xl border border-line bg-panel p-4 sm:p-5">
            <h1>{editor.record ? 'Edit application' : editor.candidate ? 'Confirm application details' : 'New application'}</h1>
            {editor.candidate && <div className="rounded-lg bg-elevated p-3 text-sm"><p className="font-medium">{editor.candidate.subject}</p>
              <p className="mt-1 text-muted">Matched: “{editor.candidate.evidence}” · {editor.candidate.action}</p>
              <p className="mt-1 font-medium">Verify the source before saving. The suggested status is not a confirmed result.</p></div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Company<input required maxLength={120} className={field} value={editor.draft.company} onChange={e => change('company', e.target.value)} /></label>
              <label className="space-y-1 text-sm">Role<input required maxLength={160} className={field} value={editor.draft.role} onChange={e => change('role', e.target.value)} /></label>
              <label className="space-y-1 text-sm">Confirmed status<select required className={field} value={editor.draft.status} onChange={e => change('status', e.target.value as ApplicationStatus)}>
                <option value="">Choose a status</option>{APPLICATION_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
            </div>
            <label className="block space-y-1 text-sm">Notes<textarea className={field} maxLength={2000} rows={3} value={editor.draft.notes} onChange={e => change('notes', e.target.value)} /></label>
            {duplicate && <label className="flex gap-2 text-sm"><input type="checkbox" checked={duplicateConfirmed} onChange={e => setDuplicateConfirmed(e.target.checked)} /> A matching company and role already exists. I confirm this is a separate application.</label>}
            <div className="flex gap-2">
              <button disabled={busy || (duplicate && !duplicateConfirmed)} className="btn-primary rounded-lg px-4 py-2 text-sm disabled:opacity-50" type="submit">{busy ? 'Saving…' : 'Save confirmed record'}</button>
              <button type="button" disabled={busy} onClick={() => setEditor(null)} className="rounded-lg border border-line px-4 py-2 text-sm">Cancel</button>
            </div>
          </form>}
          {!editor && <>
          {(!member||pending.length>0) && <details><summary className="cursor-pointer font-semibold">Email signals to review ({pending.length})</summary>
            <p className="mt-1 text-sm text-muted">Candidates from {demo ? 'fictional email' : member ? 'current Gmail' : 'loaded cached inbox'} metadata. Nothing is tracked automatically.</p>
            {pending.length === 0 ? <p className="mt-3 text-sm text-muted">No untracked signals in these messages.</p> : <ul className="mt-3 space-y-2">
              {pending.map(c => <li key={c.sourceId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel p-3">
                <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{c.subject}</p><p className="mt-1 text-xs text-muted">{c.suggestedStatus || 'Needs review'} · “{c.evidence}”</p></div>
                <div className="flex gap-2">{onOpenThread && <button onClick={() => onOpenThread(c.sourceId)} className="rounded-md border border-line px-3 py-2 text-xs">Read source</button>}
                  <button onClick={() => begin(c)} disabled={busy} className="rounded-md border border-line px-3 py-2 text-xs font-semibold">Review</button></div>
              </li>)}
            </ul>}
          </details>}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Confirmed applications</h2>
            </div>
            {shown.length === 0 ? <p className="rounded-xl border border-line bg-panel p-4 text-sm text-muted">No matching applications.</p> : <ul className="space-y-2">
              {shown.map(r => <li key={r.id} className="rounded-xl border border-line bg-panel p-4">
                <div className="flex flex-wrap justify-between gap-3">
                  <div><p className="break-all text-[19px] font-bold">{r.company}</p><p className="break-all text-sm text-muted">{r.role}</p><p className="mt-1 text-sm font-medium">{r.status}</p></div>
                  <div className="flex items-start gap-2"><button disabled={busy} className="rounded-md border border-line px-3 py-2 text-xs" onClick={() => begin(undefined, r)}>Edit</button><button aria-label={'Delete ' + r.company} disabled={busy} onClick={() => void remove(r)} className="rounded-md border border-line p-2"><Trash2 className="h-4 w-4" /></button></div>
                </div>
                {r.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{r.notes}</p>}
                {r.evidence && <p className="mt-2 text-xs text-muted">Source matched “{r.evidence}” {r.sourceThreadId && onOpenThread && <button onClick={() => onOpenThread(r.sourceThreadId!)} className="underline">Read source</button>}</p>}
                {onCreateFollowUp && <div className="mt-3">
                  {followUpId === r.id ? <form onSubmit={e => void saveFollowUp(e, r)} className="flex flex-wrap items-end gap-2">
                    <label className="space-y-1 text-xs font-medium">Follow-up time (local)<input required type="datetime-local" disabled={followUpBusy} value={followUpDate} onChange={e => setFollowUpDate(e.target.value)} className={field + ' block'} /></label>
                    <button disabled={followUpBusy} type="submit" className="btn-primary rounded-lg px-3 py-2 text-sm disabled:opacity-50">{followUpBusy ? 'Saving…' : 'Save reminder'}</button>
                    <button disabled={followUpBusy} type="button" onClick={() => { setFollowUpId(null); setFollowUpDate(''); }} className="btn-secondary">Cancel</button>
                  </form> : <button disabled={followUpBusy} type="button" className="btn-secondary inline-flex items-center gap-2 px-3 py-1.5 text-xs" onClick={() => { setFollowUpId(r.id); setFollowUpDate(''); setFollowUpStatus(''); }}>
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> Follow up
                  </button>}
                </div>}
                <details className="mt-3 text-xs text-muted"><summary className="cursor-pointer font-medium">Status history ({r.history.length})</summary><ol className="mt-2 space-y-1">{r.history.map((h, i) => <li key={i}>{h.status} · {new Date(h.at).toLocaleString()}</li>)}</ol></details>
              </li>)}
            </ul>}
          </div>
          </>}
        </>}
      </div>
    </section>
  );
}
