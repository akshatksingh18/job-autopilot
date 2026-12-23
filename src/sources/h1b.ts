// Employer H-1B history from the USCIS H-1B Employer Data Hub.
//   Hub and field definitions: https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub
//   FY2009-FY2023 files: https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-{year}.csv
// Newer years come only from the hub's "Download" (crosstab) button, which saves CSV or a UTF-16
// tab-separated file, and USCIS has renamed columns over time, so headers are matched by meaning.

import { normalizeText } from "../core/text.ts";


export interface H1bRow {
  year: number;
  employer: string;
  initial: number;
  continuing: number;
  denials: number;
  naics: string | null;
  state: string | null;
  city: string | null;
}

/** First and last fiscal years USCIS publishes as direct CSV downloads. */
export const H1B_DIRECT_YEARS = { first: 2009, last: 2023 } as const;

export function h1bUrl(year: number): string {
  if (!Number.isInteger(year) || year < H1B_DIRECT_YEARS.first || year > H1B_DIRECT_YEARS.last) {
    throw new Error(`USCIS publishes direct files for FY${H1B_DIRECT_YEARS.first}-FY${H1B_DIRECT_YEARS.last}; export later years from the hub`);
  }
  return `https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-${year}.csv`;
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
 * RFC 4180 parser. The delimiter (comma, tab or semicolon) is the one most used on the busiest of
 * the first few lines, since hub downloads can start with a title line.
 */
export function parseDelimited(text: string): string[][] {
  const head = text.split(/\r?\n/, 5);
  const counts = [",", "\t", ";"].map((d) => [d, Math.max(...head.map((l) => l.split(d).length))] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0]?.[0] ?? ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

type Role = "year" | "employer" | "naics" | "state" | "city" | "initial" | "continuing" | "denial" | "skip";

function headerRole(h: string): Role {
  const t = normalizeText(h);
  if (/\bfiscal year\b|^year$/.test(t)) return "year";
  if (/\bdenial/.test(t)) return "denial";
  if (/\bapprov/.test(t)) return /\binitial\b|\bnew employment\b/.test(t) ? "initial" : "continuing";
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
 * Parses one hub export. `fallbackYear` is used when the file has no fiscal-year column (taken
 * from the file name by the caller). Throws when the employer or approval columns are missing.
 */
export function parseH1bExport(text: string, fallbackYear?: number): H1bRow[] {
  const rows = parseDelimited(text);
  const headerIndex = rows.findIndex((r) => {
    const roles = r.map(headerRole);
    return roles.includes("employer") && (roles.includes("initial") || roles.includes("continuing"));
  });
  if (headerIndex < 0) throw new Error("no header with employer and approval columns found; is this an H-1B Employer Data Hub export?");
  const header = (rows[headerIndex] as string[]).map(headerRole);
  const col = (role: Role) => header.indexOf(role);
  const all = (role: Role) => header.flatMap((r, i) => (r === role ? [i] : []));
  if (col("year") < 0 && !fallbackYear) throw new Error("no fiscal year column; name the file with its year, e.g. h1b-2025.csv");
  const out: H1bRow[] = [];
  for (const r of rows.slice(headerIndex + 1)) {
    const employer = (r[col("employer")] ?? "").trim();
    if (!employer) continue;
    const year = col("year") >= 0 ? int(r[col("year")]) : (fallbackYear as number);
    if (year < 1990 || year > 2100) continue;
    const pick = (role: Role) => {
      const i = col(role);
      const v = i >= 0 ? (r[i] ?? "").trim() : "";
      return v || null;
    };
    out.push({
      year,
      employer,
      initial: all("initial").reduce((a, i) => a + int(r[i]), 0),
      continuing: all("continuing").reduce((a, i) => a + int(r[i]), 0),
      denials: all("denial").reduce((a, i) => a + int(r[i]), 0),
      naics: pick("naics"),
      state: pick("state"),
      city: pick("city"),
    });
  }
  return out;
}

const EMPLOYER_SUFFIX = /\b(?:the|inc|incorporated|llc|l l c|ltd|limited|corp|corporation|co|company|pbc|lp|llp|pllc|plc|pc|gmbh|sa|ag|bv)\b/g;

/** Normalised employer name for matching job companies to USCIS petitioners. */
export function employerKey(name: string): string {
  return normalizeText(name.replace(/[.,'’&+#/()-]/g, " "))
    .replace(EMPLOYER_SUFFIX, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words a legal name adds to a brand without naming a different business ("Notion" -> "Notion Labs"). */
const CORPORATE_TAIL = new Set([
  "technologies", "technology", "tech", "labs", "lab", "systems", "software", "ai", "computing", "computer",
  "platforms", "platform", "holdings", "usa", "us", "america", "hq", "io", "app", "apps", "research",
]);

/**
 * True when `full` is `prefix` plus only corporate words, so a prefix match names the same business.
 * "cohere" -> "cohere health" and "harvey" -> "harvey nash" are other companies.
 */
export function sameBusiness(prefix: string, full: string, also?: ReadonlySet<string>): boolean {
  if (full === prefix) return true;
  if (!full.startsWith(`${prefix} `)) return false;
  return full.slice(prefix.length + 1).split(" ").every((w) => CORPORATE_TAIL.has(w) || (also?.has(w) ?? false));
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

