// Reads a pasted email from an employer by fixed phrases: what it is, when an online assessment is
// due, and which tracked application it is about. Pure functions; the message is never stored or
// sent, and nothing changes until the user confirms what was read.

import { addDays, localDay } from "./day.ts";
import { findDatedCue, findDates } from "./deadline.ts";
import type { InterviewKind } from "./interviews.ts";
import { readRejection } from "./outcomes.ts";
import { normalizeText } from "./text.ts";
import type { Stage } from "./types.ts";
import { employerKey } from "../sources/h1b.ts";
import { convertStamp, findZone, localZone, type Zone } from "./zones.ts";

export const MAIL_KINDS = {
  rejection: "A rejection",
  offer: "An offer",
  assessment: "An online assessment",
  interview: "An interview or call invitation",
  received: "A confirmation that they got the application",
  unknown: "Nothing the app recognises",
} as const;
export type MailKind = keyof typeof MAIL_KINDS;

export interface AssessmentDue {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** Local HH:MM. */
  time: string;
  /** The words that gave it. */
  quote: string;
  /** The zone the email gave the time in, when `date` and `time` were converted from it. */
  zone?: Zone;
}

/** What the message says about an interview; only what it states plainly, each to be checked. */
export interface InvitedRound {
  /** YYYY-MM-DD, when the message names one day ahead and no other. */
  date?: string | undefined;
  /** HH:MM in the zone the message uses, when one time stands beside that day. */
  time?: string | undefined;
  minutes?: number | undefined;
  kind?: InterviewKind | undefined;
  /** The video call's link. */
  location?: string | undefined;
}

export interface MailReading {
  kind: MailKind;
  /** The sentence that says what the message is; empty when unknown. */
  quote: string;
  due?: AssessmentDue | undefined;
  /** The first time zone the message states. */
  zone?: Zone | undefined;
  /** Read for an invitation, and for a message of no known kind in case it is one. */
  round?: InvitedRound | undefined;
}

const MAX_MESSAGE = 20_000;

const sentencesOf = (message: string): string[] =>
  message
    .slice(0, MAX_MESSAGE)
    .split(/(?<=[.!?])\s+|\n\s*\n/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean);

// "If we decide not to move forward" and "you may be asked to complete a test" report nothing yet.
const IF_CLAUSE = /^(?:candidates|applicants|those|anyone|only)\b|\bif (?:unsuccessful|you(?: have|'ve|’ve| are|'re|’re| were)(?: not)?(?: been)? (?:selected|shortlisted|successful|unsuccessful)|your|there is|we (?:decide|find|determine|choose)|selected|you(?:'re|’re| are)? (?:not )?(?:selected|shortlisted|a (?:good |strong )?(?:fit|match))|you (?:do not|don't|don’t) hear)\b/i;
const HEDGE_BEFORE = /\b(?:whether|in case|unless|may|might|should (?:we|your))\b/i;

function firstSaying(sentences: string[], cue: RegExp, also?: RegExp): string | undefined {
  return sentences.find((s) => {
    const m = cue.exec(s);
    return m !== null && !IF_CLAUSE.test(s) && !HEDGE_BEFORE.test(s.slice(0, m.index)) && (!also || also.test(s));
  });
}

const DECLINE =
  /\b(?:(?:not|won't|won’t) (?:to )?(?:be )?(?:mov(?:e|ing)|proceed(?:ing)?|progress(?:ing)?|tak(?:e|ing)) (?:forward|further|ahead|with|your application|your candidacy)|(?:(?:decided|chosen|chose|elected|opted) to (?:move|go|proceed|continue)(?: forward| ahead)?|went|gone|going) with (?:(?:an? )?(?:other|another|internal|different|stronger) (?:candidate|applicant)|(?:an? )?(?:candidate|applicant)s? (?:whose|who|that|with)\b)|decided (?:to )?(?:move forward|moving forward|proceed|pursue)(?: with)? (?:other|another)|pursue other (?:candidates|applicants)|(?:were|was|have|has)(?: not|n't|n’t)(?: been)? (?:selected|shortlisted|successful)|(?:was|were|been) unsuccessful|not (?:been )?selected (?:for|to)|unable to (?:offer you|move forward)|(?:position|role|requisition) has (?:now )?been (?:filled|cancell?ed|closed)|no longer (?:under consideration|being considered))\b/i;
const OFFER = /\b(?:(?:pleased|excited|happy|delighted|thrilled) to (?:offer you|extend (?:you )?(?:an?|our|the) (?:formal |verbal )?offer)|(?:attached|enclosed) (?:is |you(?:'|’)ll find )?your offer|your offer letter)\b/i;
const ASSESSMENT = /\b(?:(?:online|technical|skills?|coding) (?:assessment|challenge|test|exercise)|take[- ]?home (?:assignment|assessment|challenge|exercise|test|project)|hacker ?rank|code ?signal|codility)\b/i;
const ASKED_TO = /\b(?:complete|completing|invit\w*|take|finish|submit|link|start|next step)\b/i;
const INTERVIEW =
  /\b(?:(?:schedule|set up|book|arrange)\b[^.!?]{0,60}\b(?:interview|call|chat|conversation|phone screen|screen|meeting)|(?:like|love|want) to (?:invite you to|interview you|speak with you|chat with you|meet with you)|invit(?:e|ing) you (?:to|for) (?:an? )?(?:[\w-]+ ){0,3}(?:interview|call|chat|screen|onsite)|(?:share|send)(?: us| me)? your availability|(?:interview|call) (?:is |has been )?(?:confirmed|scheduled))\b/i;
const RECEIVED = /\b(?:thank(?:s| you) for (?:applying|your application|submitting your application)|we(?:'ve|’ve| have)? received your (?:application|resume)|your application (?:has been |was )?(?:successfully )?(?:received|submitted))\b/i;

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14 };
const WITHIN =
  /\b(?:within|in the next|you(?: will|'ll|’ll)? have|expires? in|valid for|available for|open for)\s+(?:the next\s+)?(\d{1,3}|one|two|three|four|five|six|seven|ten|fourteen)(?:\s*\(\d+\))?\s+(?:(business|working|calendar)\s+)?(day|hour)s?\b/i;
const BY = "(?:by|before|no later than|due(?: date)?(?: is)?|until|deadline(?: is| of)?|expires?(?: on)?)";
const CLOCK = /\b(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?\s?m\b\.?/i;

const two = (n: number) => String(n).padStart(2, "0");

function addBusinessDays(day: string, n: number): string {
  let d = day;
  for (let left = n; left > 0; ) {
    d = addDays(d, 1);
    const weekday = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) left--;
  }
  return d;
}

/** When an assessment is due, from a stated date or a "within N days" counted from now. */
export function assessmentDue(sentences: string[], now: Date): AssessmentDue | undefined {
  for (const s of sentences) {
    const dated = findDatedCue(s, BY, now.getTime());
    if (!dated) continue;
    const clock = CLOCK.exec(s);
    const hour = clock ? (Number(clock[1]) % 12) + (clock[3]!.toLowerCase() === "p" ? 12 : 0) : 23;
    const time = clock && Number(clock[1]) <= 12 ? `${two(hour)}:${clock[2] ?? "00"}` : "23:59";
    const zone = findZone(s);
    if (!zone || zone === localZone()) return { date: dated.date, time, quote: s.slice(0, 300) };
    const local = convertStamp(`${dated.date}T${time}`, zone, undefined);
    return { date: local.slice(0, 10), time: local.slice(11), quote: s.slice(0, 300), zone };
  }
  for (const s of sentences) {
    const m = WITHIN.exec(s);
    if (!m) continue;
    const n = NUMBER_WORDS[m[1]!.toLowerCase()] ?? Number(m[1]);
    const clock = `${two(now.getHours())}:${two(now.getMinutes())}`;
    if (m[3]!.toLowerCase() === "hour") {
      const at = new Date(now.getTime() + n * 3_600_000);
      return { date: localDay(at), time: `${two(at.getHours())}:${two(at.getMinutes())}`, quote: s.slice(0, 300) };
    }
    const business = m[2] !== undefined && m[2].toLowerCase() !== "calendar";
    const today = localDay(now);
    return { date: business ? addBusinessDays(today, n) : addDays(today, n), time: clock, quote: s.slice(0, 300) };
  }
  return undefined;
}

const TIME = String.raw`(\d{1,2})(?::([0-5]\d))?`;
const HALF = String.raw`\s*([ap])\.?\s?m\b\.?`;
/** "2:00 - 2:45 PM", "2 PM to 3 PM", "2:00 PM" or "14:00". */
const TIMES = new RegExp(String.raw`(?<![\d:/$-])${TIME}(?:${HALF})?\s*(?:-|–|—|to|until)\s*${TIME}${HALF}|(?<![\d:/$-])${TIME}${HALF}|(?<![\d:/$-])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])`, "gi");
const NOT_THE_DAY = /\b(?:by|before|no later than|until)\s+(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s*)?$/i;
const LENGTH = /\b(?:(\d{2,3})[\s-]*min(?:ute)?s?|(an|one|1)[\s-]*(?:hour|hr))\b/i;
const VIDEO_LINK = /https:\/\/(?:[\w-]+\.)*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com)\/[^\s<>"')\]]+/i;
const ROUND_KINDS: [InterviewKind, RegExp][] = [
  ["final", /\bfinal[\s-](?:round|stage|interview)/i],
  ["onsite", /\bon-?site (?:interview|round|loop|visit)|\binterview (?:loop|panel)|\bpanel interview/i],
  ["hiring_manager", /\b(?:with|meet|speak to) (?:the |our |your )?hiring manager|\bhiring manager (?:interview|call|round|screen|chat)/i],
  ["technical", /\b(?:technical|coding|system design)[\s-](?:phone |video )?(?:interview|screen|round|call|session|discussion)/i],
  ["screen", /\b(?:phone|recruiter|initial|introductory|intro)[\s-](?:screen|call|chat|interview|conversation)/i],
];

const minutesOf = (hour: string, minute: string | undefined, half: string) => ((Number(hour) % 12) + (half.toLowerCase() === "p" ? 12 : 0)) * 60 + Number(minute ?? 0);

/** The times in a stretch of text, in minutes after midnight, with the length when an end is given. */
function timesIn(text: string): { at: number; minutes?: number }[] {
  return [...text.matchAll(TIMES)].flatMap((m) => {
    if (m[10] !== undefined) return [{ at: Number(m[10]) * 60 + Number(m[11]) }];
    if (Number(m[1] ?? m[7]) > 12 || Number(m[4] ?? 0) > 12) return [];
    if (m[7] !== undefined) return [{ at: minutesOf(m[7], m[8], m[9]!) }];
    const end = minutesOf(m[4]!, m[5], m[6]!);
    let at = minutesOf(m[1]!, m[2], m[3] ?? m[6]!);
    // "11:30 - 12:15 PM" starts in the morning.
    if (at >= end && !m[3]) at -= 720;
    return at >= 0 && end > at ? [{ at, minutes: end - at }] : [];
  });
}

/** One day ahead with one time beside it; several days or times are choices offered, so they are left to the user. */
export function invitedRound(message: string, now: Date): InvitedRound {
  const today = localDay(now);
  const ahead = findDates(message, now.getTime()).filter((d) => d.date > today && !NOT_THE_DAY.test(message.slice(0, d.start)));
  const day = new Set(ahead.map((d) => d.date)).size === 1 ? ahead[0]! : undefined;
  const beside = day ? timesIn(`${message.slice(Math.max(0, day.start - 45), day.start).split("\n").at(-1)!}\n${message.slice(day.end, day.end + 80)}`) : [];
  const time = beside.length === 1 ? beside[0]! : undefined;
  const long = LENGTH.exec(message);
  return {
    date: day?.date,
    time: time && `${two(Math.floor(time.at / 60))}:${two(time.at % 60)}`,
    minutes: time?.minutes ?? (long ? Number(long[1] ?? 60) : undefined),
    kind: ROUND_KINDS.find(([, re]) => re.test(message))?.[0],
    location: VIDEO_LINK.exec(message)?.[0].replace(/[.,;]+$/, ""),
  };
}

/** What the message is, most consequential first: a rejection often also thanks you for applying. */
export function readMail(message: string, now = new Date()): MailReading {
  const sentences = sentencesOf(message);
  const declined = firstSaying(sentences, DECLINE);
  if (declined) return { kind: "rejection", quote: (readRejection(message).quote || declined).slice(0, 300) };
  const offer = firstSaying(sentences, OFFER);
  if (offer) return { kind: "offer", quote: offer.slice(0, 300) };
  const assessment = firstSaying(sentences, ASSESSMENT, ASKED_TO);
  if (assessment) return { kind: "assessment", quote: assessment.slice(0, 300), due: assessmentDue(sentences, now) };
  const interview = firstSaying(sentences, INTERVIEW);
  const text = message.slice(0, MAX_MESSAGE);
  const invited = () => ({ zone: findZone(text), round: invitedRound(text, now) });
  if (interview) return { kind: "interview", quote: interview.slice(0, 300), ...invited() };
  const received = firstSaying(sentences, RECEIVED);
  if (received) return { kind: "received", quote: received.slice(0, 300) };
  return { kind: "unknown", quote: "", ...invited() };
}

/** Stages an employer's email can still change. */
export const MAIL_STAGES: readonly Stage[] = ["saved", "applying", "applied", "screening", "interviewing", "offer", "ghosted"];

export interface MailCandidate {
  jobId: number;
  title: string;
  company: string;
  stage: Stage;
}

export interface MailMatches<T> {
  /** Applications whose employer the message names, those naming the job title first. */
  named: (T & { titled: boolean })[];
  others: T[];
}

/** The employer's name as whole words in the text, or as a label of a sender's mail domain. */
export function matchApplications<T extends MailCandidate>(message: string, apps: T[]): MailMatches<T> {
  const text = message.slice(0, MAX_MESSAGE);
  const words = ` ${employerKey(text)} `;
  const domains = new Set([...text.toLowerCase().matchAll(/@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g)].flatMap((m) => m[1]!.split(".").slice(0, -1)));
  const flat = (s: string) => ` ${normalizeText(s).replace(/[.]/g, " ").replace(/\s+/g, " ").trim()} `;
  const titles = flat(text);
  const named: (T & { titled: boolean })[] = [];
  const others: T[] = [];
  for (const a of apps) {
    const key = employerKey(a.company);
    if (key.length >= 2 && (words.includes(` ${key} `) || domains.has(key.replace(/ /g, "")))) {
      named.push({ ...a, titled: titles.includes(flat(a.title)) });
    } else others.push(a);
  }
  named.sort((a, b) => Number(b.titled) - Number(a.titled));
  return { named, others };
}
