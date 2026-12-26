// One employer gathered in one place: its open roles, what you have tracked there and how long its
// postings tend to stay up. Pure functions; the store supplies the jobs.

import { employerKey } from "../sources/h1b.ts";
import { companyHistory } from "./history.ts";
import type { Rejection } from "./outcomes.ts";
import { FEED_SOURCES } from "./watch.ts";
import type { JobRecord } from "./types.ts";

/** Fewer closed roles than this say too little about how long a posting lasts. */
export const LIFETIME_SAMPLE = 5;
/** The window for "new roles lately". */
export const RECENT_DAYS = 30;

export interface EmployerJob {
  job: JobRecord;
  appliedAt: string | null;
  rejectedAt: string | null;
  rejection?: Rejection | undefined;
}

export interface PostingPattern {
  /** Median days a closed role stayed listed; null with fewer than LIFETIME_SAMPLE closed roles. */
  medianDays: number | null;
  /** Closed roles the median can be taken from. */
  closed: number;
  /** Roles first listed in the last RECENT_DAYS days. */
  recent: number;
  /** Open roles that had been listed and closed before. */
  reposted: number;
}

export interface CompanyView {
  open: JobRecord[];
  /** Everything in the pipeline here except dismissed jobs, newest application first. */
  tracked: EmployerJob[];
  dismissed: number;
  notes: string[];
  pattern: PostingPattern;
}

/** The employer keys a company name stands for, including its configured USCIS alias. */
export function companyKeys(company: string, alias: string | undefined): Set<string> {
  return new Set([employerKey(company), ...(alias ? [employerKey(alias)] : [])].filter((k) => k.length >= 2));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * How this employer's boards behave. Only company boards count: a feed or an import never says when a
 * role closed. Roles already there at a board's first fetch are left out of the lifetime and the
 * recent count, because nobody saw when they were first listed.
 */
export function postingPattern(jobs: JobRecord[], boardSince: ReadonlyMap<string, string>, now = Date.now()): PostingPattern {
  const board = jobs.filter((j) => j.duplicateOf === null && j.source !== "import" && !FEED_SOURCES.includes(j.source));
  const seenArrive = board.filter((j) => j.firstSeen > (boardSince.get(j.listingKey ?? "") ?? j.firstSeen));
  const lifetimes = seenArrive.filter((j) => j.closedAt).map((j) => (Date.parse(j.closedAt!) - Date.parse(j.firstSeen)) / 86_400_000);
  return {
    medianDays: lifetimes.length >= LIFETIME_SAMPLE ? Math.round(median(lifetimes)) : null,
    closed: lifetimes.length,
    recent: seenArrive.filter((j) => now - Date.parse(j.firstSeen) <= RECENT_DAYS * 86_400_000).length,
    reposted: board.filter((j) => j.closedAt === null && j.repostCount > 0).length,
  };
}

export function companyView(rows: EmployerJob[], boardSince: ReadonlyMap<string, string>, now = Date.now(), refused: readonly string[] = []): CompanyView {
  const open = rows
    .map((r) => r.job)
    .filter((j) => j.closedAt === null && j.duplicateOf === null && j.source !== "import" && j.stage !== "dismissed")
    // Best first, after them those in other countries, last those the user cannot take.
    .sort((a, b) => Number(a.score?.blocked ?? false) - Number(b.score?.blocked ?? false) || Number(a.score?.abroad ?? false) - Number(b.score?.abroad ?? false) || (b.score?.total ?? 0) - (a.score?.total ?? 0) || a.title.localeCompare(b.title));
  const tracked = rows
    .filter((r) => r.job.stage !== null && r.job.stage !== "dismissed")
    .sort((a, b) => (b.appliedAt ?? "").localeCompare(a.appliedAt ?? "") || a.job.id - b.job.id);
  const sent = tracked.filter((r) => r.job.stage !== "saved");
  const history = companyHistory(
    sent.map((r) => ({ jobId: r.job.id, title: r.job.title, stage: r.job.stage!, appliedAt: r.appliedAt, rejectedAt: r.rejectedAt, closed: r.job.closedAt !== null, rejection: r.rejection })),
    now,
    "roles",
    refused,
  );
  return {
    open,
    tracked,
    dismissed: rows.filter((r) => r.job.stage === "dismissed").length,
    notes: history.notes,
    pattern: postingPattern(rows.map((r) => r.job), boardSince, now),
  };
}
