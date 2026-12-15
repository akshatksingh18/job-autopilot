// Saved-search filtering and cross-source duplicate keys.

import type { JobRecord, SearchSpec } from "./types.ts";
import { containsAny, normalizeText } from "./text.ts";
import { ageDays } from "./score.ts";

export const DEFAULT_SPEC: SearchSpec = {
  keywords: [],
  titleKeywords: [],
  exclude: [],
  remoteOnly: false,
  maxAgeDays: null,
  minScore: 0,
  hideBlocked: true,
  sponsorEvidence: false,
  sources: [],
};

export function withDefaults(spec: Partial<SearchSpec>): SearchSpec {
  return { ...DEFAULT_SPEC, ...spec };
}

export type MatchableJob = Pick<
  JobRecord,
  "title" | "description" | "remote" | "source" | "postedAt" | "firstSeen" | "score" | "closedAt" | "duplicateOf" | "visa"
>;

/** The posting says it sponsors, or the employer had H-1B approvals for new hires recently. */
export function hasSponsorEvidence(job: Pick<JobRecord, "visa" | "score">): boolean {
  return job.visa.status === "sponsors" || (job.score?.sponsor?.initial ?? 0) > 0;
}

/** Returns undefined when the job passes, otherwise the first reason it fails. */
export function rejectReason(job: MatchableJob, spec: SearchSpec, now = Date.now()): string | undefined {
  if (job.closedAt) return "closed";
  if (job.duplicateOf !== null) return "duplicate";
  if (spec.sources.length && !spec.sources.includes(job.source)) return "source";
  if (spec.titleKeywords.length && !containsAny(job.title, spec.titleKeywords)) return "title keywords";
  if (spec.keywords.length && !containsAny(`${job.title}\n${job.description}`, spec.keywords)) return "keywords";
  const excluded = containsAny(job.title, spec.exclude);
  if (excluded) return `excluded "${excluded}"`;
  if (spec.remoteOnly && !job.remote) return "not remote";
  if (spec.maxAgeDays !== null && ageDays(job, now) > spec.maxAgeDays) return "too old";
  if (spec.hideBlocked && job.score?.blocked) return "work authorisation";
  if (spec.sponsorEvidence && !hasSponsorEvidence(job)) return "no sponsor evidence";
  if ((job.score?.total ?? 0) < spec.minScore) return "score";
  return undefined;
}

export function matches(job: MatchableJob, spec: SearchSpec, now = Date.now()): boolean {
  return rejectReason(job, spec, now) === undefined;
}

const COMPANY_SUFFIX = /\b(?:inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|sa|ag|bv|technologies|technology|labs|hq)\b/g;
const TITLE_SYNONYMS: [RegExp, string][] = [
  [/\bsr\b/g, "senior"],
  [/\bjr\b/g, "junior"],
  [/\beng\b/g, "engineer"],
  [/\bswe\b/g, "software engineer"],
  [/\bml\b/g, "machine learning"],
  [/\bai\b/g, "artificial intelligence"],
];

export function companyKey(company: string): string {
  return normalizeText(company).replace(/[.+#]/g, " ").replace(COMPANY_SUFFIX, " ").replace(/\s+/g, " ").trim();
}

export function titleKey(title: string): string {
  let t = normalizeText(title.replace(/\([^)]*\)/g, " ")).replace(/[.+#]/g, " ");
  for (const [re, rep] of TITLE_SYNONYMS) t = t.replace(re, rep);
  return t.replace(/\s+/g, " ").trim();
}

function locationKey(locationText: string, remote: boolean): string {
  if (remote) return "remote";
  const first = normalizeText(locationText.split(/[;|/]| or /i)[0] ?? "").split(" ").slice(0, 2).join(" ");
  return first || "any";
}

/** Same company, same normalised title, same primary location bucket. */
export function dedupeKey(company: string, title: string, locationText: string, remote: boolean): string {
  return `${companyKey(company)}|${titleKey(title)}|${locationKey(locationText, remote)}`;
}
