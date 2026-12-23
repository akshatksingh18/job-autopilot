// The checks a posting says an offer depends on: background, drugs, driving record. Computed from the
// stored text, never saved, and no effect on the score.

import { sentenceAt } from "./text.ts";

export interface HireCheck {
  kind: "background" | "drug" | "driving" | "credit";
  quote: string;
}

export const HIRE_CHECK_NAMES: Record<HireCheck["kind"], string> = { background: "Background check", drug: "Drug test", driving: "Driving record", credit: "Credit check" };

const RULES: [HireCheck["kind"], RegExp][] = [
  ["background", /\b(?:background|criminal(?: record| history)?) (?:checks?|screen(?:ing)?s?|investigations?|verification)\b/gi],
  ["drug", /\bdrug[- ](?:tests?|testing|screen(?:ing)?s?)\b/gi],
  ["driving", /\b(?:motor vehicle|driving) (?:records?|reports?)\b/gi],
  ["credit", /\bcredit checks?\b/gi],
];
/** It has to bear on the applicant, not be a duty or a warning about scams. */
const ON_YOU = /\b(?:offers?|condition(?:al|ed|s)?|contingent|subject to|must (?:be able to )?(?:pass|complete|undergo)|required to (?:pass|complete|undergo)|(?:pass|undergo|complete)\b[^.]{0,40}\bchecks?|successful(?:ly)? (?:complet\w+|candidates?)|if you are selected|applicants? will|candidates? (?:will|may|must)|for applicants|employment)\b/i;
const NOT_YOU = /\b(?:never|will not) (?:ask|pay|request|charge)|\bpay money\b|^(?:coordinate|manage|share|run|conduct|process|own|lead|initiate|oversee|partner|support)\b|\b(?:focus on|paperwork|coordinating|responsible for|knowledge|expertise)\b/i;

export function findHireChecks(description: string): HireCheck[] {
  const out: HireCheck[] = [];
  for (const [kind, re] of RULES) {
    for (const m of description.matchAll(re)) {
      const quote = sentenceAt(description, m.index, m[0].length);
      if (!ON_YOU.test(quote) || NOT_YOU.test(quote)) continue;
      out.push({ kind, quote });
      break;
    }
  }
  return out;
}
