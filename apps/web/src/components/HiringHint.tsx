import { hiringHint } from '@mailpulse/shared';

export function HiringHint({subject, snippet}: {subject: string; snippet: string}) {
  const hint = hiringHint(subject, snippet);
  if (!hint) return null;
  return (
    <aside className="signal-panel mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{hint.stage}</strong>
        <span className="text-xs text-muted">Suggested from “{hint.evidence}”</span>
      </div>
      <p className="mt-1">{hint.action}</p>
    </aside>
  );
}
