// The people who will speak for you: who agreed, when you last asked, and which applications you
// gave each name to. Computed per request from what you recorded; no Claude.

import { addDays, localDay } from "./day.ts";

export const REFEREE_STATUSES = ["to-ask", "asked", "agreed", "declined"] as const;
export type RefereeStatus = (typeof REFEREE_STATUSES)[number];
export const REFEREE_STATUS_LABELS: Record<RefereeStatus, string> = {
  "to-ask": "Not asked yet",
  asked: "Asked, no answer yet",
  agreed: "Agreed",
  declined: "Declined",
};
export const MAX_REFEREES = 30;

/** Days without an answer before an ask is worth repeating. */
export const UNANSWERED_DAYS = 7;
/** Days after which an earlier yes is worth confirming. */
export const STALE_DAYS = 365;
/** This many applications inside the window is a lot to ask of one person. */
export const BUSY_USES = 3;
export const BUSY_DAYS = 30;

export interface RefereeInput {
  name: string;
  /** How they know your work: "Manager at Globex", "Thesis advisor". */
  relation: string;
  /** Email or phone, as you would give it to an employer. */
  contact: string;
  status: RefereeStatus;
  /** When you last asked or checked with them. */
  askedOn: string | null;
  notes: string;
}

export interface Referee extends RefereeInput {
  id: number;
}

/** One application a reference's name was given to. */
export interface RefereeUse {
  refereeId: number;
  jobId: number;
  givenOn: string;
  title: string;
  company: string;
}

/** A validated reference from a form, or the sentence saying what is wrong. */
export function parseReferee(form: URLSearchParams, today = localDay()): RefereeInput | string {
  const line = (k: string, max: number) => (form.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const name = line("name", 80);
  if (!name) return "A reference needs a name.";
  const status = (form.get("status") ?? "to-ask") as RefereeStatus;
  if (!REFEREE_STATUSES.includes(status)) return "Pick where things stand with them.";
  const day = line("askedOn", 10);
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || addDays(day, 0) !== day))
    return "Give the date you last asked as a calendar date.";
  if (day > today) return "The date you last asked cannot be in the future.";
  return {
    name,
    relation: line("relation", 80),
    contact: line("contact", 200),
    status,
    // An ask or an answer with no date is taken to be today's.
    askedOn: day || (status === "to-ask" ? null : today),
    notes: line("notes", 500),
  };
}

export interface RefereeState {
  referee: Referee;
  /** Newest first. */
  uses: RefereeUse[];
  lastGiven: string | null;
  /** Something to do before relying on them, or null. */
  warning: string | null;
}

function warningFor(r: Referee, uses: readonly RefereeUse[], today: string): string | null {
  if (r.status === "asked") {
    const days = r.askedOn ? Math.round((Date.parse(today) - Date.parse(r.askedOn)) / 86_400_000) : 0;
    return days >= UNANSWERED_DAYS ? `No answer in ${days} days; ask again or think of someone else.` : null;
  }
  if (r.status !== "agreed") return null;
  const recent = uses.filter((u) => u.givenOn > addDays(today, -BUSY_DAYS)).length;
  if (recent >= BUSY_USES) return `Given to ${recent} applications in the last ${BUSY_DAYS} days; tell them before giving the name again.`;
  const lastTouch = [r.askedOn, uses[0]?.givenOn].filter(Boolean).sort().pop();
  return lastTouch && lastTouch <= addDays(today, -STALE_DAYS) ? "More than a year since you were in touch about this; check they are still happy to." : null;
}

const ORDER: Record<RefereeStatus, number> = { agreed: 0, asked: 1, "to-ask": 2, declined: 3 };

/**
 * Every reference with where they have been used, agreed ones first and among them those whose
 * name was given longest ago, so the asking is spread around.
 */
export function refereeStates(referees: readonly Referee[], uses: readonly RefereeUse[], today = localDay()): RefereeState[] {
  return referees
    .map((referee) => {
      const own = uses.filter((u) => u.refereeId === referee.id).sort((a, b) => b.givenOn.localeCompare(a.givenOn) || b.jobId - a.jobId);
      return { referee, uses: own, lastGiven: own[0]?.givenOn ?? null, warning: warningFor(referee, own, today) };
    })
    .sort(
      (a, b) =>
        ORDER[a.referee.status] - ORDER[b.referee.status] ||
        (a.lastGiven ?? "").localeCompare(b.lastGiven ?? "") ||
        a.referee.name.localeCompare(b.referee.name),
    );
}

/** A short note telling a reference to expect contact, to copy and send yourself. */
export function headsUpNote(referee: Pick<Referee, "name">, job: { title: string; company: string }, senderName?: string): string {
  const first = referee.name.split(/\s+/)[0] ?? referee.name;
  return [
    `Hi ${first},`,
    "",
    `I gave your name as a reference for the ${job.title} role at ${job.company}, so they may be in touch.`,
    "Thank you for doing this. I can send the posting and my current resume if that would help.",
    "",
    senderName?.trim() ?? "",
  ]
    .join("\n")
    .trimEnd();
}
