import type { ReactNode } from 'react';

export function Policy({title, children}: {title: string; children: ReactNode}) {
  return (
    <article className="mx-auto max-w-2xl break-words text-base leading-7 text-muted [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_p]:mb-4">
      <h1 className="mb-3 text-4xl font-bold tracking-tight text-ink sm:text-5xl">{title}</h1>
      <p className="text-sm">MailPulse · Updated 26 December 2026</p>
      {children}
      <h2>Contact</h2>
      <p>For questions, access issues or deletion requests, email Anurag Singh at <a href="mailto:singhanurag0317@gmail.com">singhanurag0317@gmail.com</a>. Please leave out passwords, access keys and email contents.</p>
    </article>
  );
}
