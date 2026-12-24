// Saved-search filtering and cross-source duplicate keys.

import type { JobRecord, SearchSpec } from "./types.ts";
import { containsAny, expandTitle, normalizeText } from "./text.ts";
import { countriesOf } from "./places.ts";
import { plainMatcher, readPlain } from "./plainsearch.ts";
import { ageDays, hasSponsorEvidence } from "./score.ts";
import { localDay } from "./day.ts";
import { CLOSING_SOON_DAYS, jobDeadline } from "./deadline.ts";
import { daysUntil } from "./offers.ts";
import { capExempt } from "./capexempt.ts";
import { annualTop } from "./enrich.ts";
import { officeDaysNeeded } from "./requirements.ts";
import { findOnCall, findShifts, findTravel } from "./conditions.ts";
import { notPermanent } from "./jobtype.ts";

export const DEFAULT_SPEC: SearchSpec = {
  keywords: [],
  titleKeywords: [],
  exclude: [],
  remoteOnly: false,
  maxAgeDays: null,
  minScore: 0,
  hideBlocked: true,
  sponsorEvidence: false,
  closingSoon: false,
  capExempt: false,
  maxOfficeDays: null,
  maxTravel: null,
  hideOnCall: false,
  minPay: null,
  hideMismatch: false,
  permanentOnly: false,
  plain: "",
  country: "",
  sources: [],
};

export function withDefaults(spec: Partial<SearchSpec>): SearchSpec {
  return { ...DEFAULT_SPEC, ...spec };
}

export type MatchableJob = Pick<
  JobRecord,
  "company" | "title" | "description" | "remote" | "source" | "postedAt" | "firstSeen" | "score" | "closedAt" | "duplicateOf" | "visa" | "salary" | "workplace" | "employmentType" | "locationText" | "seniority"
>;

/** Stored scores from before `mismatch` still show a cap that lowered them. */
function isMismatch(score: JobRecord["score"]): boolean {
  return Boolean(score?.mismatch) || Boolean(score?.parts.some((p) => p.key === "cap"));
}

function closingSoon(job: Pick<JobRecord, "description" | "postedAt" | "firstSeen">, now: number): boolean {
  const deadline = jobDeadline(job);
  if (!deadline) return false;
  const days = daysUntil(deadline.date, localDay(new Date(now)));
  return days >= 0 && days <= CLOSING_SOON_DAYS;
}

/** "Occasional" travel is over a limit of none and within any other. */
function overTravel(description: string, limit: number): boolean {
  const t = findTravel(description);
  return t?.amount === "occasional" ? limit === 0 : (t?.percent ?? 0) > limit;
}

/** The last few typed filters, read once each, as every job in a list is held against the same one. */
const typed = new Map<string, { at: number; fits: ReturnType<typeof plainMatcher> }>();

function fitsTyped(job: MatchableJob, text: string, now: number): boolean {
  let known = typed.get(text);
  if (!known || Math.abs(now - known.at) > 60_000) {
    if (typed.size > 50) typed.clear();
    known = { at: now, fits: plainMatcher(readPlain(text), now) };
    typed.set(text, known);
  }
  return known.fits(job);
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
  // A search for good fits stays in the user's countries unless it names one.
  if (job.score?.abroad && (spec.minScore > 0 || spec.hideMismatch) && !spec.country && !readPlain(spec.plain).countries.length) return "country";
  if (spec.country && !countriesOf(job.locationText).includes(spec.country)) return "country";
  if (spec.plain.trim() && !fitsTyped(job, spec.plain, now)) return "words";
  if (spec.hideMismatch && isMismatch(job.score)) return "hard mismatch";
  if (spec.minPay !== null) {
    const top = annualTop(job.salary);
    if (top !== undefined && top < spec.minPay) return "pay below minimum";
  }
  // Last, as they read the whole posting.
  if (spec.maxOfficeDays !== null && (officeDaysNeeded(job) ?? 0) > spec.maxOfficeDays) return "office days";
  if (spec.maxTravel !== null && overTravel(job.description, spec.maxTravel)) return "travel";
  if (spec.hideOnCall && (findOnCall(job.description) || findShifts(job.description))) return "on call or shifts";
  if (spec.permanentOnly && notPermanent(job)) return "not a permanent paid job";
  if (spec.capExempt && !capExempt(job)) return "no cap-exempt sign";
  if (spec.closingSoon && !closingSoon(job, now)) return "no close deadline";
  return undefined;
}

export const INBOX_SORTS = ["fit", "new", "pay"] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];

export function inboxSort(value: string | null): InboxSort {
  return INBOX_SORTS.find((s) => s === value) ?? "fit";
}

/** Reorders a list already in fit order; ties keep that order. */
export function sortJobs<T extends Pick<JobRecord, "postedAt" | "firstSeen" | "salary">>(jobs: T[], sort: InboxSort, now = Date.now()): T[] {
  if (sort === "new") return [...jobs].sort((a, b) => ageDays(a, now) - ageDays(b, now));
  if (sort === "pay") return [...jobs].sort((a, b) => (annualTop(b.salary) ?? -1) - (annualTop(a.salary) ?? -1));
  return jobs;
}

/** Jobs you cannot take (a clearance, no sponsorship) after the ones you can, each in the order given. */
export function blockedLast<T extends Pick<JobRecord, "score">>(jobs: T[]): T[] {
  return [...jobs.filter((j) => !j.score?.blocked), ...jobs.filter((j) => j.score?.blocked)];
}

export function matches(job: MatchableJob, spec: SearchSpec, now = Date.now()): boolean {
  return rejectReason(job, spec, now) === undefined;
}

/** What a bracket in a title may hold without making it another job: gender notes and work modes. */
const BRACKET_NOISE = /^(?:(?:m|f|d|w|x|h|n|mwd|mfd|gn|all genders?|remote|hybrid|on ?site|full time)(?: |$))+$/;

const COMPANY_SUFFIX = /\b(?:inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|sa|ag|bv|technologies|technology|labs|hq)\b/g;
export function companyKey(company: string): string {
  const key = normalizeText(company).replace(/[.+#]/g, " ").replace(COMPANY_SUFFIX, " ").replace(/\s+/g, " ").trim();
  // Feeds write "Mistral" for "Mistral AI".
  return key.replace(/(?<=\w) ai$/, "");
}

export function titleKey(title: string): string {
  return expandTitle(title.replace(/\([^)]*\)/g, " ")).replace(/[.+#]/g, " ").replace(/\s+/g, " ").trim();
}

/** The title with its brackets kept: "Engineer (Training)" and "Engineer (Security)" are two jobs. */
export function fullTitleKey(title: string, locationText = ""): string {
  const place = ` ${normalizeText(locationText)} `;
  return titleKey(
    title.replace(/\(([^)]*)\)/g, (_, inner: string) => {
      const words = normalizeText(inner);
      return !words || BRACKET_NOISE.test(words) || place.includes(` ${words} `) ? " " : ` ${words} `;
    }),
  );
}

function locationKey(locationText: string, remote: boolean): string {
  if (remote) return "remote";
  const first = normalizeText(locationText.split(/[;|/]| or /i)[0] ?? "").split(" ").slice(0, 2).join(" ");
  return first || "any";
}

/** Same company, same normalised title with its brackets, same primary location bucket. */
export function dedupeKey(company: string, title: string, locationText: string, remote: boolean): string {
  return `${companyKey(company)}|${fullTitleKey(title, locationText)}|${locationKey(locationText, remote)}`;
}
