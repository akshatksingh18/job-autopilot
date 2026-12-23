// How often an employer lets you apply: a cap on applications in a period, and how long to wait before
// trying for the same role again. Read from the posting's own words, never saved.

export interface ApplyLimit {
  max: number;
  days: number;
  /** "30 days", "6 months": the period in the posting's words. */
  period: string;
  /** Advice ("we suggest", "please avoid") and not a rule. */
  soft: boolean;
  quote: string;
}

export interface ReapplyWait {
  /** Null when it names a season instead of a period. */
  days: number | null;
  quote: string;
}

export interface ApplyRules {
  limit?: ApplyLimit;
  reapply?: ReapplyWait;
}

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twelve: 12, once: 1, twice: 2 };
const NUM = "(\\d{1,3}|an?|one|two|three|four|five|six|ten|twelve)";
const UNIT = "(day|week|month|year)s?";
const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30.4, year: 365 };
/** "within a 90-day period", "in 30 days", "every 6 months", "per year". */
const PERIOD = `\\b(?:within|during|in|every|per|over|each)\\s+(?:any\\s+|a\\s+|the\\s+|rolling\\s+|last\\s+|same\\s+)*(?:${NUM}[- ]?)?${UNIT}\\b`;

const CAP = new RegExp(`\\b(?:up to|maximum of|limited to|no more than|at most|only (?:consider|accept|review|submit))\\s+${NUM}\\s+(?:\\w+\\s+){0,2}?applications?\\b[^.]{0,60}?${PERIOD}`, "i");
const TIMES = new RegExp(`\\b(?:(?:re)?apply(?:ing)?)\\b[^.]{0,40}?\\b(once|twice)\\s+(?:${PERIOD}|(?:a|every)\\s+(?:${NUM}[- ]?)?${UNIT}\\b)`, "i");
const SOFT = /\b(?:suggest|recommend|please avoid|encourage|advise)\b/i;
const WAIT = new RegExp(`\\b(?:not|can(?:not|['’]t)|may not|unable to|wait)\\b[^.]{0,80}\\b(?:re-?apply|apply again)\\b[^.]{0,120}?\\b(?:within|for|until|after)\\s+(?:at least\\s+)?${NUM}[- ]?${UNIT}\\b`, "i");
const WAIT_FIRST = new RegExp(`\\b(?:wait|after)\\s+(?:at least\\s+)?${NUM}[- ]?${UNIT}\\s+(?:before|to)\\s+(?:you\\s+)?(?:re-?apply|apply(?:ing)? again)`, "i");
const SEASON = /\bre-?apply when the next\b[^.]{0,30}\bseason\b/i;

const count = (s: string | undefined): number => (s === undefined ? 1 : (NUMBERS[s.toLowerCase()] ?? Number(s)));
const days = (n: string | undefined, unit: string): number => Math.round(count(n) * UNIT_DAYS[unit.toLowerCase()]!);
const period = (n: string | undefined, unit: string): string => {
  const c = count(n);
  return `${c === 1 ? "a" : c} ${unit.toLowerCase()}${c === 1 ? "" : "s"}`;
};

export function findApplyRules(description: string): ApplyRules | undefined {
  if (!/appl(?:y|ying|ications?)\b/i.test(description)) return undefined;
  const out: ApplyRules = {};
  for (const part of description.split(/\n|(?<=[.!?])\s*(?=[A-Z<])/)) {
    if (!/appl(?:y|ying|ications?)\b/i.test(part) || part.length > 600) continue;
    const s = part.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " ").replace(/^[\s•*·–—-]+/, "").trim();
    if (!out.limit) {
      const cap = CAP.exec(s);
      const times = cap ? null : TIMES.exec(s);
      if (cap) out.limit = { max: count(cap[1]), days: days(cap[2], cap[3]!), period: period(cap[2], cap[3]!), soft: SOFT.test(s), quote: s };
      else if (times) {
        const [n, unit] = times[3] ? [times[2], times[3]] : [times[4], times[5]!];
        out.limit = { max: count(times[1]), days: days(n, unit), period: period(n, unit), soft: SOFT.test(s), quote: s };
      }
    }
    if (!out.reapply) {
      const wait = WAIT.exec(s) ?? WAIT_FIRST.exec(s);
      if (wait) out.reapply = { days: days(wait[1], wait[2]!), quote: s };
      else if (SEASON.test(s)) out.reapply = { days: null, quote: s };
    }
  }
  return out.limit || out.reapply ? out : undefined;
}

export interface LimitUse {
  /** Your applications inside the period. */
  used: number;
  /** When the oldest of them leaves the period, once the cap is reached (YYYY-MM-DD). */
  freeOn: string | null;
}

/** How much of a cap your own applications have used; `sentAt` holds the date of each one at this employer. */
export function limitUse(limit: ApplyLimit, sentAt: readonly string[], now = Date.now()): LimitUse {
  const inside = sentAt.map((d) => Date.parse(d)).filter((t) => t <= now && now - t < limit.days * 86_400_000).sort((a, b) => a - b);
  const leaves = inside[inside.length - limit.max];
  return { used: inside.length, freeOn: leaves === undefined ? null : new Date(leaves + limit.days * 86_400_000).toISOString().slice(0, 10) };
}

/** "1 application a month", "up to 5 applications in 30 days". */
export const limitLabel = (l: ApplyLimit): string => `${l.max === 1 ? "One application" : `Up to ${l.max} applications`} in ${l.period}${l.soft ? " (advice, not a rule)" : ""}`;
