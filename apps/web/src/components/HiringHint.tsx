import { hiringHint } from '@mailpulse/shared';

export function HiringHint({subject, snippet}: {subject: string; snippet: string}) {
  const hint = hiringHint(subject, snippet);
  if (!hint) return null;
  return (
    <aside className="mt-3 rounded-lg border border-sky-400/40 bg-sky-400/10 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{hint.stage}</strong>
        <span className="text-xs opacity-80">Suggested from “{hint.evidence}”</span>
      </div>
      <p className="mt-1">{hint.action}</p>
    </aside>
  );
}
