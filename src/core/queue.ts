// Saved and started applications still waiting to be sent: what to do about each, best first.
// Pure and deterministic.

import type { AppHistory } from "./insights.ts";
import type { JobRecord } from "./types.ts";
import { isReferralAsk } from "./contacts.ts";
import { CLOSING_SOON_DAYS, deadlineLabel, jobDeadline } from "./deadline.ts";
import { localDay } from "./day.ts";
import { daysUntil } from "./offers.ts";

export type WaitingKind = "blocked" | "finish" | "ask" | "asked" | "old" | "fresh";

export interface Waiting {
  job: JobRecord;
  /** Whole days since the job was saved (or started) and left unapplied. */
  days: number;
  /** Whole days since the source published it; null when the source gave no date. */
  listedDays: number | null;
  kind: WaitingKind;
  /** One line telling the user what to do next. */
  advice: string;
  /** The follow-up date that brought it back, when one was set. */
  remindedFor: string | null;
  /** Days until the posting's stated deadline when it is close or past; null otherwise. */
  closesIn: number | null;
}

/** Days a job may sit at each stage before it is listed. */
const WAIT: Record<string, number> = { saved: 3, applying: 1 };
/** A posting this old may not be taking applications much longer. */
export const OLD_POSTING_DAYS = 30;

const whole = (ms: number) => Math.floor(ms / 86_400_000);

/** When the job last became saved or started, ignoring later notes at those stages. */
function waitingSince(events: AppHistory["events"]): string | undefined {
  let since: string | undefined;
  for (let i = events.length - 1; i >= 0 && Object.hasOwn(WAIT, events[i]!.stage); i--) since = events[i]!.at;
  return since;
}

/**
 * Open saved or started jobs that have waited long enough. A follow-up date still ahead hides a
 * job until then. Imported records are left out because no posting is known to be open.
 */
export function waitingToApply(
  jobs: JobRecord[],
  histories: AppHistory[],
  opts: { now?: number; today?: string; peopleAt?: ((company: string) => number) | undefined } = {},
): Waiting[] {
  const now = opts.now ?? Date.now();
  const today = opts.today ?? localDay(new Date(now));
  const byId = new Map(histories.map((h) => [h.jobId, h]));
  const out: Waiting[] = [];
  for (const job of jobs) {
    const h = byId.get(job.id);
    if (!h || !Object.hasOwn(WAIT, h.stage)) continue;
    if (job.closedAt !== null || job.duplicateOf !== null || job.source === "import") continue;
    if (h.nextActionAt && h.nextActionAt > today) continue;
    const since = waitingSince(h.events);
    const days = since ? whole(now - Date.parse(since)) : NaN;
    const deadline = jobDeadline(job);
    const until = deadline ? daysUntil(deadline.date, localDay(new Date(now))) : null;
    const closesIn = until !== null && until <= CLOSING_SOON_DAYS ? until : null;
    // A close deadline lists a job at once, without the usual wait.
    const urgent = closesIn !== null && closesIn >= 0;
    if (!(days >= WAIT[h.stage]!) && !(urgent && days >= 0)) continue;
    const posted = job.postedAt ? Date.parse(job.postedAt) : NaN;
    const listedDays = Number.isFinite(posted) ? Math.max(0, whole(now - posted)) : null;
    const asked = h.events.some((e) => isReferralAsk(e.note));
    const people = asked ? 0 : (opts.peopleAt?.(job.company) ?? 0);
    let kind: WaitingKind;
    let advice: string;
    if (job.score?.blocked) {
      kind = "blocked";
      advice = "Marked blocked for your work authorisation: check the job page, then dismiss it.";
    } else if (h.stage === "applying") {
      kind = "finish";
      advice = "You started this application: finish it or drop it.";
    } else if (people > 0) {
      kind = "ask";
      advice = `You know ${people === 1 ? "someone" : `${people} people`} there: ask for a referral, then apply.`;
    } else if (asked) {
      kind = "asked";
      advice = "You asked for a referral: apply now unless an answer is close.";
    } else if (listedDays !== null && listedDays >= OLD_POSTING_DAYS) {
      kind = "old";
      advice = "This posting has been up a while: apply now or let it go.";
    } else {
      kind = "fresh";
      advice = "Apply while the posting is still recent.";
    }
    if (job.repostCount > 0 && kind !== "blocked") advice += " It has been reposted, which can mean a ghost job.";
    if (closesIn !== null && kind !== "blocked") {
      advice = closesIn < 0 ? "The posting's deadline has passed: check it is still open, or dismiss it." : `${deadlineLabel(closesIn)}. ${advice}`;
    }
    out.push({ job, days, listedDays, kind, advice, remindedFor: h.nextActionAt, closesIn });
  }
  // Blocked last, then closing soon (nearest first), then by score.
  const rank = (w: Waiting) => {
    if (w.kind === "blocked") return -2;
    if (w.closesIn !== null && w.closesIn >= 0) return 1000 - w.closesIn;
    return w.job.score?.total ?? -1;
  };
  return out.sort((a, b) => rank(b) - rank(a) || b.days - a.days || a.job.id - b.job.id);
}
