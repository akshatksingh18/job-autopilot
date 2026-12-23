// Deterministic enrichment: seniority, experience, remote/workplace, country, salary, visa.

import type { Enrichment, Level, RawJob, Salary, Workplace } from "./types.ts";
import { inferCountry } from "./places.ts";
import { normalizeText } from "./text.ts";
import { detectVisa } from "./visa.ts";
import { statedWorkplace } from "./workplace.ts";

const word = (alts: string) => new RegExp(String.raw`(?:^|[^a-z0-9])(?:${alts})(?=[^a-z0-9]|$)`);
const SENIORITY_RULES: [RegExp, Level][] = [
  [word("intern|internship|co op|co-op|apprentice"), "intern"],
  [word("vp|vice president|director|head of|chief"), "director"],
  [word("principal|distinguished|fellow|l7"), "principal"],
  [word("staff|lead|architect|l6"), "staff"],
  [word("senior|sr|iii|iv|l5"), "senior"],
  [word("junior|jr|entry|entry level|early career|new grad|new college grad|graduate|associate|i|l3|level 1"), "entry"],
  [word("ii|mid|mid level|intermediate|l4|level 2"), "mid"],
];
/** "Engineer 2", "SDE 3": a number right after the job noun, read like I, II and III. */
const NUMBERED_LEVEL = /\b(?:engineer|developer|sde|swe|scientist|analyst)[ -]*([123])\b(?!\s*(?:\+|-?\s*(?:years?|yrs?|months?|openings?|positions?)\b))/i;
const NUMBER_LEVELS: Record<string, Level> = { "1": "entry", "2": "mid", "3": "senior" };
const MANAGER = word("manager|mgr");
const NON_PEOPLE_MANAGER = word("product manager|program manager|project manager|account manager");

export function inferSeniority(title: string): Level {
  // "Member of Technical Staff" is a job family, not the staff level.
  const t = normalizeText(title).replace(/\btechnical staff\b/g, " ");
  for (const [re, level] of SENIORITY_RULES.slice(0, 2)) if (re.test(t)) return level;
  if (MANAGER.test(t) && !NON_PEOPLE_MANAGER.test(t)) return "manager";
  for (const [re, level] of SENIORITY_RULES.slice(2)) if (re.test(t)) return level;
  const numbered = NUMBERED_LEVEL.exec(title);
  return numbered ? NUMBER_LEVELS[numbered[1]!]! : "unknown";
}

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "5+", "3-5", "5 to 8", "five or more", then the word years. */
const years = (count: string): string => String.raw`(${count})\s*(?:\+|or more\s|(?:-|–|—|to)\s*(?:${count})\s*\+?)?\s*(?:years?|yrs?)\b`;
const YEARS = years(String.raw`\d{1,2}|${NUMBER_WORDS.join("|")}`);
/** "Less than two years of experience" asks for none. */
const AT_MOST = /\b(?:less than|fewer than|under|up to|no more than)\s*$/i;
const YEAR_PATTERNS = [
  new RegExp(String.raw`(?<![\w.])${years(String.raw`\d{1,2}`)}[^.\n]{0,40}?(?:experience|exp\b|industry|professional|working)`, "gi"),
  // "4+ years of software development", "3-5 years building ..." say it without "experience".
  // "For 10+ years, building ..." is the employer talking about itself.
  /(?<!\b(?:for|past|last)\s(?:over\s)?)\b(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2}\s*\+?)\s*(?:years?|yrs?)\s+(?:of\s+)?(?:(?:hands-on|relevant|professional)\s+)?(?:software|engineering|development|programming|coding|building|developing|designing|shipping)\b/gi,
];
/**
 * Other ways to say it, read only when the plain ones find nothing: next to "8+ years of experience" a
 * line such as "2+ years managing engineers" is a second ask, not a lower one.
 */
const LOOSER_YEAR_PATTERNS = [
  // "At least five years of progressive professional experience".
  new RegExp(String.raw`(?<![\w.-])${YEARS}[^.\n]{0,40}?(?:experience|exp\b|industry|professional)`, "gi"),
  // A bullet that opens with it: "- You have 6+ years in site reliability engineering".
  new RegExp(String.raw`(?:^|\n)[^\w\n]*(?:(?:you|we|have|has|bring|hold|with|need|you['’]ve got|you['’]ll have|a|an?|at least|minimum|min\.?|of|requires?|typically|ideally|around|approximately|experience:)\s+)*${YEARS}(?!['’]?\s*(?:ago|old|of (?:employment|service|age|growth|tenure)|in (?:business|a row)|vest))\s+(?:in|of|as|across|with|on|leading|managing|building|writing|operating|running|working|delivering|supporting|designing)\b`, "gi"),
  // "Years of Experience: 12+ years", "Experience: 0-2 years".
  new RegExp(String.raw`\bexperience(?:\s+(?:required|level|needed))?\s*[:–-]\s*(?:at least\s+|minimum\s+)?${YEARS}`, "gi"),
];

/** Smallest "N+ years" figure stated in the posting, ignoring numbers above 20; 0 for "0-2 years". */
export function inferMinYears(text: string): number | undefined {
  return fewestYears(text, YEAR_PATTERNS) ?? fewestYears(text, LOOSER_YEAR_PATTERNS);
}

function fewestYears(text: string, patterns: RegExp[]): number | undefined {
  let best: number | undefined;
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const at = NUMBER_WORDS.indexOf(m[1]!.toLowerCase());
      const digitsAt = m.index + m[0].indexOf(m[1]!);
      const n = AT_MOST.test(text.slice(Math.max(0, digitsAt - 15), digitsAt)) ? 0 : at >= 0 ? at + 1 : Number(m[1]);
      if (n <= 20 && (best === undefined || n < best)) best = n;
    }
  }
  return best;
}

/** The source's own field first, then the place and title, then the posting's words. */
export function inferWorkplace(job: Pick<RawJob, "workplace" | "locationText" | "title"> & { descriptionText?: string }): {
  remote: boolean;
  workplace: Workplace | undefined;
} {
  if (job.workplace) return { remote: job.workplace === "remote", workplace: job.workplace };
  const hay = `${job.locationText} ${job.title}`.replace(/\b(?:not|non|no)[- ]remote\b/gi, "");
  // "Remote or hybrid" leaves the choice to you.
  if (/\bremote\b[^;,.]{0,20}\bor\s+(?:hybrid|on-?site)\b|\b(?:hybrid|on-?site)\s+or\s+(?:fully\s+)?remote\b|\bremote,\s*(?:hybrid|on-?site),?\s*(?:and|or|&)\s*(?:hybrid|on-?site)\b/i.test(hay)) return { remote: true, workplace: "remote" };
  if (/\bhybrid\b/i.test(hay)) return { remote: false, workplace: "hybrid" };
  if (/\b(?:remote|anywhere|distributed|work from home|wfh)\b/i.test(hay)) return { remote: true, workplace: "remote" };
  if (/\b(?:on-?site|in[- ]office)\b/i.test(hay)) return { remote: false, workplace: "onsite" };
  const stated = statedWorkplace(job.descriptionText ?? "")?.workplace;
  return { remote: stated === "remote", workplace: stated };
}

const CODES = "USD|EUR|GBP|CAD|AUD|NZD|SGD|HKD|CHF|SEK|NOK|DKK|PLN";
const SIGN = String.raw`(?:US|CA|AU|NZ|HK|C|A|S)?\$|€|£`;
const SIGN_CODES: Record<string, string> = { "€": "EUR", "£": "GBP", CA$: "CAD", C$: "CAD", AU$: "AUD", A$: "AUD", NZ$: "NZD", S$: "SGD", HK$: "HKD" };
const PER = String.raw`(?:per|/|an?)\s*(?:hour|hr|year|yr|annum|month|mo)\b|annually|monthly|hourly`;
/** One side of a range: an optional code and sign, the figure, then an optional code and period. */
const side = (n: number): string =>
  String.raw`(?:(?<code${n}>${CODES})\s*)?(?<sign${n}>${SIGN})?\s?(?<sum${n}>\d{1,3}(?:[,.]\d{3})+(?:\.\d{1,2})?(?!\d)|\d+(?:\.\d+)?\s?[kK]\b|\d{2,3}(?:\.\d{1,2})?(?![\d,.]*\d))(?!\s?(?:[mMbB]\b|mm\b|million|billion|%))\s*\+?\s*(?<after${n}>${CODES})?\s*(?<per${n}>${PER})?`;
const PAY_RANGE = new RegExp(String.raw`(?<![\w.,])${side(1)}\s*(?:-|–|—|to|and)\s*${side(2)}`, "gi");
const PAY_SINGLE = new RegExp(String.raw`\b(?:base salary|base pay|salary|starting salary)\b(?!\s+range)[^.\n$€£\d]{0,40}?${side(1)}`, "gi");

/** "120,000", "46.000" and "$120k" as plain numbers. */
function parseMoney(raw: string): number | undefined {
  const s = raw.replace(/\s/g, "").toLowerCase();
  const k = s.endsWith("k");
  const n = Number((k ? s.slice(0, -1) : s).replace(/[,.](?=\d{3}(?!\d))/g, ""));
  if (!Number.isFinite(n)) return undefined;
  return k ? n * 1000 : n;
}

type Side = Record<string, string | undefined>;
const currencyOf = (g: Side): string | undefined => {
  const code = g.after2 ?? g.after1 ?? g.code1 ?? g.code2;
  if (code) return code.toUpperCase();
  const sign = g.sign1 ?? g.sign2;
  return sign ? (SIGN_CODES[sign.toUpperCase()] ?? "USD") : undefined;
};
const intervalOf = (per: string | undefined, top: number): Salary["interval"] =>
  !per ? (top < 500 ? "hour" : top < 20_000 ? "month" : "year") : /h(?:ou)?r/i.test(per) ? "hour" : /mo/i.test(per) ? "month" : "year";

function rangeFrom(g: Side): Salary | undefined {
  const currency = currencyOf(g);
  let min = parseMoney(g.sum1 ?? "");
  let max = parseMoney(g.sum2 ?? "");
  if (!currency || min === undefined || max === undefined) return undefined;
  // "$120-150k" and "$120k-150" write the thousands once.
  if (/k$/i.test(g.sum1!) && max < 1000) max *= 1000;
  if (/k$/i.test(g.sum2!) && min < 1000) min *= 1000;
  // "$125,000 - $150,000 hourly equivalent" is still a year's pay.
  const interval = intervalOf(max > 1000 && /h(?:ou)?r/i.test(g.per2 ?? g.per1 ?? "") ? undefined : (g.per2 ?? g.per1), max);
  if (min > max || (interval === "year" && max < 20_000)) return undefined;
  // A small sum with no period is taken as an hourly rate only with a dollar sign on it.
  if (interval === "hour" && !g.per1 && !g.per2 && !g.sign1?.endsWith("$")) return undefined;
  return { min, max, currency, interval, origin: "text" };
}

/** The pay the text states: its first range, in US dollars when it gives one, else a single base salary. */
export function parseSalaryText(text: string): Salary | undefined {
  let other: Salary | undefined;
  for (const m of text.matchAll(PAY_RANGE)) {
    const s = rangeFrom(m.groups as Side);
    if (s?.currency === "USD") return s;
    other ??= s;
  }
  if (other) return other;
  for (const m of text.matchAll(PAY_SINGLE)) {
    const g = m.groups as Side;
    const min = parseMoney(g.sum1!);
    const currency = currencyOf(g);
    if (currency && min !== undefined && min >= 20_000 && !/\bup to\b/i.test(m[0])) return { min, currency, interval: "year", origin: "text" };
  }
  return undefined;
}

/** Annualised midpoint in the salary's currency, or undefined when unknown. */
export function annualMid(salary: Salary | null | undefined): number | undefined {
  if (!salary) return undefined;
  const lo = salary.min ?? salary.max;
  const hi = salary.max ?? salary.min;
  if (lo === undefined || hi === undefined) return undefined;
  const mid = (lo + hi) / 2;
  if (salary.interval === "hour") return mid * 2080;
  if (salary.interval === "month") return mid * 12;
  return mid;
}

/** The most a posted USD salary pays in a year; undefined when unstated or in another currency. */
export function annualTop(salary: Salary | null | undefined): number | undefined {
  if (!salary || (salary.currency ?? "USD").toUpperCase() !== "USD") return undefined;
  const top = salary.max ?? salary.min;
  if (top === undefined) return undefined;
  if (salary.interval === "hour") return top * 2080;
  if (salary.interval === "month") return top * 12;
  return top;
}

/** Bump when enrichment rules change; stores re-derive every job's fields on next open. */
export const ENRICH_VERSION = 14;

export function enrich(job: RawJob): Enrichment {
  const text = `${job.title}\n${job.descriptionText}`;
  const { remote, workplace } = inferWorkplace(job);
  const country = inferCountry(job.locationText);
  return {
    remote,
    workplace,
    seniority: inferSeniority(job.title),
    minYears: inferMinYears(job.descriptionText),
    country,
    visa: detectVisa(text, country),
    salary: job.salary ?? parseSalaryText(job.descriptionText),
  };
}
