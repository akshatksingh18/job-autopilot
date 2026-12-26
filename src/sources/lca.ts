// DOL OFLC LCA disclosure data (Form ETA-9035: H-1B, H-1B1 and E-3). Each certified application
// states the job title, worksite and the wage the employer offers, plus the prevailing wage and
// its level. The files are linked from https://www.dol.gov/agencies/eta/foreign-labor/performance,
// one per quarter; each holds only that quarter's decisions.

import { normalizeText } from "../core/text.ts";
import { employerKeys } from "./h1b.ts";

export const LCA_PAGE = "https://www.dol.gov/agencies/eta/foreign-labor/performance";

export interface LcaRow {
  employer: string;
  /** Index keys: the legal name's and the trade name's. */
  keys: string[];
  title: string;
  soc: string;
  city: string;
  state: string;
  /** Offered wage, annualised (the bottom of the range). */
  wage: number;
  /** Prevailing wage, annualised, if stated. */
  pw: number | null;
  /** "I" to "IV", or "" when the wage came from a survey without levels. */
  level: string;
  visa: string;
  year: number;
  /** The filing brings someone in: new employment, or a move from another employer. */
  hire?: boolean | undefined;
  /** The worker is placed at another company's site. */
  placed?: boolean | undefined;
}

const COLS = {
  status: "CASE_STATUS",
  decision: "DECISION_DATE",
  visa: "VISA_CLASS",
  title: "JOB_TITLE",
  soc: "SOC_CODE",
  fullTime: "FULL_TIME_POSITION",
  employer: "EMPLOYER_NAME",
  dba: "TRADE_NAME_DBA",
  city: "WORKSITE_CITY",
  state: "WORKSITE_STATE",
  wage: "WAGE_RATE_OF_PAY_FROM",
  unit: "WAGE_UNIT_OF_PAY",
  pw: "PREVAILING_WAGE",
  pwUnit: "PW_UNIT_OF_PAY",
  level: "PW_WAGE_LEVEL",
  newJobs: "NEW_EMPLOYMENT",
  concurrent: "NEW_CONCURRENT_EMPLOYMENT",
  movers: "CHANGE_EMPLOYER",
  placed: "SECONDARY_ENTITY",
} as const;
type Col = keyof typeof COLS;

const PER_YEAR: Record<string, number> = { hour: 2080, week: 52, "bi-weekly": 26, biweekly: 26, month: 12, year: 1 };

/** An annual figure from a wage and its unit; undefined when either is unusable. */
export function annualWage(value: string, unit: string): number | undefined {
  const n = Number(value.replace(/[$,\s]/g, ""));
  const mult = PER_YEAR[unit.trim().toLowerCase()];
  if (!Number.isFinite(n) || n <= 0 || !mult) return undefined;
  const annual = Math.round(n * mult);
  // Guard against unit mistakes in the filings (an annual salary entered per hour, and so on).
  return annual >= 15_000 && annual <= 2_000_000 ? annual : undefined;
}

/** Federal fiscal year (October to September) of an Excel serial or ISO-like date. */
export function fiscalYearOf(value: string): number | undefined {
  let d: Date | undefined;
  if (/^\d+(\.\d+)?$/.test(value)) d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86_400_000);
  else if (value.trim()) d = new Date(value);
  if (!d || Number.isNaN(d.getTime())) return undefined;
  return d.getUTCMonth() >= 9 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
}

export interface LcaLink {
  year: number;
  quarter: number;
  url: string;
}

/** The quarterly disclosure files the performance page links, on the department's own site only. */
export function lcaLinks(page: string): LcaLink[] {
  const out = new Map<string, LcaLink>();
  for (const m of page.matchAll(/href="([^"]*LCA_Disclosure_Data_FY(20\d{2})_Q([1-4])\.xlsx)"/gi)) {
    const url = URL.canParse(m[1]!, LCA_PAGE) ? new URL(m[1]!, LCA_PAGE) : undefined;
    if (url?.protocol !== "https:" || url.hostname !== "www.dol.gov") continue;
    const link = { year: Number(m[2]), quarter: Number(m[3]), url: url.href };
    out.set(`${link.year}-${link.quarter}`, link);
  }
  return [...out.values()].sort((a, b) => a.year - b.year || a.quarter - b.quarter);
}

/** The newest fiscal year's quarters, plus the year before until the newest one is complete. */
export function recentLca(links: LcaLink[]): LcaLink[] {
  const newest = Math.max(0, ...links.map((l) => l.year));
  const complete = links.filter((l) => l.year === newest).length === 4;
  return links.filter((l) => l.year === newest || (!complete && l.year === newest - 1));
}

export function quarterFromFileName(name: string): number | undefined {
  const m = /_Q([1-4])(?!\d)/i.exec(name);
  return m ? Number(m[1]) : undefined;
}

export function fiscalYearFromFileName(name: string): number | undefined {
  const m = /FY\s*_?(20\d{2})/i.exec(name);
  return m ? Number(m[1]) : undefined;
}

const LEVEL_WORDS = new Set(["senior", "sr", "junior", "jr", "staff", "principal", "lead", "i", "ii", "iii", "iv", "v", "1", "2", "3", "4", "5", "associate", "entry", "level", "intern"]);
const FILLER = new Set(["and", "of", "the", "for", "a", "an", "in", "to", "with", "&", "-"]);

/** The title without level words, for grouping filings and matching postings: "sr. software engineer ii" → "engineer software". */
export function titleCore(title: string): string {
  const tokens = normalizeText(title.replace(/[,/()|]+/g, " "))
    .split(" ")
    .map((t) => t.replace(/\.+$/, ""))
    .filter((t) => t && !LEVEL_WORDS.has(t) && !FILLER.has(t));
  return [...new Set(tokens)].sort().join(" ");
}

/** Whether two title cores describe the same job: equal, or sharing most of their words. */
export function similarTitle(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const ta = new Set(a.split(" "));
  const tb = b.split(" ");
  const shared = tb.filter((t) => ta.has(t)).length;
  return shared >= 2 && shared / new Set([...ta, ...tb]).size >= 0.6;
}

/** Certified, full-time rows with a usable wage. */
export async function* lcaRows(rows: AsyncIterable<string[]>, fileYear?: number): AsyncGenerator<LcaRow> {
  let idx: Record<Col, number> | undefined;
  for await (const r of rows) {
    if (!idx) {
      const header = r.map((h) => h.trim().toUpperCase());
      const found = Object.fromEntries(Object.entries(COLS).map(([k, name]) => [k, header.indexOf(name)])) as Record<Col, number>;
      const missing = (["status", "employer", "title", "wage", "unit"] as Col[]).filter((k) => found[k] < 0);
      if (missing.length) throw new Error(`not an LCA disclosure file (missing ${missing.map((k) => COLS[k]).join(", ")})`);
      idx = found;
      continue;
    }
    const get = (k: Col) => (idx![k] >= 0 ? (r[idx![k]] ?? "").trim() : "");
    if (get("status").toLowerCase() !== "certified") continue;
    if (get("fullTime").toUpperCase().startsWith("N")) continue;
    const wage = annualWage(get("wage"), get("unit"));
    if (wage === undefined) continue;
    const year = fiscalYearOf(get("decision")) ?? fileYear;
    if (!year) continue;
    const employer = get("employer");
    const keys = [...new Set([...employerKeys(employer), ...(get("dba") ? employerKeys(get("dba")) : [])])];
    if (!keys.length) continue;
    const some = (k: Col) => Number(get(k)) > 0;
    const level = get("level").toUpperCase().replace(/^LEVEL\s*/, "");
    yield {
      employer,
      keys,
      title: get("title"),
      soc: get("soc"),
      city: get("city"),
      state: get("state").toUpperCase(),
      wage,
      pw: annualWage(get("pw"), get("pwUnit")) ?? null,
      level: ["I", "II", "III", "IV"].includes(level) ? level : "",
      visa: get("visa"),
      year,
      hire: some("newJobs") || some("concurrent") || some("movers"),
      placed: /^y/i.test(get("placed")),
    };
  }
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return Math.round(sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo));
}

export const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR",
};
const CODES = new Set(Object.values(STATES));
export const CITIES: Record<string, string> = {
  "san francisco": "CA", "new york city": "NY", nyc: "NY", seattle: "WA", boston: "MA", austin: "TX", "los angeles": "CA",
  "mountain view": "CA", "palo alto": "CA", "menlo park": "CA", sunnyvale: "CA", "san jose": "CA", chicago: "IL", atlanta: "GA",
  denver: "CO", "washington dc": "DC", "washington d.c.": "DC", pittsburgh: "PA", redmond: "WA", bellevue: "WA",
};

/** Every US state a location names, by its name, its code or a well-known city. */
export function statesIn(location: string): Set<string> {
  const found = new Set<string>();
  for (const m of location.matchAll(/(?:^|[,(/|;-]\s*)([A-Z]{2})(?=\s*(?:$|[,)/|;]|\d{5}|\s+(?:US|USA|United States)\b))/g)) {
    if (CODES.has(m[1]!)) found.add(m[1]!);
  }
  const lower = ` ${location.toLowerCase().replace(/[^a-z. ]+/g, " ")} `;
  for (const [name, code] of Object.entries(STATES)) if (lower.includes(` ${name} `)) found.add(code);
  if (!found.size) for (const [city, code] of Object.entries(CITIES)) if (lower.includes(` ${city} `)) found.add(code);
  // "Washington" names a state and a city; prefer DC only when nothing else matched.
  if (found.size === 2 && found.has("WA") && found.has("DC")) found.delete("WA");
  return found;
}

/** The US state a location names, if it names exactly one. */
export function usState(location: string): string | undefined {
  const found = statesIn(location);
  return found.size === 1 ? [...found][0] : undefined;
}

export interface LcaGroupAgg {
  employer: string;
  title: string;
  soc: string;
  wages: number[];
  pw: number[];
  levels: Record<string, number>;
  hires: number;
  placed: number;
}

/** Folds rows into (employer key, year, title core, state) groups as they stream in. */
export class LcaAggregate {
  readonly groups = new Map<string, LcaGroupAgg>();
  readonly years = new Set<number>();
  readonly employers = new Set<string>();
  filings = 0;

  add(r: LcaRow): void {
    this.filings++;
    this.years.add(r.year);
    const core = titleCore(r.title);
    if (!core) return;
    for (const key of r.keys) {
      this.employers.add(key);
      const id = `${key}\u0000${r.year}\u0000${core}\u0000${r.state}`;
      let a = this.groups.get(id);
      if (!a) this.groups.set(id, (a = { employer: r.employer, title: r.title, soc: r.soc, wages: [], pw: [], levels: {}, hires: 0, placed: 0 }));
      a.wages.push(r.wage);
      if (r.hire) a.hires++;
      if (r.placed) a.placed++;
      if (r.pw !== null) a.pw.push(r.pw);
      if (r.level) a.levels[r.level] = (a.levels[r.level] ?? 0) + 1;
    }
  }
}
