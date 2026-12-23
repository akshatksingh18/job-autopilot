// Work-authorisation signals read from posting text. Rules favour precision: the bare word
// "sponsorship" is ignored because it also matches event sponsors and card BIN sponsorship.

import type { Country, VisaSignal, VisaStatus } from "./types.ts";
import { PREFERRED_HEADING } from "./requirements.ts";
import { sentenceAt } from "./text.ts";

const VISA_WORDS = String.raw`(?:visa|immigration|employment|work authori[sz]ation|h-?1-?b|sponsorship|work permit)`;

const NO_SPONSORSHIP: RegExp[] = [
  // "will not sponsor", "unable to offer visa sponsorship", "do not provide H-1B sponsorship"
  new RegExp(
    String.raw`(?:not|unable to|cannot|can't|won't|will not|do not|don't|does not|doesn't|are not able to|is not able to)\s+(?:currently\s+|presently\s+)?(?:be\s+able\s+to\s+)?(?:offer|provide|support|sponsor)(?:ing|s)?\b[^.]{0,40}?${VISA_WORDS}`,
    "i",
  ),
  /\b(?:will|do|does|can|are)\s+not\s+(?:be\s+)?sponsor(?:ing|ed)?\b/i,
  // Not "without sponsorship for an export license", which is about export rules.
  /without\s+(?:(?:the\s+)?(?:need|requirement|necessity)\s+(?:for|of)\s+)?(?:current\s+or\s+future\s+|future\s+|any\s+)?(?:employer\s+|company\s+)?(?:visa\s+|immigration\s+)?sponsorship(?!\s+(?:for|of)\s+(?:an?\s+)?export)/i,
  /\bdoes\s+not\s+require\s+(?:\w+\s+)?sponsorship/i,
  /\bno\s+(?:\w+\s+)?sponsorship\s+(?:is\s+)?(?:currently\s+|presently\s+)?(?:available|offered|provided)/i,
  /\b(?:role|position|job)\s+does\s+not\s+include\s+(?:\w+\s+)?sponsorship/i,
  /(?:visa|immigration|h-?1-?b)\s+sponsorship\s+(?:is\s+)?(?:not|un)\s?(?:available|offered|provided|possible)/i,
  /\bno\s+(?:visa|immigration|h-?1-?b)\s+sponsorship/i,
  /not\s+eligible\s+for\s+(?:visa|immigration)\s+sponsorship/i,
  /(?:opt|cpt|stem opt|f-?1)[^.]{0,30}?(?:not\s+(?:accepted|eligible|considered)|ineligible)/i,
  /(?:not|cannot|unable to)\s+(?:accept|consider)[^.]{0,30}?\b(?:opt|cpt|f-?1|h-?1-?b)\b/i,
];

const CITIZENSHIP: RegExp[] = [
  /\b(?:u\.?s\.?|united states)\s+citizen(?:s|ship)?\b[^.]{0,30}?\b(?:required|only|is a requirement|must)/i,
  /\bmust\s+(?:be|hold)\s+(?:a\s+)?(?:u\.?s\.?|united states)\s+citizen/i,
  /\b(?:u\.?s\.?|united states)\s+persons?\b[^.]{0,30}?\b(?:only|required)/i,
  /\b(?:only|requires?)\s+(?:u\.?s\.?|united states)\s+citizens/i,
  /\brequires?\s+(?:u\.?s\.?|united states)\s+(?:person|citizen)/i,
  // On a line of its own: "- U.S. citizenship and an active ...", "| U.S. Citizens".
  /(?:^|[\n|])[^\w\n|]*(?:u\.?s\.?|united states)\s+(?:citizenship\b|citizens?\s*(?:only\s*)?(?=$|[\n|]))/i,
  /\bitar\b[^.]{0,80}?\b(?:u\.?s\.?|united states)\s+person/i,
  /\b(?:green card|permanent resident)s?\s+(?:holders?\s+)?(?:only|required)/i,
];

const CLEARANCE: RegExp[] = [
  /\b(?:active|current)\s+(?:u\.?s\.?\s+)?(?:government\s+)?(?:secret|top secret|ts\/sci|ts|public trust|security)\b[^.\n]{0,70}?clearance/i,
  /\b(?:ability|able|eligib\w+|willing\w*)\b[^.\n]{0,40}?\bobtain\b[^.\n]{0,60}?\bclearance/i,
  /\bmust\s+(?:possess|hold|have)\s+(?:an?\s+)?(?:active\s+)?clearance/i,
  /\b(?:secret|top secret|ts\/sci|security|public trust)\s+clearance\b[^.]{0,30}?\b(?:required|must|is a requirement)/i,
  /\bmust\s+(?:be\s+able\s+to\s+)?(?:obtain|hold|possess|have)\s+(?:and\s+maintain\s+)?(?:an?\s+)?(?:active\s+)?(?:secret|top secret|ts\/sci|security|dod)\s+(?:security\s+)?clearance/i,
];

const SPONSORS: RegExp[] = [
  /(?:visa|h-?1-?b|immigration)\s+sponsorship\s+(?:is\s+)?(?:available|offered|provided|possible)/i,
  /\b(?:will|can|do|does|are able to|happy to|willing to)\s+(?:offer|provide|sponsor|support)(?:s|ing)?\b[^.]{0,30}?(?:visas?|h-?1-?b|immigration|sponsorship)/i,
  /\bsponsor(?:ship)?\s+(?:for\s+)?(?:h-?1-?b|work\s+visas?|visas?)\s+(?:is\s+)?available/i,
  /\bwe\s+sponsor\s+(?:visas|h-?1-?b)/i,
  /\bwe\s+(?:also\s+)?(?:offer|provide|support)\b[^.\n]{0,40}?\b(?:visa|h-?1-?b|immigration)\s+(?:sponsorship|support|transfers?)/i,
  /\b(?:can|will|do)\s+(?:consider|accept|support)\s+h-?1-?b\s+transfers?/i,
  // A benefit on a line of its own: "- Visa sponsorship", "Relocation support and visa sponsorship where applicable".
  /(?:^|\n)[^\w\n]*(?:relocation\s+(?:support|assistance|package)?\s*(?:and|&|\+)\s*)?visa\s+sponsorship(?:\s*(?:and|&|\+)\s*relocation[^\n.]{0,20})?(?:\s+(?:where applicable|available|support|assistance))?[^\w\n:]*(?=\n|$)/i,
];
/** "We can sponsor visas to Germany; for any other country, ...": nothing for a job in the United States. */
const SPONSORS_ELSEWHERE = /^[^.\n]{0,40}?(?:\bfor\s+\w+\s+only\b|\bany\s+other\s+country\b)/i;
/** A sponsor line that the next words take back. */
const TAKEN_BACK = /^\W*(?:is\s+)?(?:not|no|un)\w*\b/i;
/** Said to be welcome or not needed, as against required. */
const OPTIONAL = /\bprefer(?:red|ably|ence)\b|\ba (?:strong |big |huge )?plus\b|\bbonus\b|\bnice[- ]to[- ]have\b|\bencouraged\b|\bdesir(?:ed|able)\b|\bnot (?:be )?(?:required|necessary|needed)\b|\bno (?:\w+ )?(?:security )?clearance\b/i;
const NEEDED = /(?<!\bnot (?:be )?)\brequired\b|\bmust\b/i;

const NEGATION_BEFORE = /\b(?:not|no|unable|cannot|can't|won't|don't|doesn't|never|without)\b[^.]{0,25}$/i;

const EVERIFY = /\be-?verify\b/i;

const RANK: Record<VisaStatus, number> = {
  clearance_required: 4,
  citizenship_required: 3,
  no_sponsorship: 2,
  sponsors: 1,
  unknown: 0,
};

/** Whether the bullets around a match sit under a heading such as "Preferred:" or "Nice to have". */
function underPreferred(text: string, index: number): boolean {
  const lines = text.slice(Math.max(0, index - 3000), index).split("\n").slice(0, -1);
  for (const line of lines.reverse()) {
    const heading = line.trim();
    if (!heading || /^[-•*–—]/.test(heading)) continue;
    return heading.length <= 60 && !/[.!?]$/.test(heading) && PREFERRED_HEADING.test(heading);
  }
  return false;
}

/** A clearance or citizenship line that is only welcome, or says none is needed. */
function optional(text: string, m: RegExpExecArray): boolean {
  const said = sentenceAt(text, m.index, m[0].length);
  if (/\bno (?:\w+ )?(?:security )?clearance\b/i.test(said)) return true;
  if (NEEDED.test(said)) return false;
  return OPTIONAL.test(said) || underPreferred(text, m.index);
}

function negated(text: string, m: RegExpExecArray): boolean {
  return NEGATION_BEFORE.test(text.slice(Math.max(0, m.index - 30), m.index)) || TAKEN_BACK.test(text.slice(m.index + m[0].length, m.index + m[0].length + 30));
}

const elsewhere = (text: string, m: RegExpExecArray): boolean => SPONSORS_ELSEWHERE.test(text.slice(m.index + m[0].length, m.index + m[0].length + 90));

function quoteAt(text: string, m: RegExpExecArray, radius = 60): string {
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

/** The first match of any pattern that `skip` does not rule out, quoted. */
function firstHit(text: string, patterns: RegExp[], skip?: (text: string, m: RegExpExecArray) => boolean): string | undefined {
  for (const re of patterns) {
    for (const m of text.matchAll(new RegExp(re.source, `${re.flags}g`))) if (!skip?.(text, m)) return quoteAt(text, m);
  }
  return undefined;
}

/** `country` is where the job is, when known: an offer to sponsor for one country abroad counts only there. */
export function detectVisa(text: string, country: Country = "unknown"): VisaSignal {
  const evidence: string[] = [];
  let status: VisaStatus = "unknown";
  const consider = (s: VisaStatus, hit: string | undefined) => {
    if (!hit) return;
    evidence.push(hit);
    if (RANK[s] > RANK[status]) status = s;
  };
  consider("clearance_required", firstHit(text, CLEARANCE, optional));
  consider("citizenship_required", firstHit(text, CITIZENSHIP, optional));
  consider("no_sponsorship", firstHit(text, NO_SPONSORSHIP));
  if (status === "unknown") consider("sponsors", firstHit(text, SPONSORS, (t, m) => negated(t, m) || (country !== "other" && elsewhere(t, m))));
  return { status, evidence, everify: EVERIFY.test(text) };
}

export const VISA_LABELS: Record<VisaStatus, string> = {
  clearance_required: "Clearance required",
  citizenship_required: "Citizenship required",
  no_sponsorship: "No sponsorship",
  sponsors: "Sponsors visas",
  unknown: "Not stated",
};
