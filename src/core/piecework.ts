// Work that writes, labels or rates samples to train AI models, often paid by the task and listed as
// "Software Engineer", read from the company, the title or the posting's own words, precision first.
// Such an ad is not an engineering job.

import type { RawJob } from "./types.ts";
import { sentenceAt } from "./text.ts";

/** Firms that offer little else. */
const COMPANY = /^(?:alignerr|dataannotation(?:\.tech)?|outlier(?: ai)?|remotasks)$/i;
const TITLE =
  /\bai (?:model )?train(?:er|ers)\b|\bai (?:model )?training\b(?! (?:&|(?:and|infra|infrastructure|platform|systems?|compute)\b))|\bai task creat(?:ion|or)\b|\bai tutor\b|\bannotat(?:or|ors|ion)\b|\bdata label/i;
const TEXT = [
  // Building or testing a product's own answers is ordinary work: only wording about judging handed-out samples counts.
  /\bAI-generated (?:responses|outputs),? (?:and )?(?:documents|artifacts)\b/i,
  /\bAI-generated professional (?:content|documents)\b/i,
  /\bAI training and evaluation (?:projects?|company)\b|\bAI model training initiatives\b/i,
  /\bcoding tasks\b[^.\n]{0,60}\bAI research project\b/i,
];

/** The words that say so, or undefined. */
export function pieceworkSign(job: Pick<RawJob, "title" | "company"> & { description: string }): string | undefined {
  if (COMPANY.test(job.company.trim())) return job.company;
  if (TITLE.test(job.title)) return job.title;
  if (!/\bAI\b/.test(job.description)) return undefined;
  for (const re of TEXT) {
    const m = re.exec(job.description);
    if (m) return sentenceAt(job.description, m.index, m[0].length);
  }
  return undefined;
}
