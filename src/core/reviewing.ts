// Small things a posting says about how it handles applicants: that it reads applications as they
// arrive, that an interview is in person, and that the pay shown includes commission. Read from the
// stored text with the sentence that says so, never saved.

import type { JobRecord } from "./types.ts";

const sentences = (text: string): string[] =>
  text
    .split(/\n|(?<=[.!?])\s+(?=[A-Z<“"])/)
    .map((s) => s.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " ").replace(/^[\s•*·–—-]+/, "").trim())
    .filter((s) => s.length > 8 && s.length < 500);

const ROLLING = /\b(?:applications?|resumes?|résumés?|interns?)\b[^.]{0,60}\bon a rolling basis\b/i;
const EARLY = /\b(?:encouraged? (?:you )?to apply early|early applications? (?:is|are) (?:strongly )?encouraged|apply early)\b/i;

/** The posting says applications are read as they come in, or asks for early ones. */
export function readAsTheyArrive(description: string): string | undefined {
  if (!/rolling basis|apply early|early application/i.test(description)) return undefined;
  return sentences(description).find((s) => ROLLING.test(s) || EARLY.test(s));
}

const IN_PERSON = /\b(?:in[- ]person|on-?site|face[- ]to[- ]face)\b/i;
const FOR_YOU = /\b(?:(?:applicants?|candidates?) (?:who|may|will|must)|you(?:['’]ll| will| may)|interviews?\b[^.]{0,40}\bmay be held|includes? (?:one|an?)|rounds?|you['’]re invited)\b/i;
/** Someone else's interviews: a recruiting duty. */
const DUTY = /^(?:coordinat|schedul|support|manag|host|greet|facilitat|provid|act|serve|own|lead|partner|handl|deliver|experience)|\b(?:logistics|you(?:['’]ll| will) (?:be (?:primarily )?responsible|own|manage|host|coordinate|schedule|support)|greet candidates|host candidates|experience (?:for|with)|interview guides|this team|this is a)\b/i;

/** The posting says an interview is, or may be, in person. */
export function inPersonInterview(description: string): string | undefined {
  if (!/in[- ]person|on-?site|face[- ]to[- ]face/i.test(description)) return undefined;
  return sentences(description).find((s) => {
    const near = /\binterviews?\b/i.test(s) && IN_PERSON.test(s.replace(/\bvirtual (?:and |or )?on-?site\b/gi, ""));
    return near && FOR_YOU.test(s) && !DUTY.test(s);
  });
}

const ON_TARGET = /\bOTE\b|\bon[- ]target earnings\b|\bcommissions?\b/i;

/** The sentence giving the shown pay as on-target earnings; a general line about sales roles is no such sentence. */
export function payWithCommission(job: Pick<JobRecord, "salary" | "description">): string | undefined {
  const figures = [job.salary?.min, job.salary?.max].filter((v): v is number => !!v && v >= 1000);
  if (!figures.length || !ON_TARGET.test(job.description)) return undefined;
  const says = (s: string, v: number) => s.includes(v.toLocaleString("en-US")) || (v % 1000 === 0 && new RegExp(`\\b${v / 1000}\\s?k\\b`, "i").test(s));
  return sentences(job.description).find((s) => ON_TARGET.test(s) && figures.some((v) => says(s, v)) && !/\bfor (?:sales|commissionable) roles\b|\bbefore commissions?\b|\bif (?:applicable|eligible)\b/i.test(s));
}
