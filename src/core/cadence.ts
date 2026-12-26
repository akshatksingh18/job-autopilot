// Follow-up cadence: how long an application has been quiet and what a sensible next nudge is.
// Pure and deterministic; nothing is sent. Applied jobs quiet for `staleDays` are left to the
// "likely ghosted" list, so the two never overlap.

import { roundAhead, type AppHistory, type StageWait } from "./insights.ts";
import { dayOf, letterDay, localDay } from "./day.ts";
import { firstName } from "./recruiter.ts";

export type NudgeKind = "first" | "second" | "status" | "timeline" | "promised" | "stalled" | "close";

export interface Nudge {
  history: AppHistory;
  /** Whole days since the application last changed. */
  quietDays: number;
  kind: NudgeKind;
  /** Follow-ups already recorded since the application reached its current stage. */
  sent: number;
  /** One line telling the user what to do next. */
  advice: string;
}

/** Days of quiet before the first nudge, by stage. */
const FIRST_NUDGE: Record<string, number> = { applied: 7, screening: 7, interviewing: 5 };
const SECOND_NUDGE_AFTER = 14;
/** After this many unanswered follow-ups, chasing again is unlikely to help. */
const ENOUGH_FOLLOW_UPS = 2;
/** Timeline note that records a follow-up the user sent. */
export const FOLLOW_UP_NOTE = "Followed up";

/** Own-history waits count only from this many cases, and never push the first nudge past two weeks. */
const MIN_WAIT_CASES = 3;
const MAX_FIRST_NUDGE = SECOND_NUDGE_AFTER;
const NEXT_STAGE: Record<string, string> = { applied: "screening", screening: "interviewing", interviewing: "offer" };

/**
 * Days of quiet before the first nudge at a stage: the usual wait, or longer when the user's own
 * median wait to the next stage (3+ cases) is longer, so slow employers are not chased early.
 */
export function firstNudgeDays(stage: string, waits: StageWait[] = []): number | undefined {
  const usual = FIRST_NUDGE[stage];
  if (usual === undefined) return undefined;
  const own = waits.find((w) => w.from === stage && w.to === NEXT_STAGE[stage] && w.cases >= MIN_WAIT_CASES);
  return own ? Math.min(MAX_FIRST_NUDGE, Math.max(usual, own.median)) : usual;
}

/** Whether chasing the employer makes sense at this stage. */
export const canFollowUp = (stage: string): boolean => Object.hasOwn(FIRST_NUDGE, stage);

/** Follow-ups recorded since the application entered its current stage. */
export function followUpsSent(h: Pick<AppHistory, "stage" | "events">): number {
  let n = 0;
  for (let i = h.events.length - 1; i >= 0 && h.events[i]!.stage === h.stage; i--) if (h.events[i]!.note === FOLLOW_UP_NOTE) n++;
  return n;
}

const ADVICE: Record<NudgeKind, string> = {
  first: "Look in your spam folder for a reply first; if there is none, a short check-in is reasonable now.",
  second: "One more polite nudge, or reach out to someone you know there, before closing it out.",
  status: "Ask the recruiter what the next step is and when to expect it.",
  timeline: "Ask when you will hear back and thank them again; a decision may be pending.",
  promised: "The day they said you would hear by has passed. Ask where things stand.",
  stalled: "Quiet for weeks: ask once more for a status, then decide whether to close it out.",
  close: "You have followed up twice with no reply. Let it rest, or mark it as no response.",
};

/**
 * Quiet applications that deserve a nudge today, longest quiet first. Skips jobs with a follow-up
 * date still ahead (the user already scheduled the next move) or a round booked, and applied jobs that are old
 * enough to count as likely ghosted. A day the employer said you would hear by replaces the stage's
 * usual wait, until the application changes after that day; a reply time in the posting does the same
 * for a job you applied to and have not chased yet. `waits` (the user's own stage waits)
 * can lengthen the usual wait, never shorten it.
 */
export function nudges(histories: AppHistory[], opts: { now?: number; staleDays?: number; waits?: StageWait[] } = {}): Nudge[] {
  const now = opts.now ?? Date.now();
  const staleDays = opts.staleDays ?? 21;
  const today = localDay(new Date(now));
  const out: Nudge[] = [];
  for (const h of histories) {
    const usual = firstNudgeDays(h.stage, opts.waits);
    if (usual === undefined) continue;
    const reply = h.stage === "applied" && h.replyWithin && !followUpsSent(h) ? h.replyWithin : null;
    const first = reply ? reply.days + 1 : usual;
    if ((h.nextActionAt && h.nextActionAt > today) || roundAhead(h, today)) continue;
    const quietDays = Math.floor((now - Date.parse(h.updatedAt)) / 86_400_000);
    const promised = h.hearBy && h.hearBy >= dayOf(h.updatedAt) ? h.hearBy : null;
    if (promised && promised >= today) continue;
    if (!promised && !(quietDays >= first)) continue;
    if (h.stage === "applied" && quietDays >= staleDays) continue;
    const sent = followUpsSent(h);
    let kind: NudgeKind;
    if (sent >= ENOUGH_FOLLOW_UPS) {
      kind = "close";
    } else if (promised) {
      kind = "promised";
    } else if (h.stage === "applied") {
      kind = sent || quietDays >= SECOND_NUDGE_AFTER ? "second" : "first";
    } else if (quietDays >= staleDays) {
      kind = "stalled";
    } else {
      kind = h.stage === "screening" ? "status" : "timeline";
    }
    const advice = kind === "promised" ? `They said you would hear by ${promised}, which has passed. Ask where things stand.` : reply && kind === "first" ? `The posting says they reply within ${reply.label}, which has passed. A short check-in is reasonable.` : ADVICE[kind];
    out.push({ history: h, quietDays, kind, sent, advice });
  }
  return out.sort((a, b) => b.quietDays - a.quietDays || a.history.jobId - b.history.jobId);
}

/** A short follow-up to copy into an email; nothing is sent by the app. */
export function followUpDraft(
  h: Pick<AppHistory, "stage" | "title" | "company" | "appliedAt" | "contactName">,
  senderName?: string,
): string {
  const role = `the ${h.title} role at ${h.company}`;
  const on = h.appliedAt ? ` on ${letterDay(h.appliedAt)}` : "";
  const body =
    h.stage === "interviewing"
      ? `Thank you again for the time spent interviewing me for ${role}. Do you have a sense of when I might hear back? I'm still very interested.`
      : h.stage === "screening"
        ? `Thank you for the conversation about ${role}. Could you tell me what the next step is and when to expect it? I'm still very interested.`
        : `I applied for ${role}${on} and wanted to check in. I'm still very interested, and I'm happy to send anything else that would help.`;
  return [`Subject: Following up: ${h.title}`, "", h.contactName ? `Hello ${firstName(h.contactName)},` : "Hello,", "", body, "", "Thank you,", senderName?.trim() || ""].join("\n").trimEnd();
}
