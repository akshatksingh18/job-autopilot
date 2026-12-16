// What kind of job a posting is (contract, part-time, temporary, internship) and whether it says it
// pays in an unusual way. Read from the source's employment-type field, the title and the text,
// precision first, with the words that gave each answer. Computed on each view, nothing stored.

import type { JobRecord } from "./types.ts";

export type JobKind = "contract" | "temporary" | "part-time" | "internship";

export interface JobType {
  /** Ways the job differs from full-time, permanent employment; empty for a stated full-time job. */
  kinds: JobKind[];
  /** A contract that may turn into a permanent job. */
  toHire: boolean;
  /** The words, or the source's field, that said so. */
  quote: string;
}

export type PayWarningKind = "unpaid" | "commission" | "equity" | "fee";

export interface PayWarning {
  kind: PayWarningKind;
  quote: string;
}

export const KIND_NAMES: Record<JobKind, string> = {
  contract: "Contract",
  temporary: "Temporary",
  "part-time": "Part-time",
  internship: "Internship",
};

export const PAY_WARNING_NAMES: Record<PayWarningKind, string> = {
  unpaid: "Unpaid",
  commission: "Commission only",
  equity: "Equity only",
  fee: "Asks candidates to pay",
};

type Typed = Pick<JobRecord, "title" | "employmentType" | "description">;

const KIND_ORDER: JobKind[] = ["contract", "temporary", "part-time", "internship"];

const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220);

/** The sentence or bullet around a match. */
function sentenceAt(text: string, index: number, length: number): string {
  const before = text.slice(0, index);
  const start = Math.max(before.lastIndexOf("\n"), before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "));
  const rest = text.slice(index + length);
  const end = /[.!?](?=\s|$)|\n/.exec(rest);
  return tidy(text.slice(start + 1, index + length + (end ? end.index + 1 : rest.length)));
}

function kindsIn(words: string): JobKind[] {
  const out: JobKind[] = [];
  if (/contract|freelance/i.test(words)) out.push("contract");
  if (/temporary|\btemp\b|fixed[- _]?term|seasonal/i.test(words)) out.push("temporary");
  if (/part[- _]?time/i.test(words)) out.push("part-time");
  if (/\bintern(?:ship)?\b/i.test(words)) out.push("internship");
  return out;
}

const WORD = "(?:contract(?:or)?|freelance|temporary|part[- ]time|fixed[- ]term)";
// "Contract Manager" and "Contract Negotiator" are jobs about contracts, not contract jobs.
const ABOUT_CONTRACTS = "(?!\\s+(?:manager|management|negotiator|negotiation|administrator|analyst|specialist|counsel|lifecycle|operations|attorney|review|lead|officer|coordinator|paralegal|intelligence))";
const TITLE_PATTERNS = [
  // "(Contract)", "[12-month contract]", "(Temporary Full Time)"
  new RegExp(`[([][^)\\]]*\\b(?:${WORD}|temp)\\b[^)\\]]*[)\\]]`, "i"),
  // "Recruiter, Contract", "Engineer - Contract to hire", "Engineer | Freelance"
  new RegExp(`(?:,|\\s[-–—|])\\s*(?:\\d{1,2}[- ]months?\\s+)?(?:${WORD}|temp)(?:[- ]to[- ]hire)?(?:\\s+(?:role|position))?\\s*$`, "i"),
  /\bpart[- ]time\b|\bfreelance\b|\bcontract[- ]to[- ]hire\b/i,
  new RegExp(`^(?:contract|temporary|temp)\\b${ABOUT_CONTRACTS}`, "i"),
];

// What may follow "contract" or "part-time" when it describes the job itself.
const NOUN_AFTER = "(?=(?:[- ]to[- ]hire)?(?:,?\\s+(?:[\\w-]+\\s+){0,2}?(?:position|role|opportunity|assignment|engagement|contract|job)\\b|\\s*(?:[.,;!)]|$)|\\s+(?:with|for)\\b))";
const TEXT_PATTERNS = [
  // "This is a six month contract", "this role will be a part-time position"
  new RegExp(`\\bthis (?:(?:role|position|job) )?(?:is|will be) (?:(?:an?|also|currently) )?(?:[\\w$-]+,? ){0,4}?${WORD}${NOUN_AFTER}`, "gim"),
  new RegExp(`\\b(?:for|in) this (?:[\\w-]+ )?${WORD} (?:position|role)\\b`, "gi"),
  new RegExp(`^[\\s•*-]*(?:employment|job|position|contract) type\\s*:[^\\n]{0,40}?\\b${WORD}\\b`, "gim"),
  new RegExp(`^[\\s•*-]*(?:engagement|duration)\\s*:[^\\n]{0,40}?\\b(?:${WORD}|\\d{1,2}[- ]months? contract)\\b`, "gim"),
  /\b\d{1,2}\s?-?\s?months?,? (?:full[- ]time )?(?:fixed[- ]term(?: contract)?|contract[- ](?:position|role|opportunity|offer))\b/gi,
];

// The words up to the noun, so "part-time independent contractor position" says both.
const NOUN_PHRASE = /^(?:[- ]to[- ]hire)?(?:,?\s+(?:[\w-]+,?\s+){0,2}?(?:position|role|opportunity|assignment|engagement|contract|job)\b)?/i;

const NEGATED = /\b(?:not|no|never|isn['’]t|rather than|instead of|if)\b/i;

/** The first match of a pattern that the words just before it do not deny. */
function affirmed(text: string, re: RegExp): { index: number; match: string } | undefined {
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index).split(/[.!?\n]/).pop()!;
    if (!NEGATED.test(before) && !/\b(?:not|no)\b/i.test(m[0])) return { index: m.index, match: m[0] };
  }
  return undefined;
}

/** What the source field, title and text say about the kind of job; undefined when none says. */
export function jobType(job: Typed): JobType | undefined {
  const kinds = new Set<JobKind>();
  const quotes: string[] = [];
  let toHire = false;
  const note = (found: JobKind[], quote: string, words: string) => {
    if (!found.length) return;
    for (const k of found) kinds.add(k);
    quotes.push(quote);
    if (/to[- ]hire/i.test(words)) toHire = true;
  };

  const field = job.employmentType ?? "";
  note(kindsIn(field), `Listed as ${field}`, field);
  for (const re of TITLE_PATTERNS) {
    const m = re.exec(job.title);
    if (!m) continue;
    note(kindsIn(m[0]), job.title, m[0]);
    break;
  }
  for (const re of TEXT_PATTERNS) {
    const hit = affirmed(job.description, re);
    if (!hit) continue;
    const sentence = sentenceAt(job.description, hit.index, hit.match.length);
    const tail = NOUN_PHRASE.exec(job.description.slice(hit.index + hit.match.length))![0];
    note(kindsIn(hit.match + tail), sentence, sentence);
    break;
  }

  if (kinds.size) {
    // The posting's own words explain more than its field.
    const quote = quotes.find((q) => !q.startsWith("Listed as ") && q !== job.title) ?? quotes[0]!;
    return { kinds: KIND_ORDER.filter((k) => kinds.has(k)), toHire, quote };
  }
  return /full[- _]?time|permanent/i.test(field) ? { kinds: [], toHire: false, quote: `Listed as ${field}` } : undefined;
}

const WARNING_PATTERNS: [PayWarningKind, RegExp][] = [
  ["unpaid", /\bunpaid (?:internship|position|role|opportunity|volunteer|trial)\b|\b(?:position|role|internship) is unpaid\b|\bthis is an? (?:[\w-]+ )?unpaid\b/gi],
  ["commission", /\bcommission[- ]only\b|\b100% commission(?:[- ]based)?\b|\bpurely commission[- ]based\b/gi],
  ["equity", /\bequity[- ]only\b/gi],
  [
    "fee",
    /\b(?:you|candidates?|applicants?|trainees?) (?:(?:will|must|are required to|need to|have to) )?pays? (?:an? |the )?(?:\$[\d,]+ )?(?:\w+ )?(?:training|registration|placement|application|onboarding) fee\b|\b(?:training|registration|placement) fee (?:of \$[\d,]+ )?(?:is )?(?:required|payable)\b/gi,
  ],
];

/** Ways the posting says the job does not pay a wage, or asks the candidate for money. */
export function payWarnings(job: Pick<Typed, "title" | "description">): PayWarning[] {
  const text = `${job.title}\n${job.description}`;
  const out: PayWarning[] = [];
  for (const [kind, re] of WARNING_PATTERNS) {
    const hit = affirmed(text, re);
    if (hit) out.push({ kind, quote: sentenceAt(text, hit.index, hit.match.length) });
  }
  return out;
}

/** Not a permanent full-time job with a wage, as far as the posting says. */
export function notPermanent(job: Typed): boolean {
  return Boolean(jobType(job)?.kinds.length) || payWarnings(job).length > 0;
}
