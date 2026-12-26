// How the employer says it is funded: listed on an exchange, money raised, paying its own way, or investors it names.
// Only what it says about itself; "experience at a Series B company" is a requirement. Computed from
// the stored text, never saved, and no effect on the score.

import { sentenceAt } from "./text.ts";

export interface Funding {
  kind: "listed" | "raised" | "own" | "backed";
  label: string;
  quote: string;
}

const MONEY = "[$€£]\\s?\\d[\\d,.]*\\s?(?:billion|million|bn|MM|[MB])\\b\\+?";
const LISTED = /\((?:NYSE(?: American)?|NASDAQ|Nasdaq|LSE|TSX)\s?:\s?([A-Z.]{1,6})\)|\bpublicly traded company \((?:NYSE|NASDAQ|Nasdaq)\s?:\s?([A-Z.]{1,6})\)/g;
const RAISED = new RegExp(`\\bwith (${MONEY}) raised\\b|\\braised\\s+(?:a |an |a total of |over |more than |nearly |approximately |about )*(${MONEY})`, "gi");
const ROUND = new RegExp(`(?:(${MONEY})\\s+)?\\b(Series [A-H]|seed round)\\b(?:\\s+(?:company|startup|funding|round|led|at|from|,? backed))`, "gi");
const OWN = /\b(?:profitable (?:and|,) bootstrapped|bootstrapped (?:and|,|&) (?:profitable|growing)|bootstrapped, profitable|(?:we are|we['’]re) (?:fully |proudly )?bootstrapped)\b/gi;

/** "backed by Accel and Index Ventures", "backed by investors including Accel". */
const BACKED = /\b(?:(?:backed|funded) by|(?:raised|investment|funding) from)\s+(?:[^.\n]{0,70}?\b(?:including|include|like|such as)\s+|(?:investment from |investors from )?)(?=[A-Z]|a16z)[^.\n]{3,}/g;
/** One of the names is an investor's, or the sentence says so. */
const INVESTOR = /\b(?:investors?|VCs?|Ventures?|Capital|Partners|a16z|Andreessen|Sequoia|Accel|Y Combinator|YC|Khosla|Lightspeed|Kleiner|General Catalyst|Conviction)\b/;

/** About your past, their customers, or a duty. */
const NOT_THEM = /\b(?:experience|experienced|you['’]ve|you have|worked at|worked in|background|proven|familiarity|understand|clients?|customers? (?:range|like|includ)|portfolio|startups? that|from (?:Series|seed)|preferred|ideally|prior|previous)\b/i;

export function findFunding(description: string): Funding | undefined {
  const first = (re: RegExp, ok: (m: RegExpMatchArray) => string | undefined, kind: Funding["kind"]): Funding | undefined => {
    for (const m of description.matchAll(re)) {
      const quote = sentenceAt(description, m.index, m[0].length);
      const label = ok(m);
      if (label && !NOT_THEM.test(quote)) return { kind, label, quote };
    }
    return undefined;
  };
  const money = (s: string) => s.replace(/\s+/g, "").replace(/million|MM$/i, "M").replace(/billion|bn$/i, "B").replace(/[.,]$/, "");
  return (
    first(LISTED, (m) => `${/\bpart of [^.(]{0,60}$/.test(description.slice(0, m.index)) ? "Part of a listed company" : "Listed on the stock market"} (${m[1] ?? m[2]})`, "listed") ??
    first(RAISED, (m) => `Says it raised ${money(m[1] ?? m[2]!)}`, "raised") ??
    first(ROUND, (m) => `${m[2]!.replace(/^s/, "S")}${m[1] ? `, ${money(m[1])}` : ""}`, "raised") ??
    first(OWN, () => "Pays its own way, no outside investors named", "own") ??
    first(BACKED, (m) => (INVESTOR.test(m[0]) ? "Names its investors" : undefined), "backed")
  );
}
