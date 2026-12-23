// Is this posting still worth the time? The signs already stored, gathered into one reading: when the
// board last listed it, its age against how long roles there stay up, reposts and its own words.

import type { PostingPattern } from "./company.ts";
import { OPENING_NAMES, openingStatus } from "./opening.ts";
import { ageDays } from "./score.ts";
import type { JobRecord } from "./types.ts";
import { FEED_SOURCES } from "./watch.ts";

/** A posting older than this is worth asking about. */
export const OLD_DAYS = 45;
const FRESH_DAYS = 14;
/** A board read every hour that has not listed a job for this long may have dropped it. */
const UNSEEN_DAYS = 2;

export interface OpenSign {
  ok: boolean;
  text: string;
}

export interface StillOpen {
  verdict: string;
  signs: OpenSign[];
}

const since = (days: number) => (days < 1 ? "today" : Math.floor(days) === 1 ? "yesterday" : `${Math.floor(days)} days ago`);

export function stillOpen(job: JobRecord, pattern: PostingPattern | undefined, now = Date.now()): StillOpen | undefined {
  if (job.source === "import") return undefined;
  const signs: OpenSign[] = [];
  const add = (ok: boolean, text: string) => signs.push({ ok, text });
  if (job.closedAt) return { verdict: "Closed", signs: [{ ok: false, text: `Taken down ${since((now - Date.parse(job.closedAt)) / 86_400_000)}` }] };

  const status = openingStatus(job);
  if (status) add(false, `${OPENING_NAMES[status.kind]}: “${status.quote}”`);

  const seen = (now - Date.parse(job.lastSeen)) / 86_400_000;
  if (FEED_SOURCES.includes(job.source)) add(false, "Found through a feed, so look for it on the company's own page first");
  else if (seen > UNSEEN_DAYS) add(false, `Last on the company's own board ${since(seen)}`);
  else add(true, `On the company's own board ${since(seen)}`);

  const age = ageDays(job, now);
  const usual = pattern?.medianDays ?? null;
  if (age < 999) {
    if (age > OLD_DAYS || (usual !== null && age > Math.max(30, usual * 2))) add(false, `Posted ${since(age)}${usual === null ? "" : `, and roles here usually stay up ${usual} days`}`);
    else if (age <= FRESH_DAYS) add(true, `Posted ${since(age)}`);
  }
  if (job.repostCount) add(false, `Taken down and posted again ${job.repostCount === 1 ? "once" : `${job.repostCount} times`}`);

  const doubts = signs.filter((s) => !s.ok).length;
  const dead = status && status.kind !== "evergreen";
  return { verdict: dead ? "Not a live opening" : !doubts ? "Looks open" : doubts === 1 ? "Probably open, one thing to check" : "Check before you spend time on it", signs };
}
