// Whether an employer may be exempt from the yearly H-1B cap: universities, affiliated and research
// non-profits and government research bodies can file at any time of year, without the lottery. Only
// clear signs count (the posting says so, or the employer's name is plainly one of these), and the
// result is a lead to confirm with the employer, never a fact. Deterministic.

import type { JobRecord } from "./types.ts";
import { excerpt } from "./text.ts";

export interface CapExempt {
  reason: string;
  /** The posting's own words, when the sign came from the text. */
  quote?: string | undefined;
}

const SAYS = /\bcap[- ]exempt\b/i;
const DENIES = /(?:\b(?:not|no|non)\b|n't\b|\bnon-)[^.]{0,40}\bcap[- ]exempt\b|\bcap[- ]exempt\b[^.]{0,30}\b(?:not|unavailable)\b/i;

const NAMES: { re: RegExp; kind: string }[] = [
  { re: /^(?:the )?university of\b|\buniversity$|\bstate university\b|\buniversity (?:at|in) /i, kind: "a university" },
  { re: /\bcollege$|^college of\b/i, kind: "a college" },
  { re: /\binstitute of technology\b/i, kind: "an institute of technology" },
  { re: /\bnational (?:\w+ )?laborator(?:y|ies)\b|\bnational lab$/i, kind: "a national laboratory" },
];

/** For-profit schools carry the words but not the exemption. */
const FOR_PROFIT = /\b(?:university of phoenix|devry|strayer|capella|kaplan)\b/i;

export function capExempt(job: Pick<JobRecord, "company" | "title" | "description" | "visa">): CapExempt | null {
  // A posting that rules sponsorship out makes the employer's cap status beside the point.
  if (job.visa.status !== "unknown" && job.visa.status !== "sponsors") return null;
  if (SAYS.test(job.description)) {
    if (DENIES.test(job.description)) return null;
    return { reason: "The posting says so", quote: excerpt(job.description, SAYS, 60) };
  }
  const name = job.company.replace(/[,.]?\s+(?:inc|llc)\.?$/i, "").trim();
  if (FOR_PROFIT.test(name)) return null;
  const hit = NAMES.find((n) => n.re.test(name));
  return hit ? { reason: `The employer's name reads as ${hit.kind}` } : null;
}
