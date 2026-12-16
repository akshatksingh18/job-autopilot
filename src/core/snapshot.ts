// The posting as it was when the application was sent, and what the employer has changed since.
// Pure: the store keeps the copy and this compares it with the job as it is listed now.

import { createHash } from "node:crypto";
import { dayOf } from "./day.ts";
import { enrich } from "./enrich.ts";
import { VISA_LABELS } from "./visa.ts";
import type { JobRecord, Salary, Stage, Workplace } from "./types.ts";

/** Stages at which the application has been sent, so the posting text is worth keeping. */
export const KEEP_STAGES: readonly Stage[] = ["applied", "screening", "interviewing", "offer", "accepted"];
/** Stages where an edit can still matter enough to say so on Today. */
export const WATCH_STAGES: readonly Stage[] = ["applied", "screening", "interviewing", "offer"];

export interface PostingSnapshot {
  takenAt: string;
  title: string;
  locationText: string;
  description: string;
  /** As the source gave them; the rest is derived again on both sides of a comparison. */
  workplace: Workplace | undefined;
  salary: Salary | undefined;
  /** Signature of the version the user has already looked at. */
  seen: string | null;
}

/** A newer listing of the same role that appeared after the applied one closed. */
export interface Repost {
  jobId: number;
  firstSeen: string;
}

export interface PostingChanges {
  takenAt: string;
  /** Changes to the facts, one sentence each. */
  facts: string[];
  /** Description sentences that are new, and ones that are gone. */
  added: string[];
  removed: string[];
  repost: Repost | null;
  /** Identifies this version of the posting, to remember that the user has seen it. */
  signature: string;
  seen: boolean;
}

/** Lines, then sentences, so that one edited sentence does not mark a whole paragraph. */
function sentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9(])/)
    .map((s) => s.replace(/^\s*[-*•·]\s*/, "").trim())
    .filter(Boolean);
}

/** What makes two sentences the same: case, punctuation and spacing do not count. */
const same = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}+#$%]+/gu, " ").trim();

/** Sentences of `a` that `b` does not have, keeping repeats. */
function missing(a: string[], b: string[]): string[] {
  const left = new Map<string, number>();
  for (const s of b) left.set(same(s), (left.get(same(s)) ?? 0) + 1);
  return a.filter((s) => {
    const key = same(s);
    const n = left.get(key) ?? 0;
    if (n) left.set(key, n - 1);
    return key !== "" && !n;
  });
}

function payText(s: Salary | null | undefined): string {
  if (!s || (s.min === undefined && s.max === undefined)) return "not stated";
  const n = (v: number | undefined) => (v === undefined ? "?" : v.toLocaleString("en-US"));
  return `${s.currency ? `${s.currency} ` : ""}${n(s.min)} – ${n(s.max)} per ${s.interval ?? "year"}`;
}

/** Undefined when nothing that matters differs and the role has not been listed again. */
export function postingChanges(snap: PostingSnapshot, job: JobRecord, repost?: Repost): PostingChanges | undefined {
  const then = enrich({
    source: job.source,
    externalId: job.externalId,
    company: job.company,
    title: snap.title,
    url: job.url,
    locationText: snap.locationText,
    descriptionText: snap.description,
    workplace: snap.workplace,
    salary: snap.salary,
  });
  const facts: string[] = [];
  const fact = (label: string, from: string, to: string) => {
    if (same(from) !== same(to)) facts.push(`${label}: was ${from || "not stated"}, now ${to || "not stated"}.`);
  };
  fact("Title", snap.title, job.title);
  fact("Location", snap.locationText, job.locationText);
  const place = (remote: boolean, workplace: Workplace | null | undefined) => (remote ? "remote" : (workplace ?? ""));
  fact("Workplace", place(then.remote, then.workplace), place(job.remote, job.workplace));
  fact("Pay", payText(then.salary), payText(job.salary));

  const before = sentences(snap.description);
  const after = sentences(job.description);
  // A listing that stops sending its text is not an edit.
  const added = after.length ? missing(after, before) : [];
  const removed = after.length ? missing(before, after) : [];
  if (added.length || removed.length) {
    fact("Work authorisation", VISA_LABELS[then.visa.status], VISA_LABELS[job.visa.status]);
    const years = (v: number | null | undefined) => (v === null || v === undefined ? "" : `${v}+ years`);
    fact("Experience asked", years(then.minYears), years(job.minYears));
  }
  if (!facts.length && !added.length && !removed.length && !repost) return undefined;
  const signature = createHash("sha1")
    .update(JSON.stringify([facts, after.map(same), repost?.jobId ?? null]))
    .digest("hex");
  return { takenAt: snap.takenAt, facts, added, removed, repost: repost ?? null, signature, seen: snap.seen === signature };
}

/** One line for Today and the digest. */
export function changeSummary(c: PostingChanges): string {
  const parts = [...c.facts];
  const n = (count: number, what: string) => `${count} sentence${count === 1 ? "" : "s"} ${what}`;
  const edits = [c.added.length ? n(c.added.length, "added") : "", c.removed.length ? n(c.removed.length, "removed") : ""].filter(Boolean);
  if (edits.length) parts.push(`${edits.join(", ")}.`);
  if (c.repost) parts.push(`Listed again as a new posting on ${dayOf(c.repost.firstSeen)}.`);
  return parts.join(" ");
}

export interface ChangedPosting {
  jobId: number;
  title: string;
  company: string;
  stage: Stage;
  summary: string;
  signature: string;
}

/** Applications whose posting differs from the kept copy in a way not yet looked at. */
export function changedPostings(tracked: { job: JobRecord; snapshot: PostingSnapshot; repost?: Repost | undefined }[]): ChangedPosting[] {
  return tracked.flatMap(({ job, snapshot, repost }) => {
    const c = postingChanges(snapshot, job, repost);
    if (!c || c.seen || !job.stage) return [];
    return [{ jobId: job.id, title: job.title, company: job.company, stage: job.stage, summary: changeSummary(c), signature: c.signature }];
  });
}
