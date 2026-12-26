// Deterministic enrichment: seniority, experience, remote/workplace, country, salary, visa.

import type { Enrichment, Level, RawJob, Salary, Workplace } from "./types.ts";
import { inferCountry } from "./places.ts";
import { normalizeText } from "./text.ts";
import { detectVisa } from "./visa.ts";
import { statedWorkplace } from "./workplace.ts";
import { inferMinYears } from "./years.ts";

const word = (alts: string) => new RegExp(String.raw`(?:^|[^a-z0-9])(?:${alts})(?=[^a-z0-9]|$)`);
const SENIORITY_RULES: [RegExp, Level][] = [
  [word("intern|internship|co op|co-op|apprentice"), "intern"],
  [word("vp|vice president|director|head of|chief"), "director"],
  [word("principal|distinguished|(?:senior|technical|engineering) fellow|fellow engineer|l7"), "principal"],
  [word("staff|lead|l6"), "staff"],
  [word("senior|sr|iii|iv|l5"), "senior"],
  [word("junior|jr|entry|entry level|early career|new grad|new college grad|graduate|associate|i|l3|level 1"), "entry"],
  [word("ii|mid(?! market)|mid level|intermediate|l4|level 2"), "mid"],
];
/** "Engineer 2", "SDE 3": a number right after the job noun, read like I, II and III. */
const NUMBERED_LEVEL = /\b(?:engineer|developer|sde|swe|scientist|analyst)[ -]*([123])\b(?!\s*(?:\+|-?\s*(?:years?|yrs?|months?|openings?|positions?)\b))/i;
const NUMBER_LEVELS: Record<string, Level> = { "1": "entry", "2": "mid", "3": "senior" };
const MANAGER = word("manager|mgr");
const NON_PEOPLE_MANAGER = word("product manager|program manager|project manager|account manager");

/** An architect asked for fewer years than this is an ordinary role, not a senior one. */
const ARCHITECT_YEARS = 5;

/** `minYears` is what the posting asks for, where it says. */
export function inferSeniority(title: string, minYears?: number): Level {
  // "Member of Technical Staff" is a job family, not the staff level, and an intern program's manager is no intern.
  const t = normalizeText(title).replace(/\btechnical staff\b|\bintern(?:ship)?s?(?= program (?:manager|lead|coordinator|specialist)\b)/g, " ");
  for (const [re, level] of SENIORITY_RULES.slice(0, 2)) if (re.test(t)) return level;
  if (MANAGER.test(t) && !NON_PEOPLE_MANAGER.test(t)) return "manager";
  for (const [re, level] of SENIORITY_RULES.slice(2)) if (re.test(t)) return level;
  const numbered = NUMBERED_LEVEL.exec(title);
  if (numbered) return NUMBER_LEVELS[numbered[1]!]!;
  // "Architect" names the work; only the years tell how senior it is.
  return word("architect").test(t) && (minYears === undefined || minYears >= ARCHITECT_YEARS) ? "staff" : "unknown";
}

const LISTED_LEVEL = "(?:junior|jr|entry(?: level)?|early career|new grads?|i|ii|mid(?! market)(?: level)?|intermediate|senior|sr|iii|staff|principal|distinguished)";
const SEVERAL_LEVELS = new RegExp(String.raw`(?:^|[^a-z0-9])(${LISTED_LEVEL}(?:\s*(?:[/&+,|–-]|and|or|to)+\s*${LISTED_LEVEL})+)(?=[^a-z0-9]|$)`, "i");

/** The levels a title lists for one opening: "Senior/Junior Engineer", "Engineer (I, II, Senior)". */
export function titleLevels(title: string): Level[] {
  const listed = SEVERAL_LEVELS.exec(title.toLowerCase().replace(/\./g, "").replace(/(entry|mid|early)[- ](level|career|market)/g, "$1 $2").replace(/\b(?:senior|sr) (staff|principal)/g, "$1"))?.[1];
  if (!listed) return [];
  const levels = [...new Set([...listed.matchAll(new RegExp(LISTED_LEVEL + "(?![a-z0-9])", "g"))].map((m) => inferSeniority(m[0].replace(/s$/, ""))))];
  return levels.length > 1 ? levels : [];
}

/** The source's own field first, then the place and title, then the posting's words. */
export function inferWorkplace(job: Pick<RawJob, "workplace" | "locationText" | "title"> & { descriptionText?: string }): {
  remote: boolean;
  workplace: Workplace | undefined;
} {
  if (job.workplace) return { remote: job.workplace === "remote", workplace: job.workplace };
  const hay = `${job.locationText} ${job.title}`.replace(/\b(?:not|non|no)[- ]remote\b|\bremote (?:sensing|access|monitoring|control)\b/gi, "");
  // "Remote or hybrid" leaves the choice to you.
  if (/\bremote\b[^;,.]{0,20}\bor\s+(?:hybrid|on-?site)\b|\b(?:hybrid|on-?site)\s+or\s+(?:fully\s+)?remote\b|\bremote,\s*(?:hybrid|on-?site),?\s*(?:and|or|&)\s*(?:hybrid|on-?site)\b/i.test(hay)) return { remote: true, workplace: "remote" };
  if (/\bhybrid\b/i.test(hay)) return { remote: false, workplace: "hybrid" };
  // In a title, "distributed" is about systems: "Engineer, Distributed Storage".
  if (/\b(?:remote|work from home|wfh)\b/i.test(hay) || /\b(?:anywhere|distributed)\b/i.test(job.locationText)) return { remote: true, workplace: "remote" };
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
  String.raw`(?:(?<code${n}>${CODES})\s*)?(?<sign${n}>${SIGN})?\s?(?<sum${n}>\d{1,3}(?:[,.]\d{3})+(?:\.\d{1,2})?(?!\d)|\d{2,3},00(?!\d)|\d{5,6}(?![\d,.]*\d)|\d+(?:\.\d+)?\s?[kK]\b|\d{2,3}(?:\.\d{1,2})?(?![\d,.]*\d))(?!\s?(?:[mMbB]\b|mm\b|million|billion|%))\s*\+?\s*(?:\(?(?<after${n}>${CODES})\b\)?)?\s*(?<per${n}>${PER})?`;
const PAY_RANGE = new RegExp(String.raw`(?<![\w.,])${side(1)}\s*(?:-|–|—|to|and)\s*${side(2)}`, "gi");
const PAY_SINGLE = new RegExp(String.raw`\b(?:base salary|base pay|salary|starting salary)\b(?!\s+range)[^.\n$€£\d]{0,40}?${side(1)}`, "gi");
const PAY_HOURLY = new RegExp(String.raw`\b(?:compensation|salary|wage|pay|paid|rate)\b[^.\n$€£\d]{0,40}?${side(1)}`, "gi");

/** A lowest figure with no top: "Compensation: USD 250K+", "base salary range for this role is $220,000+". */
const PAY_FROM = new RegExp(String.raw`\b(?:base salary|base pay|salary|compensation)\b[^.$€£\d]{0,40}?${side(1)}(?<=\+\s*)`, "gi");

/** Indian pay in lakhs (100,000 rupees) a year: "12-18 LPA", "50 LPA". */
const PAY_LAKHS = /(?<![\w.,])(?:(\d{1,3}(?:\.\d+)?)\s*(?:-|–|—|to)\s*)?(\d{1,3}(?:\.\d+)?)\s*LPA\b/i;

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

/** "$143,00 to $210,000" lost a zero: a side cut short is read in thousands when the other side is whole. */
const wholeSum = (sum: string, other: string): string => (/^\d{2,3},00$/.test(sum) && /^\d{2,3},\d{3}/.test(other) ? `${sum}0` : sum);

function rangeFrom(g: Side): Salary | undefined {
  const currency = currencyOf(g);
  let min = parseMoney(wholeSum(g.sum1!, g.sum2!));
  let max = parseMoney(wholeSum(g.sum2!, g.sum1!));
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

/** A single figure is the most, the least ("$250K+", "starts at $240,000") or exactly what the job pays ("$60 + bonus"). */
function figure(stated: string, sum: number): Pick<Salary, "min" | "max"> {
  if (/\bup to\b/i.test(stated)) return { max: sum };
  return /\d\s?k?\+|\b(?:start(?:s|ing)?|from|minimum|at least)\b/i.test(stated) ? { min: sum } : { min: sum, max: sum };
}

/** The pay the text states: its first range, in US dollars when it gives one, else a single base salary or hourly rate. */
export function parseSalaryText(text: string): Salary | undefined {
  let other: Salary | undefined;
  for (const m of text.matchAll(PAY_RANGE)) {
    const s = rangeFrom(m.groups as Side);
    if (s?.currency === "USD") return s;
    other ??= s;
  }
  if (other) return other;
  for (const m of [...text.matchAll(PAY_SINGLE), ...text.matchAll(PAY_FROM)]) {
    const g = m.groups as Side;
    const min = parseMoney(g.sum1!);
    const currency = currencyOf(g);
    if (currency && min !== undefined && min >= 20_000 && !/\bup to\b/i.test(m[0])) return { ...figure(m[0], min), currency, interval: "year", origin: "text" };
  }
  for (const m of text.matchAll(PAY_HOURLY)) {
    const g = m.groups as Side;
    const rate = parseMoney(g.sum1!);
    const currency = currencyOf(g);
    if (!currency || !rate || rate < 10 || rate >= 500 || !/h(?:ou)?r/i.test(g.per1 ?? "")) continue;
    return { ...figure(m[0], rate), currency, interval: "hour", origin: "text" };
  }
  const lakhs = PAY_LAKHS.exec(text);
  if (lakhs) {
    const [min, max] = [Number(lakhs[1] ?? lakhs[2]) * 100_000, Number(lakhs[2]) * 100_000];
    if (min && min <= max) return { min, max, currency: "INR", interval: "year", origin: "text" };
  }
  return undefined;
}

/** "$140,000 to $170,000", "from $250,000", "up to $46.25 per hour"; empty when the pay is not stated. */
export function payWords(s: Salary | null | undefined): string {
  if (!s || (s.min == null && s.max == null)) return "";
  const n = (v: number) => `${!s.currency || s.currency === "USD" ? "$" : `${s.currency} `}${(v >= 1000 ? Math.round(v) : v).toLocaleString("en-US")}`;
  const sum = s.max == null ? `from ${n(s.min!)}` : s.min == null ? `up to ${n(s.max)}` : s.min === s.max ? n(s.max) : `${n(s.min)} to ${n(s.max)}`;
  return `${sum}${s.interval && !/^year/i.test(s.interval) ? ` per ${s.interval}` : ""}`;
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
export const ENRICH_VERSION = 31;

export function enrich(job: RawJob): Enrichment {
  const text = `${job.title}\n${job.descriptionText}`;
  const { remote, workplace } = inferWorkplace(job);
  const country = inferCountry(job.locationText);
  const minYears = inferMinYears(job.descriptionText);
  return {
    remote,
    workplace,
    seniority: inferSeniority(job.title, minYears),
    minYears,
    country,
    visa: detectVisa(text, country),
    salary: job.salary ?? parseSalaryText(job.descriptionText),
  };
}
