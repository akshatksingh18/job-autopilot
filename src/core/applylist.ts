// The saved and started jobs to apply to, in the order to take them. Pure and deterministic.

import { jobDeadline } from "./deadline.ts";
import { localDay } from "./day.ts";
import { daysUntil } from "./offers.ts";
import type { JobRecord } from "./types.ts";

/** Within this many days a deadline comes before fit. */
const SOON_DAYS = 7;

/** Started ones first, then closing soon, then best fit; those that rule the user out come last. */
export function applyOrder(jobs: JobRecord[], now = Date.now()): JobRecord[] {
  const today = localDay(new Date(now));
  const rank = (j: JobRecord): number => {
    if (j.score?.blocked) return -1;
    const deadline = jobDeadline(j);
    const left = deadline ? daysUntil(deadline.date, today) : -1;
    return (j.stage === "applying" ? 1000 : 0) + (left >= 0 && left <= SOON_DAYS ? 500 - left : 0) + (j.score?.total ?? 0);
  };
  return jobs
    .filter((j) => (j.stage === "saved" || j.stage === "applying") && j.closedAt === null && j.duplicateOf === null)
    .map((j) => ({ j, r: rank(j) }))
    .sort((a, b) => b.r - a.r || a.j.id - b.j.id)
    .map((x) => x.j);
}
