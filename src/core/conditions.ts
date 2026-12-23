// Working conditions a posting states: how much travel, being on call, and night, weekend or shift
// work. Precision first, with the sentence that gave each answer. Computed from the stored text, so
// nothing is saved.

export interface Travel {
  /** The highest share of time the posting states; undefined when it only says "occasional". */
  percent?: number;
  amount: "none" | "occasional" | "percent";
  quote: string;
}

export interface Duty {
  quote: string;
}

/** The sentence or bullet around a match, so a quote reads on its own. */
function around(text: string, index: number, length: number): { before: string; quote: string } {
  const head = text.slice(Math.max(0, index - 200), index);
  const start = index - head.length + Math.max(0, ...[...head.matchAll(/\n|•|[.!?]\s+/g)].map((m) => m.index + m[0].length));
  const tail = text.slice(index + length, index + length + 160);
  const stop = /\n|•|[.!?](?=\s|$)/.exec(tail);
  const end = index + length + (stop ? stop.index : tail.length);
  return { before: text.slice(start, index), quote: text.slice(start, end).replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220) };
}

const RANGE = "(?<low>\\d{1,3})(?:\\s*%?\\s*(?:-|–|to|(?<=between\\s{1,3}\\d{1,3}\\s?%\\s?)and)\\s*(?<high>\\d{1,3}))?\\s*(?:%|percent\\b)";
/** What sits between "travel" and its figure: "travel is anticipated at", "travel as needed (up to". */
const LEADING =
  "(?:[\\s,]+(?:requirements?|expectations?|required|percentage|expected|anticipated|estimated|is|will|would|may|can|to|be|as|needed|frequently|often|regularly|between|at|of|to\\s+(?:customers?|clients?|(?:customer\\s+)?sites?)))*" +
  "[\\s:(\\[–—-]*";
const ABOUT = "(?:up to|approximately|approx\\.?|about|around|at least|~)";
/** "Travel reimbursement" and "travel company" are not travel you do. */
const NOT_TRIPS = "(?![\\s-]*(?:reimburse|expense|cost|insurance|stipend|benefit|perk|discount|credit|budget|allowance|industry|company|companies|platform|product|booking|tech|agenc))";

const PERCENT_PATTERNS = [
  // "Willingness to travel to customer sites up to 25%".
  `\\b(?:willing(?:ness)?|able|ability|required|expect(?:ed)?|need(?:ed)?|must|will|may|comfortable|open)\\b[^.\\n%]{0,30}?\\btravel(?:ing|ling)?\\b${NOT_TRIPS}[^.\\n%$]{0,60}?${RANGE}`,
  // "Travel: 10%", "Travel requirements: up to 25%".
  `\\btravel(?:ing|ling)?${LEADING}(?:${ABOUT}\\s*)?~?\\s*${RANGE}(?!\\s*(?:off|discount|reimburs|cover|paid))`,
  // "25% travel", "up to 50% of the time traveling".
  `${RANGE}\\s+(?:of\\s+(?:(?:the\\s+|your\\s+)?time\\s+)?)?(?:(?:domestic|international|business|variable|overnight|global)\\s+(?:and\\s+(?:domestic|international)\\s+)?)?travel(?:ing|ling)?\\b${NOT_TRIPS}`,
].map((p) => new RegExp(p, "gi"));
/** "Occasional travel to client sites, up to 25%", where the figure closes the sentence. */
const OCCASIONAL_PERCENT = new RegExp(`\\b(?:occasional|periodic|limited|some|minimal|regular|frequent)\\s+(?:(?:domestic|international|business|overnight)\\s+)?travel\\b${NOT_TRIPS}[^.\\n%$]{0,60}?${RANGE}\\s*(?=[).,;]|$|\\n|of (?:the |your )?time)`, "gi");
PERCENT_PATTERNS.push(OCCASIONAL_PERCENT);
const PAID_FOR = /\b(?:cover|pay|reimburs)\w*\b[^.]{0,20}$/i;
const OCCASIONAL =
  /\b(?:occasional(?:ly)?|periodic(?:ally)?|infrequent|minimal|limited|some)\s+(?:(?:domestic|international|business|overnight)\s+)?travel\b|\btravel\s+(?:occasionally|periodically)\b/i;
const NO_TRAVEL = /\bno travel (?:is )?(?:required|necessary|expected|needed)\b|\btravel (?:is )?not (?:required|necessary|expected)\b/i;

export function findTravel(text: string): Travel | undefined {
  let best: Travel | undefined;
  for (const re of PERCENT_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const percent = Math.max(Number(m.groups!.low), Number(m.groups!.high ?? 0));
      if (percent > 100 || (best && best.percent! >= percent)) continue;
      const { before, quote } = around(text, m.index, m[0].length);
      if (PAID_FOR.test(before)) continue;
      best = { percent, amount: percent ? "percent" : "none", quote };
    }
  }
  if (best) return best;
  for (const [amount, re] of [["occasional", OCCASIONAL], ["none", NO_TRAVEL]] as const) {
    const m = re.exec(text);
    if (!m) continue;
    const { before, quote } = around(text, m.index, m[0].length);
    // "Experience in AI or travel is not required" is about a background, not trips.
    if (amount === "none" && /\b(?:or|and|in|of)\s+$/i.test(before)) continue;
    return { amount, quote };
  }
  return undefined;
}

const NEGATED = /(?:\b(?:no|not|never|without|zero|free of|avoid)|n['’]t)\b[^.,;]{0,45}$/i;
/** A company that sells paging or scheduling tools is not asking you to be on call. */
const ABOUT_PRODUCT = /\b(?:our (?:product|platform|software|tool)|helps? (?:\w+ )?(?:teams|customers|companies|engineers|businesses))\b/i;

function duty(text: string, re: RegExp, unless?: RegExp): Duty | undefined {
  for (const m of text.matchAll(re)) {
    const { before, quote } = around(text, m.index, m[0].length);
    if (NEGATED.test(before) || ABOUT_PRODUCT.test(quote) || (unless?.test(quote) && !/shift/i.test(m[0]))) continue;
    return { quote };
  }
  return undefined;
}

const ON_CALL =
  /\bon[- ]call\s+(?:rotations?|duty|duties|shifts?|responsibilit(?:y|ies))\b|\b(?:participat(?:e|es|ing|ion)\s+in|take part in|join(?:ing)?|share in|be|being)\s+(?:(?:an?|the|our)\s+)?(?:(?:\w+|24\/7)\s+)?on[- ]call\b/gi;
const SHIFTS =
  /\b(?:night|overnight|weekend|evening|rotating|swing|graveyard)(?:\s+(?:and|or|\/)\s*(?:night|weekend|evening|holiday))?\s+(?:shifts?|work|hours|coverage|availability)\b|\bwork(?:ing)?\s+(?:\w+\s+)?(?:nights|weekends|evenings)\b|\bshift[- ]based\s+(?:role|position|work|schedule)\b/gi;

export const findOnCall = (text: string): Duty | undefined => duty(text, ON_CALL);
/** Now and then, or a remark about being on call, is not shift work. */
const NOW_AND_THEN = /\b(?:occasional(?:ly)?|as needed|if needed|when needed|sometimes|rare(?:ly)?|from time to time|on[- ]call)\b/i;

export const findShifts = (text: string): Duty | undefined => duty(text, SHIFTS, NOW_AND_THEN);
