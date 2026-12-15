// The daily digest: what needs attention today, from data the app already has. Pure functions;
// the server and CLI pass in the store's lists.

import type { AppHistory } from "./insights.ts";
import { computeInsights } from "./insights.ts";
import type { JobRecord } from "./types.ts";
import type { FollowUp } from "./export.ts";
import type { Notice } from "../notify.ts";

export interface Digest {
  since: string;
  /** Open, untriaged jobs first seen since `since`, scoring at least the alert score, best first. */
  newMatches: JobRecord[];
  /** Follow-ups dated today or earlier. */
  followUpsDue: FollowUp[];
  /** Applied jobs with no news for `staleDays` and no follow-up ahead. */
  stale: AppHistory[];
  /** Saved or in-progress jobs whose posting closed since `since`. */
  closedTracked: JobRecord[];
}

export interface DigestInput {
  /** Open, non-duplicate jobs (any stage). */
  open: JobRecord[];
  /** Saved and applying jobs including closed ones. */
  tracked: JobRecord[];
  followUps: FollowUp[];
  histories: AppHistory[];
  alertScore: number;
  staleDays: number;
}

/** Where a digest starts: the last one, capped to the past week, or the past day when there was none. */
export function digestSince(last: string | undefined, now = Date.now()): string {
  const day = now - 86_400_000;
  const week = now - 7 * 86_400_000;
  const t = last ? Date.parse(last) : NaN;
  return new Date(Number.isFinite(t) ? Math.min(Math.max(t, week), now) : day).toISOString();
}

export function buildDigest(input: DigestInput, since: string, now = Date.now()): Digest {
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    since,
    newMatches: input.open
      .filter((j) => !j.stage && j.firstSeen >= since && !j.score?.blocked && (j.score?.total ?? -1) >= input.alertScore)
      .sort((a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0)),
    followUpsDue: input.followUps.filter((f) => f.date <= today),
    stale: computeInsights(input.histories, { now, staleDays: input.staleDays }).stale,
    closedTracked: input.tracked.filter((j) => j.closedAt !== null && j.closedAt >= since && j.duplicateOf === null),
  };
}

export const digestEmpty = (d: Digest) => !d.newMatches.length && !d.followUpsDue.length && !d.stale.length && !d.closedTracked.length;

/** A desktop notification for the digest; undefined when there is nothing to say. */
export function digestNotice(d: Digest, url?: string): Notice | undefined {
  if (digestEmpty(d)) return undefined;
  const parts = [
    d.newMatches.length ? `${d.newMatches.length} new match${d.newMatches.length === 1 ? "" : "es"}` : "",
    d.followUpsDue.length ? `${d.followUpsDue.length} follow-up${d.followUpsDue.length === 1 ? "" : "s"} due` : "",
    d.closedTracked.length ? `${d.closedTracked.length} saved job${d.closedTracked.length === 1 ? "" : "s"} closed` : "",
    d.stale.length ? `${d.stale.length} likely ghosted` : "",
  ].filter(Boolean);
  const lines = [
    ...d.followUpsDue.slice(0, 2).map((f) => `Follow up: ${f.title} — ${f.company}`),
    ...d.newMatches.slice(0, 2).map((j) => `${j.score?.total ?? "–"} · ${j.title} — ${j.company}`),
    ...d.closedTracked.slice(0, 1).map((j) => `Closed: ${j.title} — ${j.company}`),
  ];
  return { title: `Today: ${parts.join(", ")}`, body: lines.slice(0, 4).join("\n"), url };
}

/** Plain-text digest for the terminal. */
export function digestText(d: Digest): string {
  if (digestEmpty(d)) return `Nothing needs you since ${d.since.slice(0, 16).replace("T", " ")}.`;
  const out: string[] = [];
  const section = (title: string, rows: string[]) => rows.length && out.push(`${title} (${rows.length})`, ...rows.slice(0, 15).map((r) => `  ${r}`), "");
  section("Follow-ups due", d.followUpsDue.map((f) => `${f.date}  ${f.title} — ${f.company}  #${f.jobId}`));
  section("New matches", d.newMatches.map((j) => `${String(j.score?.total ?? "-").padStart(3)}  ${j.title} — ${j.company}  #${j.id}`));
  section("Saved jobs that closed", d.closedTracked.map((j) => `${j.title} — ${j.company}  #${j.id}`));
  section("Likely ghosted", d.stale.map((h) => `since ${h.updatedAt.slice(0, 10)}  ${h.title} — ${h.company}  #${h.jobId}`));
  return out.join("\n").trimEnd();
}

/** True when the daily digest is due: notifications on, the hour reached, and none shown today. */
export function digestDue(opts: { hour: number | null; notify: boolean; lastDay: string | undefined; now: Date }): boolean {
  if (!opts.notify || opts.hour === null) return false;
  return opts.now.getHours() >= opts.hour && opts.lastDay !== localDay(opts.now);
}

export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
