// What each watched board and feed has led to, so sources that only add noise can be dropped.
// Pure functions over the stored jobs and application histories.

import { outcome, type AppHistory } from "./insights.ts";
import type { Stage } from "./types.ts";

/** One stored job, as far as this view cares. */
export interface ListingJob {
  id: number;
  listingKey: string;
  /** Another source's copy of this role is the one shown. */
  duplicate: boolean;
  firstSeen: string;
  score: number | null;
  /** Outside the user's countries, so no match for them. */
  abroad?: boolean;
  stage: Stage | null;
}

/** A board or feed currently fetched. `key` is a board's listing key or a feed's kind. */
export interface WatchedSource {
  key: string;
  name: string;
}

export interface SourceYield extends WatchedSource {
  listed: number;
  /** Jobs no other source is currently showing instead. */
  onlyHere: number;
  /** Of those, the ones scoring at least the alert score. */
  matches: number;
  saved: number;
  dismissed: number;
  applied: number;
  responded: number;
  interviewed: number;
  /** A plain reason to consider dropping the source, when there is one. */
  note: string | null;
}

/** A source is not judged until its first job was seen this long ago. */
export const YIELD_DAYS = 21;
const MIN_LISTED = 5;
const MIN_DISMISSED = 5;

/** A feed's listing key carries its query or thread after a colon; a board's key is exact. */
function sourceFor(listingKey: string, byKey: Map<string, SourceYield>): SourceYield | undefined {
  return byKey.get(listingKey) ?? byKey.get(listingKey.split(":")[0]!);
}

function advice(y: SourceYield, days: number, alertScore: number): string | null {
  // Anything saved or applied to is a reason to keep watching.
  if (days < YIELD_DAYS || y.saved || y.applied || !y.listed) return null;
  if (!y.onlyHere) return y.listed >= MIN_LISTED ? "Everything it lists also comes from another source." : null;
  if (y.dismissed >= MIN_DISMISSED) return `You dismissed ${y.dismissed} of its jobs and kept none.`;
  if (!y.matches) return `No job has scored ${alertScore} or more in ${days} days.`;
  return null;
}

export function sourceYields(
  sources: WatchedSource[],
  jobs: ListingJob[],
  histories: AppHistory[],
  opts: { alertScore: number; now?: number },
): SourceYield[] {
  const now = opts.now ?? Date.now();
  const byKey = new Map<string, SourceYield>(
    sources.map((w) => [w.key, { ...w, listed: 0, onlyHere: 0, matches: 0, saved: 0, dismissed: 0, applied: 0, responded: 0, interviewed: 0, note: null }]),
  );
  const history = new Map(histories.map((h) => [h.jobId, h]));
  const firstSeen = new Map<SourceYield, string>();
  for (const job of jobs) {
    const y = sourceFor(job.listingKey, byKey);
    if (!y) continue;
    y.listed++;
    if (!job.duplicate) {
      y.onlyHere++;
      if (!job.abroad && (job.score ?? 0) >= opts.alertScore) y.matches++;
    }
    const first = firstSeen.get(y);
    if (!first || job.firstSeen < first) firstSeen.set(y, job.firstSeen);
    if (job.stage === "dismissed") y.dismissed++;
    else if (job.stage) y.saved++;
    const h = history.get(job.id);
    if (!h) continue;
    const o = outcome(h);
    if (o.applied) y.applied++;
    if (o.responded) y.responded++;
    if (o.interviewed) y.interviewed++;
  }
  for (const [y, first] of firstSeen) y.note = advice(y, Math.floor((now - Date.parse(first)) / 86_400_000), opts.alertScore);
  return [...byKey.values()].sort(
    (a, b) => b.interviewed - a.interviewed || b.responded - a.responded || b.applied - a.applied || b.saved - a.saved || b.matches - a.matches || a.name.localeCompare(b.name),
  );
}
