import type { Metadata } from 'next';
import { scoreEmail } from '@mailpulse/shared';
import { SampleInbox } from './sample-inbox';

export const metadata: Metadata = {
  title: 'Sample inbox | MailPulse',
  description: 'Try MailPulse’s rule-based prioritization on fictional emails. No account needed.',
};

const examples = [
  {
    fromEmail: 'hiring@studio.example',
    fromName: 'Studio Hiring',
    subject: 'Interview invitation: frontend internship',
    snippet: 'We reviewed your application and would like to schedule a technical round.',
  },
  {
    fromEmail: 'team@project.example',
    fromName: 'Project Team',
    subject: 'Action required: review the release notes',
    snippet: 'Please check the notes before we publish them.',
  },
  {
    fromEmail: 'digest@weekly.example',
    fromName: 'Weekly Digest',
    subject: 'Your weekly reading list',
    snippet: 'Here are this week’s articles. Unsubscribe at any time.',
    labels: ['CATEGORY_PROMOTIONS'],
  },
];

export default function DemoPage() {
  const messages = examples.map((email) => ({ ...email, priority: scoreEmail(email) }))
    .sort((a, b) => b.priority.score - a.priority.score);

  return <SampleInbox messages={messages} />;
}
