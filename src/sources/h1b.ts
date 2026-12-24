// Employer H-1B history from the USCIS H-1B Employer Data Hub.
//   Hub and field definitions: https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub
//   FY2009-FY2022 files: https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-{year}.csv
//   FY2023 on: the CSV of the dashboard that hub page embeds, one fiscal year at a time, newest by default.
//   (The separate FY2023 file stops part-way through the year.)
// The hub's "Download" button also saves CSV or a UTF-16 tab-separated file, and USCIS has renamed
// columns over time, so headers are matched by meaning.

import { normalizeText } from "../core/text.ts";


export interface H1bRow {
  year: number;
  employer: string;
  initial: number;
  continuing: number;
  /** Those of `continuing` that moved someone here from another employer; null where the file does not say. */
  transfers?: number | null;
  denials: number;
  naics: string | null;
  state: string | null;
  city: string | null;
}

/** The complete fiscal years USCIS publishes as small files of their own. */
export const H1B_DIRECT_YEARS = { first: 2009, last: 2022 } as const;

export function h1bUrl(year: number): string {
  if (!Number.isInteger(year) || year < H1B_DIRECT_YEARS.first || year > H1B_DIRECT_YEARS.last) {
    throw new Error(`USCIS publishes files of their own for FY${H1B_DIRECT_YEARS.first}-FY${H1B_DIRECT_YEARS.last}`);
  }
  return `https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-${year}.csv`;
}

const HUB_CSV = "https://bigdataanalyticspub-sb.uscis.dhs.gov/views/H1BEmployerDataHub-Final/H1BPublic.csv";

/** The dashboard's CSV for one fiscal year, or for the newest it has. Its field name ends in three spaces. */
export function h1bHubUrl(year?: number): string {
  return year === undefined ? HUB_CSV : `${HUB_CSV}?${encodeURIComponent("Fiscal Year   ")}=${year}`;
}

/** Decodes UTF-8 (with or without BOM) and the UTF-16 files Tableau's crosstab export writes. */
export function decodeText(buf: Uint8Array): string {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString("utf16le");
  if (b[0] === 0xfe && b[1] === 0xff) {
    const swapped = Buffer.from(b.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  const text = b.toString("utf8");
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * RFC 4180 rows, one at a time so a 100 MB file is never held as cells. The delimiter (comma, tab or
 * semicolon) is the one most used on the busiest of the first few lines, since hub downloads can
 * start with a title line. Blank rows are left out.
 */
export function* delimitedRows(text: string): Generator<string[]> {
  const head = text.slice(0, 20_000).split(/\r?\n/, 5);
  const counts = [",", "\t", ";"].map((d) => [d, Math.max(...head.map((l) => l.split(d).length))] as const);
  const delim = (counts.sort((a, b) => b[1] - a[1])[0]?.[0] ?? ",").charCodeAt(0);
  const [QUOTE, CR, LF] = [34, 13, 10];
  const n = text.length;
  let row: string[] = [];
  let i = 0;
  while (i < n) {
    let field = "";
    if (text.charCodeAt(i) === QUOTE) {
      i++;
      for (;;) {
        const end = text.indexOf('"', i);
        if (end < 0) {
          field += text.slice(i);
          i = n;
          break;
        }
        field += text.slice(i, end);
        i = end + 1;
        if (text.charCodeAt(i) !== QUOTE) break;
        field += '"';
        i++;
      }
    }
    const from = i;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === delim || c === LF || c === CR) break;
      i++;
    }
    row.push(from === i ? field : field + text.slice(from, i));
    if (i < n && text.charCodeAt(i) === delim) {
      i++;
      if (i === n) row.push("");
      continue;
    }
    if (text.charCodeAt(i) === CR && text.charCodeAt(i + 1) === LF) i++;
    i++;
    if (row.some((f) => f.trim())) yield row;
    row = [];
  }
  if (row.some((f) => f.trim())) yield row;
}

export function parseDelimited(text: string): string[][] {
  return [...delimitedRows(text)];
}

type Role = "year" | "employer" | "naics" | "state" | "city" | "initial" | "continuing" | "transfer" | "denial" | "measure" | "value" | "skip";

function headerRole(h: string): Role {
  const t = normalizeText(h);
  if (/\bfiscal year\b|^year$/.test(t)) return "year";
  if (t === "measure names") return "measure";
  if (t === "measure values") return "value";
  if (/\bdenial/.test(t)) return "denial";
  if (/\bapprov/.test(t)) return /\binitial\b|\bnew employment\b/.test(t) ? "initial" : /\bchange of employer\b/.test(t) ? "transfer" : "continuing";
  if (/\bnaics\b|\bindustry\b/.test(t)) return "naics";
  if (/\bstate\b/.test(t)) return "state";
  if (/\bcity\b/.test(t)) return "city";
  if (/\bzip\b|\btax\b/.test(t)) return "skip";
  if (/\bemployer\b|\bpetitioner\b/.test(t)) return "employer";
  return "skip";
}

const int = (v: string | undefined): number => {
  const x = Number((v ?? "").replace(/[,\s]/g, ""));
  return Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0;
};

/**
 * Reads one hub export row by row. A file has either one row per employer with a column per count, or
 * (the hub's own CSV) one row per count, whose other columns say which employer line it belongs to.
 * `fallbackYear` is used when the file has no fiscal-year column.
 */
export class H1bReader {
  private header: Role[] | undefined;
  private readonly fallbackYear: number | undefined;
  private readonly out: H1bRow[] = [];
  private readonly lines = new Map<string, H1bRow>();
  private readonly measures = new Map<string, Role>();

  constructor(fallbackYear?: number) {
    this.fallbackYear = fallbackYear;
  }

  add(r: string[]): void {
    if (!this.header) {
      const roles = r.map(headerRole);
      const has = (...any: Role[]) => any.some((x) => roles.includes(x));
      if (!has("employer") || !(has("initial", "continuing", "transfer") || (has("measure") && has("value")))) return;
      if (!has("year") && !this.fallbackYear) throw new Error("no fiscal year column; name the file with its year, e.g. h1b-2025.csv");
      this.header = roles;
      return;
    }
    const long = this.header.includes("measure");
    const id = long ? r.filter((_, i) => this.header?.[i] !== "measure" && this.header?.[i] !== "value").join("\u0001") : "";
    let row = long ? this.lines.get(id) : undefined;
    if (!row) {
      const pick = (role: Role) => (r[this.header?.indexOf(role) ?? -1] ?? "").trim() || null;
      const employer = pick("employer");
      const year = this.header.includes("year") ? int(pick("year") ?? "") : (this.fallbackYear as number);
      if (!employer || year < 1990 || year > 2100) return;
      row = { year, employer, initial: 0, continuing: 0, transfers: null, denials: 0, naics: pick("naics"), state: pick("state"), city: pick("city") };
      this.out.push(row);
      if (long) this.lines.set(id, row);
    }
    if (long) {
      const name = r[this.header.indexOf("measure")] ?? "";
      let role = this.measures.get(name);
      if (!role) this.measures.set(name, (role = headerRole(name)));
      this.count(row, role, int(r[this.header.indexOf("value")]));
    } else for (const [i, role] of this.header.entries()) this.count(row, role, int(r[i]));
  }

  private count(row: H1bRow, role: Role, n: number): void {
    if (role === "initial") row.initial += n;
    else if (role === "continuing") row.continuing += n;
    else if (role === "denial") row.denials += n;
    else if (role === "transfer") {
      row.continuing += n;
      row.transfers = (row.transfers ?? 0) + n;
    }
  }

  /** What was read. Throws when the employer or approval columns were missing. */
  rows(): H1bRow[] {
    if (!this.header) throw new Error("no header with employer and approval columns found; is this an H-1B Employer Data Hub export?");
    if (this.out.length && !this.out.some((r) => r.initial + r.continuing > 0)) throw new Error("no approvals found; the file's columns may have changed");
    return this.out;
  }
}

/** Parses one hub export held in memory; the year of a file without one comes from its name. */
export function parseH1bExport(text: string, fallbackYear?: number): H1bRow[] {
  const reader = new H1bReader(fallbackYear);
  for (const row of delimitedRows(text)) reader.add(row);
  return reader.rows();
}

const EMPLOYER_SUFFIX = /\b(?:the|inc|incorporated|llc|l l c|ltd|limited|corp|corporation|co|company|pbc|lp|llp|pllc|plc|pc|gmbh|sa|ag|bv)\b/g;

/** Normalised employer name for matching job companies to USCIS petitioners. */
export function employerKey(name: string): string {
  return normalizeText(name.replace(/[.,'’&+#/()-]/g, " "))
    .replace(EMPLOYER_SUFFIX, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** One spelling for "Smith & Sons" and "Smith and Sons": older files write "&" where newer ones write AND. */
export const sameSpelling = (key: string): string => key.replaceAll(" and ", " ");

/**
 * Every way a key's initials are written: files hold both "Acme USA" and "Acme U.S.A.".
 * Only a closing "usa" or "us" is spelled out; other joined letters could be any word.
 */
export function initialSpellings(key: string): string[] {
  const joined = key.replace(/\b[a-z](?: [a-z])+\b/g, (m) => m.replaceAll(" ", ""));
  const spaced = joined.replace(/ (usa?)$/, (_, m: string) => ` ${[...m].join(" ")}`);
  return [...new Set([key, joined, spaced])];
}

/** Words a legal name adds to a brand without naming a different business ("Notion" -> "Notion Labs"). */
const CORPORATE_TAIL = new Set([
  "technologies", "technology", "tech", "labs", "lab", "systems", "software", "ai", "computing", "computer",
  "platforms", "platform", "holdings", "usa", "us", "america", "hq", "io", "app", "apps", "research", "opco",
]);

/**
 * True when `full` is `prefix` plus only corporate words, so a prefix match names the same business.
 * "cohere" -> "cohere health" and "harvey" -> "harvey nash" are other companies.
 */
export function sameBusiness(prefix: string, full: string, also?: ReadonlySet<string>): boolean {
  if (full === prefix) return true;
  if (!full.startsWith(`${prefix} `)) return false;
  const rest = full.slice(prefix.length + 1).replace(/\bnorth america\b/, "america").replace(/\bu s( a)?\b/, "us");
  return rest.split(" ").every((w) => CORPORATE_TAIL.has(w) || (also?.has(w) ?? false));
}

/** Keys an employer row is indexed under: its legal name and, for "X DBA Y", the trade name too. */
export function employerKeys(name: string): string[] {
  const parts = name.split(/\s+d\s*\/?\s*b\s*\/?\s*a\s+/i);
  return [...new Set(parts.map(employerKey).filter((k) => k.length >= 2))];
}

export function yearFromFileName(name: string): number | undefined {
  const m = /(?:^|[^0-9])(20[0-9]{2})(?:[^0-9]|$)/.exec(name);
  return m ? Number(m[1]) : undefined;
}

