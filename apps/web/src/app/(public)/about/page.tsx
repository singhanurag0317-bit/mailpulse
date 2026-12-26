import { ArrowRight, Bell, Inbox, CalendarCheck } from 'lucide-react';

export const metadata = {
  title: 'MailPulse | One inbox for your Gmail accounts',
  description: 'See how MailPulse organizes Gmail conversations, tracks applications and sends Android alerts. Try the sample inbox without connecting Google.',
};

const features = [
  [Inbox, 'Find important mail', 'View all accounts together or filter by mailbox. Search conversations and use your own rules to highlight important senders.'],
  [CalendarCheck, 'Track applications', 'Keep an interview invitation with its job application, review dates found in messages and set reminders to follow up.'],
  [Bell, 'Get Android alerts', 'Choose whether to receive new mail alerts. A short preview shows the sender, subject and part of the message.'],
] as const;

export default function About() {
  return (
    <>
      <p className="mb-4 text-sm font-semibold text-accent">MailPulse for web and Android</p>
      <h1 className="max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-6xl">One inbox for your Gmail accounts</h1>
      <p className="mt-5 max-w-2xl text-lg leading-8 text-muted">See which address received a message, reply from the right account and keep track of your next follow-up.</p>
      <a href="/demo" className="btn-primary mt-7 inline-flex items-center gap-3 rounded-lg px-5 py-3 font-semibold">
        Try the sample inbox <ArrowRight aria-hidden size={18} />
      </a>
      <p className="mt-3 text-sm text-muted">Explore fictional messages without signing in.</p>
      <section aria-label="Features" className="my-12 grid gap-5 sm:grid-cols-3">
        {features.map(([Icon, name, text]) => (
          <article key={name} className="rounded-xl border border-line bg-panel p-5">
            <Icon aria-hidden className="mb-5 text-accent" />
            <h2 className="text-lg font-semibold">{name}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{text}</p>
          </article>
        ))}
      </section>
      <h2 className="text-2xl font-bold tracking-tight">How Gmail access works</h2>
      <p className="mt-3 max-w-3xl leading-7 text-muted">This private workspace is for one owner. After unlocking it, the owner can connect their accounts through Google. MailPulse uses Gmail access to read and organize messages, change labels, archive or trash mail and send replies or new messages. The owner can disconnect each account separately.</p>
      <a href="/privacy" className="mt-4 inline-block font-semibold text-accent underline underline-offset-4">Read the privacy policy</a>
    </>
  );
}
