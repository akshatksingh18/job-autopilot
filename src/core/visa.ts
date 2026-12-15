// Work-authorisation signals read from posting text. Rules favour precision: the bare word
// "sponsorship" is ignored because it also matches event sponsors and card BIN sponsorship.

import type { VisaSignal, VisaStatus } from "./types.ts";
import { excerpt } from "./text.ts";

const VISA_WORDS = String.raw`(?:visa|immigration|employment|work authori[sz]ation|h-?1-?b|sponsorship|work permit)`;

const NO_SPONSORSHIP: RegExp[] = [
  // "will not sponsor", "unable to offer visa sponsorship", "do not provide H-1B sponsorship"
  new RegExp(
    String.raw`(?:not|unable to|cannot|can't|won't|will not|do not|don't|does not|doesn't|are not able to|is not able to)\s+(?:currently\s+|presently\s+)?(?:be\s+able\s+to\s+)?(?:offer|provide|support|sponsor)(?:ing|s)?\b[^.]{0,40}?${VISA_WORDS}`,
    "i",
  ),
  /\b(?:will|do|does|can|are)\s+not\s+(?:be\s+)?sponsor(?:ing|ed)?\b/i,
  /without\s+(?:the\s+)?(?:need|requirement|necessity)\s+(?:for|of)\s+(?:current\s+or\s+future\s+|future\s+|any\s+)?(?:employer\s+|company\s+)?(?:visa\s+|immigration\s+)?sponsorship/i,
  /without\s+(?:current\s+or\s+future\s+|future\s+|any\s+)?(?:employer\s+|company\s+)?(?:visa\s+|immigration\s+)?sponsorship/i,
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
  /\bitar\b[^.]{0,80}?\b(?:u\.?s\.?|united states)\s+person/i,
  /\b(?:green card|permanent resident)s?\s+(?:holders?\s+)?(?:only|required)/i,
];

const CLEARANCE: RegExp[] = [
  /\b(?:active|current)\s+(?:secret|top secret|ts\/sci|ts|public trust)\b[^.]{0,20}?clearance/i,
  /\b(?:secret|top secret|ts\/sci|security|public trust)\s+clearance\b[^.]{0,30}?\b(?:required|must|is a requirement)/i,
  /\bmust\s+(?:be\s+able\s+to\s+)?(?:obtain|hold|possess|have)\s+(?:and\s+maintain\s+)?(?:an?\s+)?(?:active\s+)?(?:secret|top secret|ts\/sci|security|dod)\s+(?:security\s+)?clearance/i,
];

const SPONSORS: RegExp[] = [
  /(?:visa|h-?1-?b|immigration)\s+sponsorship\s+(?:is\s+)?(?:available|offered|provided|possible)/i,
  /\b(?:will|can|do|does|are able to|happy to|willing to)\s+(?:offer|provide|sponsor|support)(?:s|ing)?\b[^.]{0,30}?(?:visas?|h-?1-?b|immigration|sponsorship)/i,
  /\bsponsor(?:ship)?\s+(?:for\s+)?(?:h-?1-?b|work\s+visas?|visas?)\s+(?:is\s+)?available/i,
  /\bwe\s+sponsor\s+(?:visas|h-?1-?b)/i,
];

const NEGATION_BEFORE = /\b(?:not|no|unable|cannot|can't|won't|don't|doesn't|never|without)\b[^.]{0,25}$/i;

const EVERIFY = /\be-?verify\b/i;

const RANK: Record<VisaStatus, number> = {
  clearance_required: 4,
  citizenship_required: 3,
  no_sponsorship: 2,
  sponsors: 1,
  unknown: 0,
};

function firstHit(text: string, patterns: RegExp[], checkNegation = false): string | undefined {
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    if (checkNegation && NEGATION_BEFORE.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
    return excerpt(text, re, 60);
  }
  return undefined;
}

export function detectVisa(text: string): VisaSignal {
  const evidence: string[] = [];
  let status: VisaStatus = "unknown";
  const consider = (s: VisaStatus, hit: string | undefined) => {
    if (!hit) return;
    evidence.push(hit);
    if (RANK[s] > RANK[status]) status = s;
  };
  consider("clearance_required", firstHit(text, CLEARANCE));
  consider("citizenship_required", firstHit(text, CITIZENSHIP));
  consider("no_sponsorship", firstHit(text, NO_SPONSORSHIP));
  if (status === "unknown") consider("sponsors", firstHit(text, SPONSORS, true));
  return { status, evidence, everify: EVERIFY.test(text) };
}

export const VISA_LABELS: Record<VisaStatus, string> = {
  clearance_required: "Clearance required",
  citizenship_required: "Citizenship required",
  no_sponsorship: "No sponsorship",
  sponsors: "Sponsors visas",
  unknown: "Not stated",
};
