// Whether a posting says it is not a live opening: applications already closed, a talent pool that
// only collects names, or an evergreen listing kept up all year. Precision first, with the words
// that said so. Computed from the title and text, nothing stored.

import { sentenceAt } from "./text.ts";

export type OpeningKind = "closed" | "pool" | "evergreen";

export interface NotOpening {
  kind: OpeningKind;
  quote: string;
}

export const OPENING_NAMES: Record<OpeningKind, string> = {
  closed: "Applications closed",
  pool: "Talent pool, not a live opening",
  evergreen: "Evergreen posting",
};

// A title carries the phrase on its own, in brackets or set off by a dash: "Talent Community
// Manager" is a job about one.
const POOL_TITLE =
  /(?:^|[[(|–—]|\s-)\s*(?:expression of interest|talent (?:pool|community|network)|general (?:application|interest)|future (?:opportunities|openings?))\s*(?:$|[\])|:–—]|\s-)/i;
const EVERGREEN_TITLE =
  /^\s*evergreen\b(?!\s+(?:content|marketing|program|campaign|lifecycle|seo|product))|(?:[[(|–—]|\s-)\s*evergreen(?:\s+(?:role|posting|requisition))?\s*[\])]?\s*$/i;

const NOUN = "(?:role|job|posting|position|opening|vacancy|requisition)";

const TEXT_PATTERNS: [OpeningKind, RegExp][] = [
  ["closed", /^[\s•*]*applications? (?:are |is )?(?:now )?closed\b/gim],
  ["closed", /\bapplications? (?:for this (?:role|position) )?(?:are|is|have) (?:now )?closed\b|\bapplication portal (?:has|is) (?:now )?closed\b|\bwe are no longer accepting applications\b/gi],
  ["pool", new RegExp(`\\bthis is not (?:an? )?(?:live|current|specific|active|open|immediate) (?:${NOUN})\\b`, "gi")],
  ["pool", new RegExp(`\\bthis ${NOUN} is not (?:an? )?(?:live|current|specific|active|immediate) ${NOUN}\\b`, "gi")],
  ["pool", /\bthis is (?:an? )?(?:general )?talent (?:pool|community|network|pipeline)\b(?!\s+(?:manager|lead|sourcer|specialist|partner|coordinator))/gi],
  ["pool", /\bthis (?:posting|listing|requisition|application|opportunity) is (?:for|to build) (?:our|an?) (?:general )?(?:talent (?:pool|community|network|pipeline)|pipeline of)\b/gi],
  // "Globex is building a talent pipeline of engineers for upcoming client engagements"; a recruiter's own duties name no date.
  ["pool", /(?:\b(?:is|are)|['’]re) (?:\w+ly )?building (?:an?|our) (?:\w+ )?pipeline of [^.\n]{0,80}?\bfor (?:\w+ )?(?:upcoming|future|potential)\b/gi],
  ["pool", /\bwe(?: are|['’]re) not (?:currently|actively) hiring for this (?:role|position)\b/gi],
  ["evergreen", new RegExp(`\\bthis is an? ["“'‘]?evergreen["”'’]? ${NOUN}\\b`, "gi")],
  ["evergreen", new RegExp(`\\bthis ${NOUN} is (?:an? )?["“'‘]?evergreen\\b`, "gi")],
];

/** "Once applications are closed" says what happens later, not now. */
const LATER = /\b(?:if|once|after|when|until|unless)\b/i;

const RANK: Record<OpeningKind, number> = { closed: 0, pool: 1, evergreen: 2 };

/** The most serious reason the posting gives that it is not a live opening, if it gives one. */
export function openingStatus(job: { title: string; description: string }): NotOpening | undefined {
  const found: NotOpening[] = [];
  if (POOL_TITLE.test(job.title)) found.push({ kind: "pool", quote: job.title });
  if (EVERGREEN_TITLE.test(job.title)) found.push({ kind: "evergreen", quote: job.title });
  for (const [kind, re] of TEXT_PATTERNS) {
    for (const m of job.description.matchAll(re)) {
      const before = job.description.slice(Math.max(0, m.index - 60), m.index).split(/[.!?\n]/).pop()!;
      if (LATER.test(before)) continue;
      found.push({ kind, quote: sentenceAt(job.description, m.index, m[0].length) });
      break;
    }
  }
  // The posting's own sentence says more than its title.
  return found.sort((a, b) => RANK[a.kind] - RANK[b.kind] || Number(a.quote === job.title) - Number(b.quote === job.title))[0];
}
