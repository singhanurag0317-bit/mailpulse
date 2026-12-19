import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_PRIORITY_RULES,
  extractEvents,
  extractMeetingUrl,
  scoreEmail,
} from '../index';

test('scores interview invite with VIP domain rule and star as P1', () => {
  const customRules = [
    ...DEFAULT_PRIORITY_RULES,
    {
      id: 'vip-test',
      type: 'vip_domain' as const,
      pattern: 'example-hiring.org',
      label: 'Target Company',
      category: 'INTERVIEW' as const,
      weight: 35,
      enabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const result = scoreEmail(
    {
      fromEmail: 'hr@example-hiring.org',
      subject: 'Final Round Technical Interview Invitation',
      snippet: 'Join via meet.google.com/abc-defg-hij tomorrow at 3:00 PM',
      isStarred: true,
      isGmailImportant: true,
      labels: ['INBOX', 'IMPORTANT', 'STARRED'],
    },
    customRules
  );

  assert.equal(result.tier, 'P1');
  assert.equal(result.category, 'INTERVIEW');
  assert.ok(result.score >= 80);
});

test('dampens promotional newsletter to NORMAL', () => {
  const result = scoreEmail(
    {
      fromEmail: 'deals@shop.example',
      subject: '50% off everything — limited time offer',
      snippet: 'Use promo code SAVE50. Unsubscribe anytime.',
      labels: ['INBOX', 'CATEGORY_PROMOTIONS'],
    },
    DEFAULT_PRIORITY_RULES
  );

  assert.equal(result.tier, 'NORMAL');
  assert.equal(result.score, 0);
});

test('extracts meeting URL and builds Google Calendar deep-link', () => {
  const text =
    'Your interview is scheduled for Dec 21, 2026 at 3:00 PM on https://meet.google.com/xyz-abcd-efg.';
  assert.equal(extractMeetingUrl(text), 'https://meet.google.com/xyz-abcd-efg');

  const events = extractEvents({
    subject: 'Interview',
    text,
    referenceDateIso: '2026-12-19T04:00:00.000Z',
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].hasTime, true);
  assert.ok(events[0].calendarUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.equal(events[0].meetingUrl, 'https://meet.google.com/xyz-abcd-efg');
});

import { hiringHint } from '../hiring';

for (const [subject, snippet, expected] of [
  ['Interview invitation', 'Delivery failed', 'Delivery failed'],
  ['Application received', 'Please complete the online assessment', 'Assessment'],
  ['APPLICATION RECEIVED', '', 'Application received'],
  ['Your application', 'Schedule a technical round', 'Interview'],
  ['Internship offer', 'Offer withdrawn', 'Review needed'],
  ['Internship offer', 'Read the attached letter', 'Offer'],
  ['Interview scheduled', 'We are not moving forward', 'Rejection'],
  ['Weekly newsletter', 'Coding test tips', null],
  ['Release notes', 'Please review', null],
] as const) {
  test('hiring signal: ' + subject + ' / ' + snippet, () => {
    const result = hiringHint(subject, snippet);
    assert.equal(result?.stage ?? null, expected);
    if (result) assert.ok(result.evidence && result.action);
  });
}
