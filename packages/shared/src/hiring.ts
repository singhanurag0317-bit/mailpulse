// A hint for human review. Never changes an application or sends a reply.
const signals = [
  ['Delivery failed', /\b(delivery status notification \(failure\)|address not found|undeliverable|delivery failed|recipient address rejected)/i,
    'Check the address and find an official alternative before counting this application.'],
  ['Review needed', /\b(interview (?:has been )?cancelled|interview canceled|offer (?:was )?(?:withdrawn|rescinded)|no longer hiring|not an offer|not shortlisted)\b/i,
    'Read the latest update before changing your plans.'],
  ['Rejection', /\b(not (?:be )?(?:moving|proceeding) forward|not selected|decided to pursue other candidates|unsuccessful application)\b/i,
    'Confirm the role and record the outcome.'],
  ['Offer', /\b(offer letter|pleased to offer you|employment offer|internship offer)\b/i,
    'Verify the sender, terms and response deadline.'],
  ['Interview', /\b(interview (?:invitation|scheduled|confirmation|slot)|schedule (?:an? |your )?(?:technical round|interview)|invite you to (?:an? |the )?interview)\b/i,
    'Confirm the time zone, meeting link and interview format.'],
  ['Assessment', /\b(coding (?:test|assessment)|online assessment|take[ -]home assignment|technical assessment)\b/i,
    'Check the deadline, duration and allowed tools.'],
  ['Application received', /\b(application received|received your application|thank you for applying|application submitted)\b/i,
    'Save the confirmation and check for an application ID.'],
] as const;

export function hiringHint(subject: string, snippet: string) {
  const text = (subject + ' ' + snippet).replace(/\s+/g, ' ').trim();
  for (const [stage, pattern, action] of signals) {
    const match = text.match(pattern);
    if (!match) continue;
    if (stage !== 'Delivery failed' && /\b(newsletter|unsubscribe|interview tips|practice questions|webinar|course)\b/i.test(text)) return null;
    return { stage, action, evidence: match[0] };
  }
  return null;
}
