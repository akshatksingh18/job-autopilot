// The latest day the user can start work: whether postings and offers fit it, and the last day an
// application is likely to lead to a job by then. Deterministic; nothing is stored or sent.

import { addDays, dayOf, dayText } from "./day.ts";
import type { AppHistory } from "./insights.ts";
import { daysUntil, type OfferRow } from "./offers.ts";

export interface StatedStart {
  /** The earliest day the posting's words allow, YYYY-MM-DD. */
  from: string;
  quote: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SEASONS: Record<string, string> = { winter: "01", spring: "03", summer: "06", fall: "09", autumn: "09" };

const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december|(?:jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\b\\.?)";
const DATE =
  `(?:(?:early|mid|late)[- ]?\\s*)?(?:(?<month>${MONTH})(?:\\s*(?:/|or|to|-|–)\\s*${MONTH})?(?:\\s+(?<day>\\d{1,2})(?:st|nd|rd|th)?)?,?(?:\\s+of)?\\s+(?<year>20\\d\\d)` +
  "|(?<season>winter|spring|summer|fall|autumn)(?:\\s+of)?\\s+(?<seasonYear>20\\d\\d)" +
  "|(?<iso>20\\d\\d-\\d\\d-\\d\\d))";

// What may introduce the date. "by" and "no later than" are left out on purpose: they set the latest
// start, which never makes a job too late.
const CUES = [
  "(?:start(?:ing)?|commencement) dates?",
  "(?:able|available|expected|ready|required) to (?:start|begin)(?: work(?:ing)?)?(?: full[- ]time)?",
  "(?:this )?(?:role|position|program|job|internship) (?:will )?(?:starts?|begins?|commences?)",
  "(?:internship|role|position|program|cohort),? (?:is )?starting",
  // A line of its own: "Starts January 2027".
  "(?<=(?:^|\\n)[ \\t•*-]{0,4})starts",
];
const FILLER = "(?:\\s*(?:[:(\\-–—,]|\\b(?:is|are|of|for|in|on|will be|would be|approximately|around|anticipated|expected|this (?:role|position)|the (?:role|position))\\b))*\\s*";
const CUE_RE = new RegExp(`\\b(?:${CUES.join("|")})${FILLER}${DATE}`, "gi");
/** A further choice right after the first: "June 2027 or January 2028". */
const MORE_RE = new RegExp(`^\\s*(?:,\\s*(?:or|and)?|or\\b|and\\b|/)\\s*${DATE}`, "i");

function toDay(g: Record<string, string | undefined>): string | undefined {
  const text = g.iso
    ? g.iso
    : g.season
      ? `${g.seasonYear}-${SEASONS[g.season.toLowerCase()]}-01`
      : `${g.year}-${String(MONTHS.indexOf(g.month!.slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${(g.day ?? "1").padStart(2, "0")}`;
  const t = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === text ? text : undefined;
}

/** The earliest start the text states, over every choice it offers. */
export function findStartDate(text: string): StatedStart | undefined {
  let best: StatedStart | undefined;
  for (const m of text.matchAll(CUE_RE)) {
    const days = [toDay(m.groups!)];
    let end = m.index + m[0].length;
    for (let more = MORE_RE.exec(text.slice(end, end + 60)); more; more = MORE_RE.exec(text.slice(end, end + 60))) {
      days.push(toDay(more.groups!));
      end += more[0].length;
    }
    const quote = text.slice(m.index, end).replace(/\s+/g, " ").trim();
    for (const from of days) if (from && (!best || from < best.from)) best = { from, quote };
  }
  return best;
}

/** The posting's stated start when it is after the latest day the user can start. */
export function startsTooLate(job: { description: string }, startBy: string | undefined): StatedStart | undefined {
  if (!startBy) return undefined;
  const s = findStartDate(job.description);
  return s && s.from > startBy ? s : undefined;
}

/** Used until the user's own history has enough to go on. */
export const ASSUMED_TO_OFFER = 56;
export const ASSUMED_TO_START = 21;
const ENOUGH = 2;

export interface Lead {
  days: number;
  /** How many of the user's own cases the figure is the median of; 0 when it is assumed. */
  from: number;
}

export interface StartPlan {
  startBy: string;
  /** Days from today; negative once past. */
  daysLeft: number;
  toOffer: Lead;
  toStart: Lead;
  /** Applications sent after this day are unlikely to have someone working by `startBy`. */
  applyBy: string;
  /** Applications at screening or interviewing. */
  live: number;
  accepted: boolean;
  /** Open or accepted offers whose start is after `startBy`. */
  late: OfferRow[];
}

function lead(values: number[], assumed: number): Lead {
  if (values.length < ENOUGH) return { days: assumed, from: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return { days: Math.round(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2), from: sorted.length };
}

/**
 * Undefined without a date to meet, or once an accepted offer starts in time. Lead times are the
 * medians of the user's own applications and offers.
 */
export function startPlan(startBy: string | undefined, today: string, histories: AppHistory[], offers: OfferRow[]): StartPlan | undefined {
  if (!startBy) return undefined;
  const late = offers
    .filter((o) => (o.stage === "offer" || o.stage === "accepted") && o.startDate !== null && o.startDate > startBy)
    .sort((a, b) => a.startDate!.localeCompare(b.startDate!) || a.jobId - b.jobId);
  const accepted = histories.filter((h) => h.stage === "accepted");
  const startOf = new Map(offers.map((o) => [o.jobId, o.startDate]));
  if (accepted.some((h) => (startOf.get(h.jobId) ?? "9") <= startBy)) return undefined;

  const offeredOn = new Map<number, string>();
  const toOffer: number[] = [];
  for (const h of histories) {
    const at = h.events.find((e) => e.stage === "offer")?.at;
    if (!at) continue;
    offeredOn.set(h.jobId, dayOf(at));
    if (h.appliedAt) toOffer.push(Math.max(0, daysUntil(dayOf(at), dayOf(h.appliedAt))));
  }
  // `daysUntil(date, today)` counts from its second argument to its first.
  const toStart = offers.flatMap((o) => {
    const at = offeredOn.get(o.jobId);
    return at && o.startDate && o.startDate >= at ? [daysUntil(o.startDate, at)] : [];
  });
  const offer = lead(toOffer, ASSUMED_TO_OFFER);
  const start = lead(toStart, ASSUMED_TO_START);
  return {
    startBy,
    daysLeft: daysUntil(startBy, today),
    toOffer: offer,
    toStart: start,
    applyBy: addDays(startBy, -(offer.days + start.days)),
    live: histories.filter((h) => h.stage === "screening" || h.stage === "interviewing").length,
    accepted: accepted.length > 0,
    late,
  };
}

const span = (days: number) => (days >= 14 ? `${Math.round(days / 7)} weeks` : `${days} day${days === 1 ? "" : "s"}`);
const basis = (l: Lead, what: string) => (l.from ? `your median over ${l.from} ${what}` : "assumed");

/** The plan in sentences, the most pressing first. */
export function startLines(p: StartPlan, today: string): string[] {
  const out: string[] = [];
  for (const o of p.late) out.push(`The ${o.company} offer starts ${dayText(o.startDate!)}, after your date; ask whether it can move earlier.`);
  if (p.accepted) {
    if (!p.late.length) out.push("Record the accepted offer's start date to check it against yours.");
    return out;
  }
  if (p.daysLeft < 0) {
    out.push(`Your latest start date, ${dayText(p.startBy)}, has passed. Change or clear it on Profile.`);
    return out;
  }
  out.push(`${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} until the latest day you can start (${dayText(p.startBy)}).`);
  const how = `${span(p.toOffer.days)} from applying to an offer (${basis(p.toOffer, "offers")}) and ${span(p.toStart.days)} from an offer to starting (${basis(p.toStart, "offers")})`;
  out.push(
    p.applyBy >= today
      ? `Apply by ${dayText(p.applyBy)} to be on time, allowing ${how}.`
      : `Allowing ${how}, applications sent now would usually start late: favour employers that hire quickly, and ask about an early start.`,
  );
  if (p.live) out.push(`${p.live} application${p.live === 1 ? " is" : "s are"} at screening or interviewing.`);
  return out;
}
