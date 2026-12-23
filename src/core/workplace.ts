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
/** "This is a full-time, ", "This role is ", "The position will be ". */
const THIS_IS = String.raw`\b(?:this|the)\s+(?:${JOB}\s+)?(?:is|will be|operates|follows)\s+(?:(?:currently|a|an|on|our|fully|100%|primarily|full[- ]time|permanent|salaried|exempt|and)[\s,]+)*`;
const LABEL = String.raw`(?:^|\n)[\s•*–—-]*(?:job |work )?(?:location|workplace|work ?(?:type|model|mode|arrangement|setting|style))(?: type)?\s*:[^\n.]{0,60}?`;
const NOT_AFTER = "(?!\\s+or\\s+(?:fully\\s+)?remote)(?![- ](?:friendly|cloud|infrastructure|search|retrieval|environments?|quantum|ai|teams?|sensing|component|technical|commercial|product|engineering|role (?:that|combining|blending|spanning|between|across|focused)))";

const kind = (words: string, tag: string, more: string[] = []): RegExp[] => [
  new RegExp(String.raw`#LI[-_ ]?${tag}\b`, "i"),
  new RegExp(String.raw`${THIS_IS}${words}\b${NOT_AFTER}`, "i"),
  new RegExp(String.raw`${LABEL}\b${words}\b${NOT_AFTER}`, "i"),
  ...more.map((m) => new RegExp(m, "i")),
];
/** How many of the patterns above speak of the job itself. */
const ABOUT_JOB = 3;

const SAYS: [Workplace, RegExp[]][] = [
  ["hybrid", kind("hybrid", "Hybrid", [String.raw`\bhybrid[- ](?:(?:work(?:ing|place)?|office)[- ])?(?:schedule|arrangement|work(?:ing)? (?:model|policy|environment|set-?up))\b`])],
  ["onsite", kind(String.raw`(?:on-?site|in[- ](?:the[- ])?office|in[- ]person)`, "On-?site", [String.raw`\bwe(?:['’]re| are) (?:an? )?(?:fully )?(?:in[- ]office|in[- ]person|on-?site) (?:company|team)\b`])],
  ["remote", kind("remote", "Remote", [String.raw`\b(?:fully|100%)[- ]remote ${JOB}\b`])],
];
const NOT_REMOTE =
  /\b(?:not|n['’]t|no|unable to|cannot)\b[^.\n]{0,30}\bremote\b|\bremote (?:work |working |applicants |candidates )?(?:is|are|will)(?: not|n['’]t)\b/i;

/** What a remote job's own words say when they do not read as remote; undefined when they agree. */
export function disputedRemote(job: { remote: boolean; description: string }): StatedWorkplace | undefined {
  const said = job.remote ? statedWorkplace(job.description) : undefined;
  return said?.aboutJob && said.workplace !== "remote" ? said : undefined;
}

/** What the posting's text says; undefined when it says nothing clear, or contradicts itself. */
export function statedWorkplace(text: string): StatedWorkplace | undefined {
  const office = findOfficeDays(text);
  if (office) return { workplace: office.days >= 5 ? "onsite" : "hybrid", quote: office.quote, aboutJob: true };
  const found: StatedWorkplace[] = [];
  for (const [workplace, patterns] of SAYS) {
    for (const [n, re] of patterns.entries()) {
      const m = re.exec(text);
      if (!m) continue;
      found.push({ workplace, quote: sentenceAt(text, m.index + m[0].length - 1, 1), aboutJob: n < ABOUT_JOB });
      break;
    }
  }
  if (found.length !== 1) return undefined;
  return found[0]!.workplace === "remote" && NOT_REMOTE.test(text) ? undefined : found[0];
}
