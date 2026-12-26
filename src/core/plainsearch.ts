// The Jobs filter box: plain words such as "remote, over 150k, this week, not senior" read as filters,
// with whatever is left matched against title, company and place. Rules only; nothing is sent anywhere.

import { countriesOf, COUNTRY_NAMES, UNITED_STATES } from "./places.ts";
import { PLACE, readPlace, type PlaceWords } from "./placewords.ts";
import { closingSoon } from "./deadline.ts";
import { annualTop } from "./enrich.ts";
import { jobType, KIND_NAMES, type JobKind } from "./jobtype.ts";
import { DEGREE_RANK, findDegree } from "./requirements.ts";
import { ageDays, hasSponsorEvidence } from "./score.ts";
import { containsTerm, expandTitle, normalizeText } from "./text.ts";
import type { JobRecord, Level } from "./types.ts";

export type PlainKey = "company" | "phrase" | "not" | "minPay" | "age" | "fit" | "payStated" | "sponsor" | "remote" | "onsite" | "hybrid" | "level" | "country" | "stretch" | "place" | "kind" | "years" | "degree" | "clearance" | "everify" | "closing" | "maxPay";

export interface PlainSearch {
  /** Each must be in the title, company or place. */
  words: string[];
  /** Words joined by "or": of each group, all the words of one side must be there. */
  either: string[][][];
  /** Quoted; each must be in the title or the posting's text. */
  phrases: string[];
  /** The company's name must hold one of these; written company:"Globex". */
  companies: string[];
  /** None may be in the title or start the company's name. */
  not: string[];
  /** Any of them will do, as with countries; the words typed count in a title or company too. */
  places: (PlaceWords & { typed: string })[];
  notIn: { name: string; at: (location: string) => boolean }[];
  /** "Remote or New York": one of the places, countries or remote is enough. */
  eitherPlace?: boolean;
  /** Names a country or a town abroad, so jobs outside the user's countries are wanted. */
  elsewhere: boolean;
  kinds: JobKind[];
  notKinds: JobKind[];
  permanent?: boolean;
  /** The most years a posting may ask for; it must say, or be entry level. */
  maxYears?: number;
  /** The highest degree a posting may insist on, by rank. */
  maxDegree?: number;
  noClearance?: boolean;
  everify?: boolean;
  closing?: boolean;
  remote?: boolean;
  onsite?: boolean;
  hybrid?: boolean;
  payStated?: boolean;
  sponsor?: boolean;
  stretch?: boolean;
  minPay?: number;
  maxPay?: number;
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
  "a an and any anything are as at by find for from give in is job jobs list looking me my near of on only open opening openings or please pay paying position positions posted posting postings role roles salary show some that the there to want what what's whats which who with work".split(" "),
);
/** Ways of asking that say nothing about the job: "can you find", "should I apply to", "that match my resume". */
const ASKING = new RegExp(
  [
    String.raw`\b(?:can|could|should|would|do|did)\s+(?:i|you|we)\b(?:\s+(?:have|do|get|see|apply))?`,
    String.raw`\bi(?:['’]m|\s+(?:can|could|should|would|might|want|need|am|do|have))\b(?:\s+(?:do|get|apply))?`,
    String.raw`\b(?:match(?:es|ing)?|fit(?:s|ting)?|suit(?:s|ed|able)?)\s+(?:(?:for|to|with)\s+)?(?:me|my\s+(?:resume|cv|profile|skills|background|experience))\b`,
    String.raw`\b(?:best|top|good|great|strong|perfect)\s+(?:fit(?:s|ting)?|match(?:es|ing)?)\b`,
    String.raw`\b(?:which|what)\s+(?:companies|employers)\b`,
    String.raw`\b(?:hiring|open)\s+(?:right\s+)?now\b`,
    String.raw`\btop\s+\d{1,2}\b`,
  ].join("|"),
  "gi",
);
/** The list is in order of fit already. "Best Buy" is a name, and a "top secret" clearance is not praise. */
const PRAISE = /\b(?:best|top|good|great|strong|perfect)\b(?!\s+(?:buy|secret)\b)/gi;

const COUNTRY = `(?:${COUNTRY_NAMES.join("|")}|U\\.?S\\.?A\\.?|U\\.?K\\.?)`;
const COUNTRY_WORDS = new RegExp(String.raw`\b(?:in\s+)?(?:the\s+)?(${COUNTRY})\b\.?`, "gi");
const PLACE_WORDS = new RegExp(String.raw`(?<![\w-])(?:(?:in|near|around)\s+)?(?:the\s+)?(?:greater\s+)?(${PLACE})(?:\s+(?:area|metro)\b)?`, "gi");
const NOT = String.raw`(?:(?<=^|[\s,])-|\b(?:not|no|without|except|excluding|exclude)\s+)`;
/** The same thing once or several times: "contract", "contract or part time". */
const oneOrMore = (what: string) => String.raw`${what}(?:\s+(?:n?or|and)\s+${what})*`;
const WHERE = String.raw`(?:in\s+)?(?:the\s+)?(?:${COUNTRY}\b|US\b|${PLACE})`;
const NOT_WHERE = new RegExp(String.raw`(?:${NOT}|\boutside\s+(?:of\s+)?)(?:based\s+)?(${oneOrMore(WHERE)})`, "gi");
const KIND = String.raw`(?:intern(?:ship)?s?|part[\s-]?time|temp(?:orary)?|freelance|(?<!smart\s)contract(?:or|ing)?)\b(?!\s+(?:manage\w+|negotiat\w+|administrat\w+|analysts?|specialists?|counsel|lifecycle|operations|attorneys?|officers?))`;
const NOT_KIND = new RegExp(String.raw`${NOT}(?:an?\s+)?(${oneOrMore(KIND)})`, "gi");
const KIND_WORDS = new RegExp(String.raw`\b${KIND}`, "gi");
const kindOf = (word: string): JobKind => (/^intern/i.test(word) ? "internship" : /^part/i.test(word) ? "part-time" : /^temp/i.test(word) ? "temporary" : "contract");
const countryOf = (word: string): string => {
  const name = word.replace(/\./g, "").toLowerCase();
  return name === "usa" || name === "us" ? UNITED_STATES : name === "uk" ? "United Kingdom" : COUNTRY_NAMES.find((c) => c.toLowerCase() === name)!;
};
/** 150k, $150,000 or 150000, but not 401k. */
const MONEY = String.raw`(?:\$\s?)?(?<![\d.])(?<!\d,)(?!401\s?k)(?:(\d{2,3})\s?k|(\d{2,3}),(\d{3})|(\d{6}))\b`;
const dollars = (m: RegExpMatchArray) => (m[1] ? Number(m[1]) * 1000 : m[2] ? Number(m[2] + m[3]!) : Number(m[4]));
const DEGREE = String.raw`(?:degrees?|ph\.?d\.?s?|doctorates?|master(?:['’]?s)?(?:\s+degree)?|bachelor(?:['’]?s)?(?:\s+degree)?)`;
const RANK = /^(?:junior|jr|senior|sr|staff|principal|lead)$/i;
const UNIT_DAYS: Record<string, number> = { hour: 1 / 24, day: 1, week: 7, month: 30 };
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const days = (n: number) => (n === 1 ? "posted in the last day" : `posted in the last ${n} days`);

export function readPlain(input: string): PlainSearch {
  const out: PlainSearch = { words: [], companies: [], either: [], phrases: [], not: [], countries: [], places: [], notIn: [], elsewhere: false, kinds: [], notKinds: [], taken: [], read: [] };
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
  take("clearance", new RegExp(String.raw`${NOT}(?:an?\s+)?(?:security\s+)?clearances?(?:\s+(?:required|needed))?\b`, "gi"), () => void (out.noClearance = true));
  take("degree", new RegExp(String.raw`${NOT}(?:an?\s+)?(${DEGREE})(?:\s+(?:required|needed))?(?!\w)`, "gi"), (m) => {
    out.maxDegree = Math.min(out.maxDegree ?? 3, /^(?:ph|doc)/i.test(m[1]!) ? 2 : /^master/i.test(m[1]!) ? 1 : 0);
  });
  take("years", /\bno\s+(?:work\s+)?experience(?:\s+(?:required|needed))?\b/gi, () => void (out.maxYears = 0));
  take("kind", NOT_KIND, (m) => void out.notKinds.push(...m[1]!.split(/\s+(?:n?or|and)\s+/i).map(kindOf)));
  take("not", NOT_WHERE, (m) => {
    for (const each of m[1]!.split(/\s+(?:n?or|and)\s+/i)) {
      const name = each.replace(/^(?:in\s+)?(?:the\s+)?/i, "");
      if (new RegExp(`^${COUNTRY}$|^US$`, "i").test(name)) {
        const country = countryOf(name);
        out.notIn.push({ name: country, at: (l) => countriesOf(l).includes(country) });
        continue;
      }
      const place = readPlace(name);
      if (place) out.notIn.push(place);
    }
  });
  take("not", /(?<=^|[\s,])(?:-(?=[a-z])|(?:not|no|without|except|excluding|exclude)\s+)([a-z][\w+#.]*(?:\s+n?or\s+[a-z][\w+#.]*)*)/gi, (m) => {
    for (const w of m[1]!.split(/\s+n?or\s+/i)) if (!notRemote(w)) out.not.push(w.replace(/\.$/, ""));
  });
  const atLeast = (n: number) => {
    if (n < 20_000) return false;
    out.minPay = Math.max(out.minPay ?? 0, n);
  };
  const atMost = (n: number) => void (out.maxPay = Math.min(out.maxPay ?? Infinity, n));
  // "100k to 150k" is happy with anything from the lower figure.
  take("minPay", /(?:\b(?:pay(?:s|ing)?|paid|salary|between|from|of)\s+)*\$?\s?\b(\d{2,3})(?:\s?k|,000)?\s*(?:-|–|—|to|and)\s*\$?\s?\d{2,3}(?:\s?k|,000)\b\+?/gi, (m) => atLeast(Number(m[1]) * 1000));
  take("maxPay", new RegExp(String.raw`(?:\b(?:pay(?:s|ing)?|paid|salary)\s+)*\b(?:under|below|less than|no more than|up to|at most|max(?:imum)?)\s+${MONEY}`, "gi"), (m) => atMost(dollars(m)));
  take("maxPay", new RegExp(String.raw`${MONEY}\s+or\s+(?:less|under|below)\b`, "gi"), (m) => atMost(dollars(m)));
  take("minPay", new RegExp(String.raw`(?:\b(?:pay(?:s|ing)?|paid|salary|over|above|at least|more than|min(?:imum)?|from|of)\s+)*${MONEY}(?:\+|\s+(?:(?:or|and)\s+(?:more|above|over|up|higher)|plus|minimum)\b)?`, "gi"), (m) => atLeast(dollars(m)));
  take("age", /\b(?:posted\s+|new\s+)?(?:(?:in|from|within)\s+)?(?:the\s+)?(?:last|past|within|under|less than)\s+(?:(\d{1,3})\s*)?(hour|day|week|month)s?\b(?:\s+(?:old|ago)\b)?/gi, (m) => {
    out.maxAgeDays = Math.max(1, Math.round(Number(m[1] ?? 1) * UNIT_DAYS[m[2]!.toLowerCase()]!));
  });
  take("age", /\b(?:posted\s+|new\s+)?(\d{1,3})\s*(hour|day|week|month)s?\s+(?:old|ago)\b/gi, (m) => {
    out.maxAgeDays = Math.max(1, Math.round(Number(m[1]) * UNIT_DAYS[m[2]!.toLowerCase()]!));
  });
  take("age", /\b(?:posted\s+|new\s+)?(today|this week|this month)\b/gi, (m) => {
    out.maxAgeDays = /day/i.test(m[1]!) ? 1 : /week/i.test(m[1]!) ? 7 : 30;
  });
  take("age", /\b(?:since\s+)?yesterday\b/gi, () => void (out.maxAgeDays = 2));
  take("age", /\b(?:posted\s+|added\s+)?recently\b(?:\s+(?:posted|added))?|\b(?:the\s+)?(?:newest|latest|(?:most\s+)?recent)\b|\bnew(?=\s+(?:jobs?|roles?|openings?|positions?|postings?)\b)|(?<=\b(?:what['’]?s|anything|something)\s+)new\b/gi, () => {
    out.maxAgeDays ??= 7;
  });
  take("years", /(?:\b(under|below|less than|fewer than)\s+|\b(?:up to|at most|max(?:imum)?|no more than)\s+)?(?<![\w-])(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?|yoe)\b(?:\s+(?:of\s+)?(?:work\s+)?exp(?:erience)?\b)?(?:\s+or\s+(?:less|fewer)\b)?/gi, (m) => {
    if (/\b(?:last|past|within|over|at least|more than|min(?:imum)?)\s+$/i.test(text.slice(0, m.index))) return false;
    const n = Number(m[3] ?? m[2]);
    out.maxYears = Math.min(out.maxYears ?? Infinity, m[1] ? Math.max(0, n - 1) : n);
  });
  take("closing", /\b(?:closing|closes|deadline)\s+soon\b/gi, () => void (out.closing = true));
  take("clearance", /\bclearance\s+not\s+(?:required|needed)\b/gi, () => void (out.noClearance = true));
  take("everify", /\be-?verify\b|\bstem[\s-]opt\b/gi, () => void (out.everify = true));
  take("kind", /\bfull[\s-]?time\b|\bpermanent\b/gi, () => void (out.permanent = true));
  take("kind", KIND_WORDS, (m) => void out.kinds.push(kindOf(m[0])));
  take("fit", /\b(?:fit|score)\s+(?:over\s+|above\s+|of\s+|at least\s+)?(\d{2,3})\b\+?/gi, (m) => void (out.minFit = Math.min(100, Number(m[1]))));
  take("payStated", /\b(?:pay|salary)\s+(?:is\s+)?(?:stated|shown|listed|given)\b|\bwith\s+(?:a\s+)?(?:pay|salary)\b|\b(?:best|highest|top|well)[\s-]pa(?:id|ying)\b|\bpay(?:s|ing)?\s+(?:well|the\s+(?:most|best))\b/gi, () => void (out.payStated = true));
  take("sponsor", /\b(?:visa\s+)?sponsor(?:s|ed|ing|ship)?\b|\b(?:h-?1-?b|visas?)(?:[\s-]friendly)?\b|\bopt[\s-]friendly\b/gi, () => void (out.sponsor = true));
  take("stretch", /\b(?:worth\s+)?a\s+stretch\b|\bstretch\s+(?:jobs?|roles?)\b/gi, () => void (out.stretch = true));
  take("remote", /\b(?:fully\s+)?remote\b(?!\s+sensing)|\b(?:work(?:ing)?\s+)?from\s+home\b|\bwfh\b/gi, () => void (out.remote = true));
  take("onsite", /\b(?:on[\s-]?site|in[\s-]person|in[\s-]office)\b/gi, () => void (out.onsite = true));
  take("hybrid", /\bhybrid\b(?!\s+(?:cloud|search|quantum))/gi, () => void (out.hybrid = true));
  take("level", /\b(entry|mid)[\s-]level\b|\bnew[\s-]grad(?:uate)?s?\b/gi, (m) => void (out.level = /^mid$/i.test(m[1] ?? "") ? "mid" : "entry"));
  // In capitals, after "in the" or on its own: otherwise it is the word "us".
  take("country", /\b(?:in\s+)?(?:the\s+)?US\b|\bin\s+the\s+us\b|(?<=(?:^|,)\s*)us\b(?=\s*(?:,|$)|\s+(?:only|based|jobs?|or)\b)/g, () => void out.countries.push(UNITED_STATES));
  take("country", COUNTRY_WORDS, (m) => {
    // "New Mexico" is a state.
    if (/^mexico$/i.test(m[1]!) && /\bnew\s+$/i.test(text.slice(0, m.index))) return false;
    out.countries.push(countryOf(m[1]!));
  });
  take("place", PLACE_WORDS, (m) => {
    const place = readPlace(m[1]!);
    if (!place) return false;
    out.places.push({ ...place, typed: m[1]! });
  });
  out.elsewhere = out.countries.length > 0 || out.places.some((p) => p.abroad);
  const wheres = out.taken.filter((t) => t.key === "remote" || t.key === "country" || t.key === "place").sort((a, b) => a.from - b.from);
  if (wheres.some((w, i) => i > 0 && w.key !== wheres[i - 1]!.key && /^[\s,]*or\s+$/i.test(input.slice(wheres[i - 1]!.to, w.from)))) out.eitherPlace = true;

  // "Good Data" in capitals can be a name.
  const said = text.replace(/’/g, "'").replace(ASKING, " ").replace(PRAISE, (word, at: number, all: string) => (/^[A-Z][a-z]/.test(word) && /^\s+[A-Z][a-z]/.test(all.slice(at + word.length)) ? word : " "));
  const rest = said.replace(/\b(front|back)[\s-]end\b/gi, "$1end").replace(/\bfull[\s-]stack\b/gi, "fullstack");
  const wordsIn = (s: string) => s.split(/\s+/).map((w) => w.replace(/^[^\w]+|[.:!?")]+$/g, "")).filter((w) => w && !FILLER.has(w.toLowerCase()));
  for (const part of rest.split(/[,;]+|\bat\b/i)) {
    const sides = part.split(/\bor\b/i).map(wordsIn).filter((s) => s.length);
    // "Senior or staff engineer" is a senior engineer too, not everything senior.
    const [level, ...job] = sides.at(-1) ?? [];
    if (level && RANK.test(level)) for (const s of sides) if (s.length === 1 && RANK.test(s[0]!)) s.push(...job);
    if (sides.length > 1) out.either.push(sides);
    else out.words.push(...(sides[0] ?? []));
  }

  const listed = (names: string[]) => [...new Set(names)].join(" or ");
  const where = [
    ...(out.countries.length ? [`in ${listed(out.countries)}`] : []),
    ...(out.places.length ? [`in ${listed(out.places.map((p) => p.name))}`] : []),
  ];
  if (out.eitherPlace) where.splice(0, 9, [...(out.remote ? ["remote"] : []), ...where].join(" or "));
  out.read = [
    ...out.either.map((sides) => `${sides.map((s) => `“${s.join(" ")}”`).join(" or ")} in the title, company or place`),
    ...(out.companies.length ? [`at ${out.companies.join(" or ")}`] : []),
    ...(out.remote && !out.eitherPlace ? ["remote"] : []),
    ...(out.onsite ? ["not remote"] : []),
    ...(out.hybrid ? [out.remote ? "or hybrid" : "hybrid"] : []),
    ...(out.level ? [`${out.level} level`] : []),
    ...where,
    ...(out.notIn.length ? [`not in ${listed(out.notIn.map((p) => p.name))}`] : []),
    ...(out.permanent ? ["full-time and permanent"] : []),
    ...(out.kinds.length ? [`${listed(out.kinds.map((k) => KIND_NAMES[k].toLowerCase()))} jobs`] : []),
    ...(out.notKinds.length ? [`no ${listed(out.notKinds.map((k) => KIND_NAMES[k].toLowerCase()))} jobs`] : []),
    ...(out.maxYears !== undefined ? [out.maxYears ? `asks for ${out.maxYears} year${out.maxYears === 1 ? "" : "s"} or fewer` : "asks for no experience"] : []),
    ...(out.maxDegree !== undefined ? [`does not insist on a ${["degree", "Master's", "PhD"][out.maxDegree]}`] : []),
    ...(out.noClearance ? ["needs no security clearance"] : []),
    ...(out.minPay ? [`pays ${usd(out.minPay)} or more`] : []),
    ...(out.maxPay ? [`pay starts at ${usd(out.maxPay)} or less`] : []),
    ...(out.payStated && !out.minPay && !out.maxPay ? ["pay stated"] : []),
    ...(out.maxAgeDays ? [days(out.maxAgeDays)] : []),
    ...(out.sponsor ? ["signs of visa sponsorship"] : []),
    ...(out.everify ? ["posting mentions E-Verify"] : []),
    ...(out.closing ? ["closes in the next two weeks"] : []),
    ...(out.stretch ? ["good matches that ask for a few more years"] : []),
    ...(out.minFit ? [`fit of ${out.minFit} or more`] : []),
    ...out.phrases.map((p) => `posting says “${p}”`),
    ...out.not.map((n) => `without “${n}” in the title or company name`),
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

/**
 * Other ways to ask when nothing matches: the words that stood for a title, company or place, looked for
 * anywhere in the posting instead. One word at a time first, then all of them.
 */
export function widerSearches(input: string): { words: string; text: string }[] {
  const words = readPlain(input).words;
  const quote = (text: string, word: string) => text.replace(new RegExp(String.raw`(?<![\w"])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\w"])`), `"${word}"`);
  const wider = words.map((w) => ({ words: w, text: quote(input, w) }));
  if (words.length > 1) wider.push({ words: words.join(" "), text: words.reduce(quote, input) });
  return wider.filter((w) => w.text !== input);
}

/** The degree each posting insists on, by rank, kept as finding it reads the whole text. */
const insists = new Map<string, number>();
function degreeInsisted(job: { id: number; description: string }): number {
  const key = `${job.id} ${job.description.length}`;
  let rank = insists.get(key);
  if (rank === undefined) {
    const asked = findDegree(job.description);
    if (insists.size > 40_000) insists.clear();
    insists.set(key, (rank = asked?.required && !asked.orExperience ? DEGREE_RANK[asked.level] : 0));
  }
  return rank;
}

/** "engineers" finds "engineer" too. */
const single = (word: string) => (word.length > 4 ? word.replace(/(?<=[a-z])(?<!s)s$/i, "") : word);

/** Where jobs come from, split into its places, so a job in two cities is only left out when both are. */
const parts = (location: string) => location.split(/[;|]|\s+or\s+|\s\/\s/).filter((p) => p.trim());

type Searchable = Pick<JobRecord, "id" | "title" | "company" | "locationText" | "description" | "remote" | "workplace" | "salary" | "postedAt" | "firstSeen" | "visa" | "score" | "seniority" | "minYears" | "employmentType">;

/** Builds the test once, so a long list is checked quickly. */
export function plainMatcher(q: PlainSearch, now = Date.now()): (job: Searchable) => boolean {
  const asWord = (word: string) => ({ plain: normalizeText(single(word)) || word.toLowerCase(), full: expandTitle(single(word)) });
  const words = q.words.map(asWord);
  const either = q.either.map((sides) => sides.map((s) => s.map(asWord)));
  const not = q.not.flatMap((n) => [expandTitle(n), expandTitle(single(n))]);
  const places = q.places.map((p) => ({ at: p.at, typed: p.typed.length > 2 ? normalizeText(p.typed) : "" }));
  const companies = q.companies.map(normalizeText);
  return (job) => {
    // "Remote or hybrid" takes either.
    if (q.remote && !q.eitherPlace && !job.remote && !(q.hybrid && job.workplace === "hybrid")) return false;
    if (q.hybrid && !q.remote && job.workplace !== "hybrid") return false;
    if (q.onsite && job.remote) return false;
    if (q.level && job.seniority !== q.level) return false;
    if (q.minFit !== undefined && (job.score?.total ?? 0) < q.minFit) return false;
    if (q.maxAgeDays !== undefined && ageDays(job, now) > q.maxAgeDays) return false;
    if (q.minPay !== undefined && (annualTop(job.salary) ?? 0) < q.minPay) return false;
    if (q.maxPay !== undefined && (annualTop(job.salary && { ...job.salary, max: job.salary.min ?? job.salary.max }) ?? Infinity) > q.maxPay) return false;
    if (q.maxYears !== undefined && (job.minYears ?? (job.seniority === "entry" ? 0 : Infinity)) > q.maxYears) return false;
    if (q.noClearance && job.visa.status === "clearance_required") return false;
    if (q.everify && !job.visa.everify) return false;
    if (q.payStated && job.salary?.min == null && job.salary?.max == null) return false;
    if (q.stretch && job.score?.stretch === undefined) return false;
    if (q.sponsor && !hasSponsorEvidence(job)) return false;
    if (companies.length) {
      const name = normalizeText(job.company);
      if (!companies.some((c) => containsTerm(name, c))) return false;
    }
    if (words.length || either.length || not.length) {
      const title = expandTitle(job.title);
      const hay = normalizeText(`${job.title} ${job.company} ${job.locationText}`);
      const there = (w: { plain: string; full: string }) => has(hay, w.plain) || has(title, w.full);
      if (!words.every(there) || !either.every((sides) => sides.some((s) => s.every(there)))) return false;
      const company = `${normalizeText(job.company)} `;
      if (not.some((n) => containsTerm(title, n) || company.startsWith(`${n} `))) return false;
    }
    if (q.countries.length || places.length) {
      const at = countriesOf(job.locationText);
      const inCountry = q.countries.some((c) => at.includes(c));
      const named = normalizeText(`${job.title} ${job.company}`);
      const inPlace = places.some((p) => p.at(job.locationText) || (p.typed && containsTerm(named, p.typed)));
      if (q.eitherPlace ? !(inCountry || inPlace || (q.remote && job.remote)) : (q.countries.length && !inCountry) || (places.length && !inPlace)) return false;
    }
    if (q.notIn.length) {
      const at = parts(job.locationText);
      if (at.length && at.every((p) => q.notIn.some((n) => n.at(p)))) return false;
    }
    // Last, as they read the whole posting.
    if (q.closing && !closingSoon(job, now)) return false;
    if (q.kinds.length || q.notKinds.length || q.permanent) {
      const kinds = jobType(job)?.kinds ?? [];
      if (q.kinds.length && !q.kinds.some((k) => kinds.includes(k))) return false;
      if (q.permanent ? kinds.length : kinds.some((k) => q.notKinds.includes(k))) return false;
    }
    if (q.maxDegree !== undefined && degreeInsisted(job) > q.maxDegree) return false;
    return q.phrases.every((p) => containsTerm(job.title, p) || containsTerm(job.description, p));
  };
}
