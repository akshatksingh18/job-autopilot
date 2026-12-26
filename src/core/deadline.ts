// The application deadline a posting states. Precision first: a date counts only right after words
// that say applications close then. Computed from the stored text, so nothing is saved.

import type { JobRecord } from "./types.ts";
import { localDay } from "./day.ts";
import { daysUntil } from "./offers.ts";

export interface Deadline {
  /** YYYY-MM-DD */
  date: string;
  /** The words in the posting that gave the date. */
  quote: string;
}

/** Deadlines this close are worth acting on first. */
export const CLOSING_SOON_DAYS = 14;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
const DAY = "\\d{1,2}(?:st|nd|rd|th)?(?!\\d)";

const CUE =
  "(?:apply (?:by|before|no later than)|(?:application|submission) (?:deadline|closing date|close date)|deadline (?:to apply|for applications?)|" +
  "last (?:day|date) to apply|closing date(?: for applications?)?|applications? (?:will )?(?:close[sd]?|(?:are |is |must be )?(?:due|received|submitted)|" +
  "(?:will be |are )?accepted (?:until|through|till))|(?:job )?posting (?:will )?(?:close[sd]?|end date|expires?))";
/** What may stand between the cue and the date: "on", "is", a colon, a weekday, "11:59pm PT on". */
const FILLER =
  "(?:\\s*(?:is|on|by|date|:|-|–|—|,)|\\s+(?:at )?(?:11:59|midnight|5)\\s*(?:p\\.?m\\.?)?(?:\\s*[ECMP][SD]?T)?|" +
  "\\s*(?:mon|tues|wednes|thurs|fri|satur|sun)day,?)*\\s*";
const DATE =
  `(?:(?<m1>${MONTH}),?\\s+(?<d1>${DAY})(?:,?\\s+(?<y1>20\\d\\d))?` +
  `|(?<d2>${DAY})\\s+(?:of\\s+)?(?<m2>${MONTH})(?:,?\\s+(?<y2>20\\d\\d))?` +
  "|(?<y3>20\\d\\d)-(?<m3>\\d\\d)-(?<d3>\\d\\d)" +
  "|(?<a>\\d{1,2})/(?<b>\\d{1,2})/(?<y4>20\\d\\d|\\d\\d)(?!\\d))";
const DEADLINE_RE = new RegExp(`\\b${CUE}${FILLER}${DATE}`, "gi");

function iso(year: number, month: number, day: number): string | undefined {
  const t = new Date(Date.UTC(year, month - 1, day));
  return t.getUTCMonth() === month - 1 && t.getUTCDate() === day ? t.toISOString().slice(0, 10) : undefined;
}

function toDate(g: Record<string, string | undefined>, reference: number): string | undefined {
  if (g.y3) return iso(+g.y3, +g.m3!, +g.d3!);
  if (g.y4) {
    let month = +g.a!;
    let day = +g.b!;
    // US order unless only the other one can be a date.
    if (month > 12) [month, day] = [day, month];
    return iso(g.y4.length === 2 ? 2000 + +g.y4 : +g.y4, month, day);
  }
  const month = MONTHS.indexOf((g.m1 ?? g.m2)!.slice(0, 3).toLowerCase()) + 1;
  const day = parseInt((g.d1 ?? g.d2)!, 10);
  const year = g.y1 ?? g.y2;
  if (year) return iso(+year, month, day);
  // Without a year: the first such date from shortly before the posting appeared.
  const from = new Date(reference - 30 * 86_400_000);
  const same = iso(from.getUTCFullYear(), month, day);
  return same && same >= from.toISOString().slice(0, 10) ? same : iso(from.getUTCFullYear() + 1, month, day);
}

/** The first date that follows the cue (a regular expression source), for text other than postings. */
export function findDatedCue(text: string, cue: string, reference = Date.now()): Deadline | undefined {
  for (const m of text.matchAll(new RegExp(`\\b${cue}${FILLER}${DATE}`, "gi"))) {
    const date = toDate(m.groups!, reference);
    if (date) return { date, quote: m[0].replace(/\s+/g, " ").trim() };
  }
  return undefined;
}

/** Every date in the text with where it stands, for text other than postings. */
export function findDates(text: string, reference = Date.now()): { date: string; start: number; end: number }[] {
  return [...text.matchAll(new RegExp(`(?<![\\w/-])${DATE}`, "gi"))].flatMap((m) => {
    const date = toDate(m.groups!, reference);
    return date ? [{ date, start: m.index, end: m.index + m[0].length }] : [];
  });
}

/** The latest deadline the text states (an extended date follows the original), if any. */
export function findDeadline(text: string, reference = Date.now()): Deadline | undefined {
  let best: Deadline | undefined;
  for (const m of text.matchAll(DEADLINE_RE)) {
    const date = toDate(m.groups!, reference);
    if (date && (!best || date > best.date)) best = { date, quote: m[0].replace(/\s+/g, " ").trim() };
  }
  return best;
}

export function jobDeadline(job: Pick<JobRecord, "description" | "postedAt" | "firstSeen">): Deadline | undefined {
  const ref = Date.parse(job.postedAt ?? job.firstSeen);
  return findDeadline(job.description, Number.isFinite(ref) ? ref : Date.now());
}

/** Whether the posting states a deadline in the next two weeks. */
export function closingSoon(job: Pick<JobRecord, "description" | "postedAt" | "firstSeen">, now: number): boolean {
  const deadline = jobDeadline(job);
  if (!deadline) return false;
  const days = daysUntil(deadline.date, localDay(new Date(now)));
  return days >= 0 && days <= CLOSING_SOON_DAYS;
}

export function deadlineLabel(days: number): string {
  if (days < 0) return "Deadline passed";
  if (days === 0) return "Closes today";
  return days === 1 ? "Closes tomorrow" : `Closes in ${days} days`;
}
