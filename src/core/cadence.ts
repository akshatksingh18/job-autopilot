// Follow-up cadence: how long an application has been quiet and what a sensible next nudge is.
// Pure and deterministic; nothing is sent. Applied jobs quiet for `staleDays` are left to the
// "likely ghosted" list, so the two never overlap.

import type { AppHistory } from "./insights.ts";

export type NudgeKind = "first" | "second" | "status" | "timeline" | "stalled";

export interface Nudge {
  history: AppHistory;
  /** Whole days since the application last changed. */
  quietDays: number;
  kind: NudgeKind;
  /** One line telling the user what to do next. */
  advice: string;
}

/** Days of quiet before the first nudge, by stage. */
const FIRST_NUDGE: Record<string, number> = { applied: 7, screening: 7, interviewing: 5 };
const SECOND_NUDGE_AFTER = 14;

const ADVICE: Record<NudgeKind, string> = {
  first: "A short check-in on your application is reasonable now.",
  second: "One more polite nudge, or reach out to someone you know there, before closing it out.",
  status: "Ask the recruiter what the next step is and when to expect it.",
  timeline: "Ask when you will hear back and thank them again; a decision may be pending.",
  stalled: "Quiet for weeks: ask once more for a status, then decide whether to close it out.",
};

/**
 * Quiet applications that deserve a nudge today, longest quiet first. Skips jobs with a follow-up
 * date still ahead (the user already scheduled the next move), and applied jobs that are old
 * enough to count as likely ghosted.
 */
export function nudges(histories: AppHistory[], opts: { now?: number; staleDays?: number } = {}): Nudge[] {
  const now = opts.now ?? Date.now();
  const staleDays = opts.staleDays ?? 21;
  const today = new Date(now).toISOString().slice(0, 10);
  const out: Nudge[] = [];
  for (const h of histories) {
    const first = FIRST_NUDGE[h.stage];
    if (first === undefined) continue;
    if (h.nextActionAt && h.nextActionAt > today) continue;
    const quietDays = Math.floor((now - Date.parse(h.updatedAt)) / 86_400_000);
    if (!(quietDays >= first)) continue;
    let kind: NudgeKind;
    if (h.stage === "applied") {
      if (quietDays >= staleDays) continue;
      kind = quietDays >= SECOND_NUDGE_AFTER ? "second" : "first";
    } else if (quietDays >= staleDays) {
      kind = "stalled";
    } else {
      kind = h.stage === "screening" ? "status" : "timeline";
    }
    out.push({ history: h, quietDays, kind, advice: ADVICE[kind] });
  }
  return out.sort((a, b) => b.quietDays - a.quietDays || a.history.jobId - b.history.jobId);
}
