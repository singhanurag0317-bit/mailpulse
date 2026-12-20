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

import { applicationCandidate, applicationCsv, sameApplication, replyRecipient, type ApplicationRecord } from '../index';

test('application candidate preserves source and evidence, never confirms a record', () => {
  const c = applicationCandidate('source1', 'Application received', 'Thank you for applying');
  assert.equal(c?.sourceId, 'source1');
  assert.equal(c?.suggestedStatus, 'Application received');
  assert.ok(c?.evidence);
  assert.equal(applicationCandidate('source2', 'Interview cancelled', 'New details soon')?.suggestedStatus, null);
  assert.equal(applicationCandidate('source3', 'Weekly newsletter', 'Interview tips'), null);
});
test('tracker duplicate comparison normalizes case and whitespace', () => {
  assert.ok(sameApplication({company:'  Example Labs',role:'Software  Intern'}, {company:'example labs',role:'software intern'}));
  assert.equal(sameApplication({company:'Example',role:'Intern'}, {company:'Example',role:'Engineer'}), false);
});
test('CSV preserves quotes, newline and neutralizes spreadsheet formulas', () => {
  const r: ApplicationRecord = {id:'1',company:' =SUM(1,1)',role:'Engineer "I"',status:'Applied',sourceThreadId:null,evidence:null,notes:'Line 1\nLine 2',history:[],updatedAt:'2026-12-19T00:00:00Z'};
  const csv = applicationCsv([r]);
  assert.ok(csv.includes('"\' =SUM(1,1)"'));
  assert.ok(csv.includes('"Engineer ""I"""'));
  assert.ok(csv.includes('"Line 1\nLine 2"'));
});
test('reply recipient uses last inbound rather than last outgoing owner message', () => {
  const base = {id:'x',gmailMessageId:'x',fromName:'',to:[],subject:'',date:'',bodyText:'',attachments:[]};
  const messages = [{...base,fromEmail:'recruiter@example.com'}, {...base,fromEmail:'owner@example.com'}];
  assert.equal(replyRecipient({accountEmail:'Owner@example.com',messages}), 'recruiter@example.com');
  assert.equal(replyRecipient({accountEmail:'owner@example.com',messages:[{...base,fromEmail:'owner@example.com',to:['Recruiter <recruiter@example.com>']}]}), 'recruiter@example.com');
  assert.equal(replyRecipient({accountEmail:'owner@example.com'}), '');
});
test('extractor rejects impossible dates and invalid times', () => {
  const events = extractEvents({ subject:'Due', text:'Feb 31, 2027; 2027-02-29; 2027-13-01; 2027-12-15 25:01', referenceDateIso:'2026-12-19T04:00:00.000Z' });
  assert.equal(events.length, 0);
});
test('explicit timezone offsets convert to UTC and distinguish minutes', () => {
  const events = extractEvents({ subject:'Interview', text:'2026-12-23 14:30 +05:30, 2026-12-23 14:45 +05:30' });
  assert.equal(events.length, 2);
  assert.equal(events[0].dateIso, '2026-12-23T09:00:00.000Z');
  assert.equal(events[1].dateIso, '2026-12-23T09:15:00.000Z');
  assert.equal(events[0].needsTimezoneReview, false);
});
test('floating times remain visibly unconfirmed instead of assuming server timezone', () => {
  const [event] = extractEvents({subject:'Meeting',text:'2026-12-23 14:30'});
  assert.equal(event.dateIso, '2026-12-23T14:30:00');
  assert.equal(event.needsTimezoneReview, true);
  assert.match(event.displayLabel, /timezone not specified/);
  assert.equal(new URL(event.calendarUrl).searchParams.get('dates'), '20261223T143000/20261223T153000');
});
test('extractor recognizes explicit UTC, date-only, and legitimate zoom hosts', () => {
  const [utc] = extractEvents({subject:'Deadline',text:'2026-12-23T20:30Z'});
  assert.equal(utc.dateIso,'2026-12-23T20:30:00.000Z');
  assert.equal(extractEvents({subject:'Deadline',text:'2026-12-23'})[0].needsTimezoneReview,true);
  assert.equal(extractMeetingUrl('https://evilzoom.us/j/123'),undefined);
  assert.equal(extractMeetingUrl('https://us02web.zoom.us/j/123'),'https://us02web.zoom.us/j/123');
});
