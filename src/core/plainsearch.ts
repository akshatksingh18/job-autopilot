// The Jobs filter box: plain words such as "remote, over 150k, this week, not senior" read as filters,
// with whatever is left matched against title, company and place. Rules only; nothing is sent anywhere.

import { countriesOf, COUNTRY_NAMES, UNITED_STATES } from "./places.ts";
import { annualTop } from "./enrich.ts";
import { ageDays, hasSponsorEvidence } from "./score.ts";
import { containsTerm, expandTitle, normalizeText } from "./text.ts";
import type { JobRecord, Level } from "./types.ts";

export type PlainKey = "company" | "phrase" | "not" | "minPay" | "age" | "fit" | "payStated" | "sponsor" | "remote" | "onsite" | "hybrid" | "level" | "country" | "stretch";

export interface PlainSearch {
  /** Each must be in the title, company or place. */
  words: string[];
  /** Quoted; each must be in the title or the posting's text. */
  phrases: string[];
  /** The company's name must hold one of these; written company:"Globex". */
  companies: string[];
  /** None may be in the title. */
  not: string[];
  remote?: boolean;
  onsite?: boolean;
  hybrid?: boolean;
  payStated?: boolean;
  sponsor?: boolean;
  stretch?: boolean;
  minPay?: number;
  maxAgeDays?: number;
  minFit?: number;
  level?: Level;
  countries: string[];
  /** Which filters were read, with where they stand in the text, so one can be taken out again. */
  taken: { key: PlainKey; from: number; to: number }[];
  /** What was understood, in words; empty when only plain words were typed. */
  read: string[];
}

const FILLER = new Set(
  "a an and any anything are as at by find for from give in is job jobs list looking me my near of on only open opening openings or please pay paying position positions posted posting postings role roles salary show some that the there to want which who with work".split(" "),
);

const COUNTRY_WORDS = new RegExp(String.raw`\b(?:in\s+)?(?:the\s+)?(${COUNTRY_NAMES.join("|")}|U\.?S\.?A\.?|U\.?K\.?)\b\.?`, "gi");
const UNIT_DAYS: Record<string, number> = { hour: 1 / 24, day: 1, week: 7, month: 30 };
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const days = (n: number) => (n === 1 ? "posted in the last day" : `posted in the last ${n} days`);

export function readPlain(input: string): PlainSearch {
  const out: PlainSearch = { words: [], companies: [], phrases: [], not: [], countries: [], taken: [], read: [] };
  let text = input.slice(0, 300).replace(/[“”]/g, '"');
  /** Reads every match and blanks it with commas, which no later rule can reach across. */
  const take = (key: PlainKey, re: RegExp, use: (m: RegExpMatchArray) => boolean | void) => {
    for (const m of [...text.matchAll(re)]) {
      if (use(m) === false) continue;
      out.taken.push({ key, from: m.index, to: m.index + m[0].length });
      text = text.slice(0, m.index) + ",".repeat(m[0].length) + text.slice(m.index + m[0].length);
    }
  };
  const notRemote = (word: string) => {
    if (!/^remote$/i.test(word)) return false;
    out.onsite = true;
    return true;
  };

  take("company", /\bcompany:\s*(?:"([^"]+)"|([^\s,"]+))/gi, (m) => void out.companies.push((m[1] ?? m[2]!).trim()));
  take("not", /(?:(?<=^|[\s,])-|\b(?:not|no|without|except)\s+)"([^"]+)"/gi, (m) => void out.not.push(m[1]!.trim()));
  take("phrase", /"([^"]+)"/g, (m) => (m[1]!.trim() ? void out.phrases.push(m[1]!.trim()) : false));
  take("onsite", /(?<![\w-])(?:-|(?:not|no|without)\s+)remote\b/gi, () => void notRemote("remote"));
  take("not", /(?<=^|[\s,])(?:-(?=[a-z])|(?:not|no|without|except)\s+)([a-z][\w+#.]*(?:\s+n?or\s+[a-z][\w+#.]*)*)/gi, (m) => {
    for (const w of m[1]!.split(/\s+n?or\s+/i)) if (!notRemote(w)) out.not.push(w.replace(/\.$/, ""));
  });
  take("minPay", /(?:\b(?:pay(?:s|ing)?|salary|over|above|at least|more than|min(?:imum)?|from|of)\s+)*(?:\$\s?)?(?<![\d.])(?<!\d,)(?!401\s?k)(?:(\d{2,3})\s?k|(\d{2,3}),(\d{3})|(\d{6}))\b\+?/gi, (m) => {
    const n = m[1] ? Number(m[1]) * 1000 : m[2] ? Number(m[2] + m[3]!) : Number(m[4]);
    if (n < 20_000) return false;
    out.minPay = Math.max(out.minPay ?? 0, n);
  });
  take("age", /\b(?:posted\s+|new\s+)?(?:(?:in|from|within)\s+)?(?:the\s+)?(?:last|past|within)\s+(?:(\d{1,3})\s*)?(hour|day|week|month)s?\b/gi, (m) => {
    out.maxAgeDays = Math.max(1, Math.round(Number(m[1] ?? 1) * UNIT_DAYS[m[2]!.toLowerCase()]!));
  });
  take("age", /\b(?:posted\s+|new\s+)?(today|this week|this month)\b/gi, (m) => {
    out.maxAgeDays = /day/i.test(m[1]!) ? 1 : /week/i.test(m[1]!) ? 7 : 30;
  });
  take("fit", /\b(?:fit|score)\s+(?:over\s+|above\s+|of\s+|at least\s+)?(\d{2,3})\b\+?/gi, (m) => void (out.minFit = Math.min(100, Number(m[1]))));
  take("payStated", /\b(?:pay|salary)\s+(?:is\s+)?(?:stated|shown|listed|given)\b|\bwith\s+(?:a\s+)?(?:pay|salary)\b/gi, () => void (out.payStated = true));
  take("sponsor", /\b(?:visa\s+)?sponsor(?:s|ed|ing|ship)?\b|\bvisas?\b/gi, () => void (out.sponsor = true));
  take("stretch", /\b(?:worth\s+)?a\s+stretch\b|\bstretch\s+(?:jobs?|roles?)\b/gi, () => void (out.stretch = true));
  take("remote", /\b(?:fully\s+)?remote\b(?!\s+sensing)/gi, () => void (out.remote = true));
  take("hybrid", /\bhybrid\b(?!\s+(?:cloud|search|quantum))/gi, () => void (out.hybrid = true));
  take("level", /\b(entry|mid)[\s-]level\b|\bnew[\s-]grad(?:uate)?s?\b/gi, (m) => void (out.level = /^mid$/i.test(m[1] ?? "") ? "mid" : "entry"));
  // In capitals, or after "in the": otherwise it is the word "us".
  take("country", /\b(?:in\s+)?(?:the\s+)?US\b|\bin\s+the\s+us\b/g, () => void out.countries.push(UNITED_STATES));
  take("country", COUNTRY_WORDS, (m) => {
    const name = m[1]!.replace(/\./g, "").toLowerCase();
    // "New Mexico" is a state, and Georgia-style clashes are left to plain words.
    if (name === "mexico" && /\bnew\s+$/i.test(text.slice(0, m.index))) return false;
    out.countries.push(name === "usa" || name === "us" ? UNITED_STATES : name === "uk" ? "United Kingdom" : COUNTRY_NAMES.find((c) => c.toLowerCase() === name)!);
  });

  const rest = text.replace(/\b(front|back)[\s-]end\b/gi, "$1end").replace(/\bfull[\s-]stack\b/gi, "fullstack");
  out.words = rest.split(/[\s,;]+/).map((w) => w.replace(/^[^\w]+|[.:!?")]+$/g, "")).filter((w) => w && !FILLER.has(w.toLowerCase()));

  out.read = [
    ...(out.companies.length ? [`at ${out.companies.join(" or ")}`] : []),
    ...(out.remote ? ["remote"] : []),
    ...(out.onsite ? ["not remote"] : []),
    ...(out.hybrid ? [out.remote ? "or hybrid" : "hybrid"] : []),
    ...(out.level ? [`${out.level} level`] : []),
    ...[...new Set(out.countries)].map((c) => `in ${c}`),
    ...(out.minPay ? [`pays ${usd(out.minPay)} or more`] : []),
    ...(out.payStated && !out.minPay ? ["pay stated"] : []),
    ...(out.maxAgeDays ? [days(out.maxAgeDays)] : []),
    ...(out.sponsor ? ["signs of visa sponsorship"] : []),
    ...(out.stretch ? ["good matches that ask for a few more years"] : []),
    ...(out.minFit ? [`fit of ${out.minFit} or more`] : []),
    ...out.phrases.map((p) => `posting says “${p}”`),
    ...out.not.map((n) => `title without “${n}”`),
  ];
  if (out.read.length && out.words.length) out.read.unshift(`“${out.words.join(" ")}” in the title, company or place`);
  return out;
}

/** The text with every filter of one kind taken out. */
export function withoutFilter(input: string, key: PlainKey): string {
  let text = input.slice(0, 300);
  for (const t of readPlain(input).taken.filter((x) => x.key === key).sort((a, b) => b.from - a.from)) text = `${text.slice(0, t.from)} ${text.slice(t.to)}`;
  return text.replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/(?:,\s*)+(?=,)/g, "").replace(/^[\s,]+|[\s,]+$/g, "");
}

/** Very short words must stand alone and three-letter ones start a word, so "go" is not Chicago. */
function has(hay: string, word: string): boolean {
  if (word.length > 3) return hay.includes(word);
  return word.length < 3 ? containsTerm(hay, word) : ` ${hay}`.includes(` ${word}`);
}

type Searchable = Pick<JobRecord, "title" | "company" | "locationText" | "description" | "remote" | "workplace" | "salary" | "postedAt" | "firstSeen" | "visa" | "score" | "seniority">;

/** Builds the test once, so a long list is checked quickly. */
export function plainMatcher(q: PlainSearch, now = Date.now()): (job: Searchable) => boolean {
  const words = q.words.map((w) => ({ plain: normalizeText(w) || w.toLowerCase(), full: expandTitle(w) }));
  const not = q.not.map(expandTitle);
  const companies = q.companies.map(normalizeText);
  return (job) => {
    // "Remote or hybrid" takes either.
    if (q.remote && !job.remote && !(q.hybrid && job.workplace === "hybrid")) return false;
    if (q.hybrid && !q.remote && job.workplace !== "hybrid") return false;
    if (q.onsite && job.remote) return false;
    if (q.level && job.seniority !== q.level) return false;
    if (q.minFit !== undefined && (job.score?.total ?? 0) < q.minFit) return false;
    if (q.maxAgeDays !== undefined && ageDays(job, now) > q.maxAgeDays) return false;
    if (q.minPay !== undefined && (annualTop(job.salary) ?? 0) < q.minPay) return false;
    if (q.payStated && job.salary?.min == null && job.salary?.max == null) return false;
    if (q.stretch && job.score?.stretch === undefined) return false;
    if (q.sponsor && !hasSponsorEvidence(job)) return false;
    if (companies.length) {
      const name = normalizeText(job.company);
      if (!companies.some((c) => containsTerm(name, c))) return false;
    }
    if (words.length || not.length) {
      const title = expandTitle(job.title);
      const hay = normalizeText(`${job.title} ${job.company} ${job.locationText}`);
      if (!words.every((w) => has(hay, w.plain) || has(title, w.full))) return false;
      if (not.some((n) => containsTerm(title, n))) return false;
    }
    if (q.countries.length) {
      const at = countriesOf(job.locationText);
      if (!q.countries.some((c) => at.includes(c))) return false;
    }
    return q.phrases.every((p) => containsTerm(job.title, p) || containsTerm(job.description, p));
  };
}
