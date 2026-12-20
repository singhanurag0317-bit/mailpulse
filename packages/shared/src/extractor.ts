import { ExtractedEvent } from './types';

const MEETING_URL_REGEX =
  /https?:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[a-z0-9-]+\.)*zoom\.us\/[jJ]\/[0-9?=&a-zA-Z0-9_-]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s)>"']+)/i;

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toGoogleCalendarDateUtc(date: Date, hasTime: boolean, durationMinutes = 60): string {
  if (!hasTime) {
    const start = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const end = `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
    return `${start}/${end}`;
  }
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
      d.getUTCHours()
    )}${pad(d.getUTCMinutes())}00Z`;
  const end = new Date(date.getTime() + durationMinutes * 60_000);
  return `${fmt(date)}/${fmt(end)}`;
}

export function buildGoogleCalendarUrl(opts: {
  title: string;
  date: Date;
  hasTime: boolean;
  details?: string;
  location?: string;
  durationMinutes?: number;
}): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: opts.title,
    dates: toGoogleCalendarDateUtc(opts.date, opts.hasTime, opts.durationMinutes ?? 60),
  });
  if (opts.details) params.set('details', opts.details);
  if (opts.location) params.set('location', opts.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function parseTimeToken(raw: string): { hours: number; minutes: number } | null {
  const m = raw.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (m) {
    let hours = Number(m[1]);
    const minutes = m[2] ? Number(m[2]) : 0;
    const mer = m[3].toLowerCase();
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    if (mer === 'pm' && hours !== 12) hours += 12;
    if (mer === 'am' && hours === 12) hours = 0;
    return { hours, minutes };
  }
  const m24 = raw.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    return { hours: Number(m24[1]), minutes: Number(m24[2]) };
  }
  return null;
}

function formatDisplay(date: Date, hasTime: boolean): string {
  const datePart = date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (!hasTime) return datePart;
  const timePart = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function extractMeetingUrl(text: string): string | undefined {
  const m = text.match(MEETING_URL_REGEX);
  return m ? m[0].replace(/[.,;]+$/, '') : undefined;
}

/**
 * Deterministic extractor for dates, deadlines, interview times, and meeting links.
 * Returns up to 3 de-duplicated candidate events with pre-filled Google Calendar links.
 */
export function extractEvents(opts: {
  subject: string;
  text: string;
  referenceDateIso?: string;
}): ExtractedEvent[] {
  const fullText = `${opts.subject}\n${opts.text}`;
  const reference = opts.referenceDateIso ? new Date(opts.referenceDateIso) : new Date();
  const meetingUrl = extractMeetingUrl(fullText);
  const events: ExtractedEvent[] = [];
  const seenKeys = new Set<string>();

  const pushEvent = (date: Date, hasTime: boolean, sourceText: string, zone?: { label: string; offset: number }) => {
    if (Number.isNaN(date.getTime())) return;
    const wall = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
    const instant = zone && hasTime ? new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()) - zone.offset * 60_000) : date;
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${hasTime ? date.getHours() + ":" + date.getMinutes() : 'd'}`;
    const eventKey = zone && hasTime ? instant.toISOString() : key;
    if (seenKeys.has(eventKey)) return;
    seenKeys.add(eventKey);

    const details = [
      meetingUrl ? `Meeting link: ${meetingUrl}` : '',
      `Extracted from MailPulse: "${sourceText.trim().slice(0, 140)}"`,
    ]
      .filter(Boolean)
      .join('\n\n');

    events.push({
      title: opts.subject.slice(0, 90) || 'Follow-up Reminder',
      dateIso: hasTime
        ? zone ? instant.toISOString() : wall
        : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      hasTime,
      displayLabel: formatDisplay(date, hasTime) + (hasTime ? zone ? ` (${zone.label})` : ' (timezone not specified)' : ' (date only)'),
      needsTimezoneReview: !hasTime || !zone,
      sourceText: sourceText.trim().slice(0, 140),
      meetingUrl,
      calendarUrl: buildGoogleCalendarUrl({
        title: opts.subject.slice(0, 90) || 'Follow-up Reminder',
        date: instant,
        hasTime,
        details,
        location: meetingUrl,
      }),
    });
    if (hasTime && !zone) {
      // Floating times use calendar's own timezone rather than the server's timezone.
      const floating = new URL(events[events.length - 1].calendarUrl);
      const start = wall.replace(/[-:]/g, '');
      const next = new Date(date); next.setMinutes(next.getMinutes() + 60);
      const finish = `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}T${pad(next.getHours())}${pad(next.getMinutes())}00`;
      floating.searchParams.set('dates', `${start}/${finish}`);
      events[events.length - 1].calendarUrl = floating.toString();
    }
  };

  function zoneAfter(match: RegExpExecArray, hasTime: boolean) {
    if (!hasTime) return undefined;
    const suffix = fullText.slice(match.index + match[0].length);
    const z = suffix.match(/^\s*(?:(UTC|GMT)\s*)?([+-])(\d{2}):?(\d{2})(?!\d)|^\s*(Z|UTC|GMT)\b/i);
    if (!z) return undefined;
    if (z[5]) return { label: z[5].toUpperCase(), offset: 0 };
    const hours = Number(z[3]), minutes = Number(z[4]);
    if (hours > 14 || minutes > 59 || (hours === 14 && minutes)) return undefined;
    return { label: z[0].trim(), offset: (z[2] === '-' ? -1 : 1) * (hours * 60 + minutes) };
  }

  function validDate(date: Date, year: number, month: number, day: number) {
    return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;
  }

  // Pattern 1: "Dec 21, 2026 at 3:00 PM" / "21 Dec at 10:30 AM" / "January 5"
  const monthNameFirst =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?(?:\s*(?:at|@|,|-)?\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|(?:[01]?\d|2[0-3]):[0-5]\d))?/gi;
  let m: RegExpExecArray | null;
  while ((m = monthNameFirst.exec(fullText)) !== null && events.length < 3) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    const day = Number(m[2]);
    let year = m[3] ? Number(m[3]) : reference.getFullYear();
    const time = m[4] ? parseTimeToken(m[4]) : null;
    if (day < 1 || day > 31) continue;
    const d = new Date(year, month, day, time?.hours ?? 9, time?.minutes ?? 0, 0, 0);
    if (!validDate(d, year, month, day) || (m[4] && !time)) continue;
    if (!m[3] && d.getTime() < reference.getTime() - 24 * 3600_000) {
      d.setFullYear(year + 1);
      if (!validDate(d, year + 1, month, day)) continue;
    }
    pushEvent(d, Boolean(time), m[0], zoneAfter(m, !!time));
  }

  // Pattern 2: "21 Dec 2026 14:30" / "22 December at 2pm"
  const dayFirst =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:,?\s*(\d{4}))?(?:\s*(?:at|@|,|-)?\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|(?:[01]?\d|2[0-3]):[0-5]\d))?/gi;
  while ((m = dayFirst.exec(fullText)) !== null && events.length < 3) {
    const day = Number(m[1]);
    const month = MONTH_MAP[m[2].toLowerCase()];
    const year = m[3] ? Number(m[3]) : reference.getFullYear();
    const time = m[4] ? parseTimeToken(m[4]) : null;
    if (day < 1 || day > 31) continue;
    const d = new Date(year, month, day, time?.hours ?? 9, time?.minutes ?? 0, 0, 0);
    if (!validDate(d, year, month, day) || (m[4] && !time)) continue;
    if (!m[3] && d.getTime() < reference.getTime() - 24 * 3600_000) {
      d.setFullYear(year + 1);
      if (!validDate(d, year + 1, month, day)) continue;
    }
    pushEvent(d, Boolean(time), m[0], zoneAfter(m, !!time));
  }

  // Pattern 3: ISO date "2026-12-23" with optional time
  const isoRegex = /\b(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}:\d{2}(?::[0-5]\d)?(?:\s*(?:am|pm))?))?(?!\d)/gi;
  while ((m = isoRegex.exec(fullText)) !== null && events.length < 3) {
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const time = m[4] ? parseTimeToken(m[4]) : null;
    const d = new Date(year, month, day, time?.hours ?? 9, time?.minutes ?? 0, 0, 0);
    if (!validDate(d, year, month, day) || (m[4] && !time)) continue;
    pushEvent(d, Boolean(time), m[0], zoneAfter(m, !!time));
  }

  // Pattern 4: Relative "tomorrow at 4 PM" / "today by 6:00 PM"
  const relRegex = /\b(today|tomorrow)(?:\s*(?:at|by|@)?\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|(?:[01]?\d|2[0-3]):[0-5]\d))?/gi;
  while ((m = relRegex.exec(fullText)) !== null && events.length < 3) {
    const base = new Date(reference);
    if (m[1].toLowerCase() === 'tomorrow') base.setDate(base.getDate() + 1);
    const time = m[2] ? parseTimeToken(m[2]) : null;
    if (time) {
      base.setHours(time.hours, time.minutes, 0, 0);
    } else if (!m[2]) {
      // Skip bare "today"/"tomorrow" unless near deadline/interview/meeting words
      const idx = m.index;
      const window = fullText.slice(Math.max(0, idx - 35), idx + 45).toLowerCase();
      if (!/(deadline|due|interview|call|meeting|submit|eod|round)/.test(window)) continue;
      base.setHours(17, 0, 0, 0);
    }
    if (m[2] && !time) continue;
    pushEvent(base, Boolean(time), m[0], zoneAfter(m, !!time));
  }

  return events;
}
