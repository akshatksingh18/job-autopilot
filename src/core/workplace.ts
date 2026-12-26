// Where the work happens, from the posting's own words, for sources that do not say. Precision first:
// the words must be about this job, so "hybrid cloud", "remote sensing" and "our remote colleagues" are
// not answers, and a posting that says two different things is left unanswered.

import { findOfficeDays } from "./requirements.ts";
import { sentenceAt } from "./text.ts";
import type { Workplace } from "./types.ts";

export interface StatedWorkplace {
  workplace: Workplace;
  quote: string;
  /** False for a company's general way of working, which a remote job there may not share. */
  aboutJob: boolean;
}

const JOB = "(?:role|position|job|opportunity)";
const KIND = String.raw`(?:(?:currently|a|an|on|our|fully|100%|primarily|based|full[- ]time|part[- ]time|long[- ]term|permanent|salaried|hourly|exempt|paid|and)[\s,]+)*`;
/** "This is a full-time, ", "This role is ", "The position will be ". */
const THIS_IS = String.raw`\b(?:this|the)\s+(?:${JOB}\s+)?(?:is|will be|operates|follows)\s+${KIND}`;
/** "In this salaried, 100% on-site position", "Acme is hiring a full-time remote clerk". */
const THIS_KIND = String.raw`\bthis\s+${KIND}`;
const HIRING = String.raw`\b(?:is|are) hiring (?:for )?${KIND}`;
const LABEL = String.raw`(?:^|\n)[\s•*–—-]*(?:job |work )?(?:location|workplace|work ?(?:type|model|mode|arrangement|setting|style))(?: type)?\s*:[^\n.]{0,60}?`;
const NOT_AFTER = "(?!\\s+or\\s+(?:fully\\s+)?remote)(?![- ](?:friendly|cloud|infrastructure|search|retrieval|environments?|quantum|ai|teams?|sensing|component|technical|commercial|product|engineering|role (?:that|combining|blending|spanning|between|across|focused)))";

/** `job` speaks of the job itself; `company` of how the employer works in general. */
const kind = (words: string, tag: string, job: string[], company: string[] = []): { job: RegExp[]; company: RegExp[] } => ({
  job: [
    new RegExp(String.raw`#LI[-_ ]?${tag}\b`, "i"),
    new RegExp(String.raw`${THIS_IS}${words}\b${NOT_AFTER}`, "i"),
    new RegExp(String.raw`${LABEL}\b${words}\b${NOT_AFTER}`, "i"),
    new RegExp(String.raw`${HIRING}${words}\b${NOT_AFTER}`, "i"),
    ...job.map((m) => new RegExp(m, "i")),
  ],
  company: company.map((m) => new RegExp(m, "i")),
});

const SAYS: [Workplace, ReturnType<typeof kind>][] = [
  // "This hybrid role combines sales and research" is about the work, not the place.
  ["hybrid", kind("hybrid", "Hybrid", [String.raw`${THIS_KIND}hybrid ${JOB} (?:is|will be) (?:based|located)\b`], [String.raw`\bhybrid[- ](?:(?:work(?:ing|place)?|office)[- ])?(?:schedule|arrangement|work(?:ing)? (?:model|policy|environment|set-?up))\b`])],
  ["onsite", kind(String.raw`(?:on-?site|in[- ](?:the[- ])?office|in[- ]person)`, "On-?site", [String.raw`${THIS_KIND}(?:on-?site|in[- ]office|in[- ]person) ${JOB}\b`], [String.raw`\bwe(?:['’]re| are) (?:an? )?(?:fully )?(?:in[- ]office|in[- ]person|on-?site) (?:company|team)\b`])],
  [
    "remote",
    kind("remote", "Remote", [
      String.raw`${THIS_KIND}remote ${JOB}\b`,
      String.raw`(?<!\bif )\b(?:this|the) ${JOB} can be (?:based |performed |done |worked )?(?:fully )?remote(?:ly)?\b`,
      String.raw`(?:^|\n)[^\w\n]*(?:fully|100%)[- ]remote\b(?!\s+(?:to|or|and)\b)${NOT_AFTER}`,
      String.raw`\b(?:fully|100%)[- ]remote ${JOB}\b`,
    ]),
  ],
];
const NOT_REMOTE =
  /\b(?:not|n['’]t|no|unable to|cannot)\b[^.\n]{0,30}\bremote\b|\bremote (?:work |working |applicants |candidates )?(?:is|are|will)(?: not|n['’]t)\b/i;

/** What a remote job's own words say when they do not read as remote; undefined when they agree. */
export function disputedRemote(job: { remote: boolean; description: string }): StatedWorkplace | undefined {
  const said = job.remote ? statedWorkplace(job.description) : undefined;
  return said?.aboutJob && said.workplace !== "remote" ? said : undefined;
}

function first(patterns: RegExp[], text: string): RegExpExecArray | undefined {
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m;
  }
  return undefined;
}

/** What the posting's text says; undefined when it says nothing clear, or contradicts itself. */
export function statedWorkplace(text: string): StatedWorkplace | undefined {
  const office = findOfficeDays(text);
  const asked: StatedWorkplace | undefined = office && { workplace: office.days >= 5 ? "onsite" : "hybrid", quote: office.quote, aboutJob: !office.general };
  if (asked?.aboutJob) return asked;
  const found: StatedWorkplace[] = [];
  for (const [workplace, says] of SAYS) {
    const aboutJob = first(says.job, text);
    const m = aboutJob ?? first(says.company, text);
    if (m) found.push({ workplace, quote: sentenceAt(text, m.index + m[0].length - 1, 1), aboutJob: !!aboutJob });
  }
  // "This role is fully remote" goes before the employer's days in the office for everyone.
  if (asked && !(found.length === 1 && found[0]!.aboutJob && found[0]!.workplace === "remote")) return asked;
  if (found.length !== 1) return undefined;
  return found[0]!.workplace === "remote" && NOT_REMOTE.test(text) ? undefined : found[0];
}
