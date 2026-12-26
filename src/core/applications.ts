// Applications tracked elsewhere (a spreadsheet, LinkedIn's data export, another tracker or this
// app's own CSV export), read from CSV or copied cells so
// company history, nudges and Insights cover them. Pure parsing; the store does the matching.
import { parseCsv } from "./contacts.ts";
import type { Stage } from "./types.ts";

export interface ApplicationRow {
  company: string;
  title: string;
  url: string;
  location: string;
  stage: Stage;
  /** YYYY-MM-DD; always set past "applying". */
  appliedOn: string | null;
  /** When the status last changed, if the file says; never before appliedOn. */
  updatedOn: string | null;
  notes: string;
}

export interface SkippedRow {
  /** Line-like position: 1 is the first row under the header. */
  row: number;
  reason: string;
}

export interface ParsedApplications {
  rows: ApplicationRow[];
  skipped: SkippedRow[];
  /** False when no row names both a company and a job title column. */
  headerFound: boolean;
  /** Rows beyond the limit, which were not read. */
  truncated: number;
}

export const MAX_APPLICATION_ROWS = 2000;

/** Timeline note on everything an import writes. */
export const IMPORT_NOTE = "Imported";
/** Timeline note on a later stage whose date the file did not give. */
export const IMPORT_UNDATED_NOTE = "Imported (date unknown)";

const COLUMNS = {
  company: /^(company|company name|employer|organi[sz]ation)$/,
  title: /^(title|job title|job position|position title|position|role title|role|job)$/,
  url: /^(url|link|job url|job link|posting|posting url)$/,
  location: /^(location|city)$/,
  status: /^(status|stage|application status|list)$/,
  applied: /^(applied|date applied|applied date|applied on|applied at|application date|date)$/,
  updated: /^(updated|last update|last updated|status date|last contact)$/,
  notes: /^(notes|note|comments|comment)$/,
};

// Checked in order, so "rejected after interview" is a rejection and "declined offer" a withdrawal.
const STATUSES: [RegExp, Stage][] = [
  [/\b(withdrawn|withdrew|declined (the )?offer|offer declined|turned down)\b/, "withdrawn"],
  [/\b(rejected|rejection|declined|not selected|unsuccessful|not moving forward)\b/, "rejected"],
  [/\b(ghosted|no response|no reply)\b/, "ghosted"],
  [/\b(not applied|not yet applied|to apply|wishlist|wish list|saved|bookmarked|interested)\b/, "saved"],
  [/\b(applying|in progress|draft)\b/, "applying"],
  [/\b(accepted|hired)\b/, "accepted"],
  [/\b(offer(ed)?|negotiating|negotiation)\b/, "offer"],
  [/\b(screen|screening|recruiter|online assessment|assessment|oa)\b/, "screening"],
  [/\b(interview|interviewing|interviewed|onsite|on site|technical|final round)\b/, "interviewing"],
  [/\b(applied|submitted|application sent|sent)\b/, "applied"],
];

/** The pipeline stage a free-text status means, or undefined when it is not one we recognise. */
export function stageFromStatus(status: string): Stage | undefined {
  const t = status.toLowerCase().replace(/[_-]+/g, " ").trim();
  return STATUSES.find(([re]) => re.test(t))?.[1];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** ISO, US month/day/year, "Mar 5, 2026" or "5 Mar 2026" as YYYY-MM-DD, with or without a weekday and time; undefined when not a real date. */
export function parseDay(text: string): string | undefined {
  const t = text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,? (?=\w)/i, "")
    .replace(/,? (?:at )?\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\.?)?(?: \(?(?:UTC|GMT|[A-Z]{2,4}T)\)?)?$/i, "");
  let y = 0;
  let m = 0;
  let d = 0;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(t) ?? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(t))) [y, m, d] = [+x[1]!, +x[2]!, +x[3]!];
  else if ((x = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(t))) [m, d, y] = [+x[1]!, +x[2]!, x[3]!.length === 2 ? 2000 + +x[3]! : +x[3]!];
  else if ((x = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(t))) [m, d, y] = [MONTHS.indexOf(x[1]!.slice(0, 3).toLowerCase()) + 1, +x[2]!, +x[3]!];
  else if ((x = /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?[ -](\d{4})$/.exec(t))) [d, m, y] = [+x[1]!, MONTHS.indexOf(x[2]!.slice(0, 3).toLowerCase()) + 1, +x[3]!];
  else return undefined;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
  return date.toISOString().slice(0, 10);
}

/**
 * Rows from a CSV with at least company and job title columns. A row whose status or date cannot be
 * understood is skipped and reported, never guessed.
 */
export function parseApplications(text: string, now = Date.now()): ParsedApplications {
  const key = (h: string) => h.trim().toLowerCase().replace(/_+/g, " ");
  const headerIn = (rows: string[][]) =>
    rows.findIndex((r) => {
      const hs = r.map(key);
      return hs.some((h) => COLUMNS.company.test(h)) && hs.some((h) => COLUMNS.title.test(h));
    });
  // Cells copied from a spreadsheet are parted by tabs, and some exports by semicolons.
  const table = [",", "\t", ";"].map((sep) => parseCsv(text, sep)).find((t) => headerIn(t) >= 0) ?? [];
  const headerAt = headerIn(table);
  if (headerAt < 0) return { rows: [], skipped: [], headerFound: false, truncated: 0 };
  const hs = table[headerAt]!.map(key);
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([name, re]) => [name, hs.findIndex((h) => re.test(h))])) as Record<keyof typeof COLUMNS, number>;
  const data = table.slice(headerAt + 1);
  // A day ahead of UTC is still "today" somewhere.
  const latest = new Date(now + 86_400_000).toISOString().slice(0, 10);
  const rows: ApplicationRow[] = [];
  const skipped: SkippedRow[] = [];
  data.slice(0, MAX_APPLICATION_ROWS).forEach((cells, i) => {
    // Our own CSV export guards formula-like cells with a leading quote; take it off again.
    const get = (c: number, max = 300) => (c >= 0 ? (cells[c] ?? "").trim().replace(/^'(?=[=+\-@])/, "").slice(0, max) : "");
    const skip = (reason: string) => void skipped.push({ row: i + 1, reason });
    const company = get(at.company);
    const title = get(at.title);
    if (!company || !title) return skip("no company or job title");
    const status = get(at.status, 80);
    const appliedText = get(at.applied, 40);
    const appliedOn = appliedText ? parseDay(appliedText) : undefined;
    if (appliedText && !appliedOn) return skip(`unreadable date "${appliedText}"`);
    if (appliedOn && appliedOn > latest) return skip(`date ${appliedOn} is in the future`);
    const stage = status ? stageFromStatus(status) : appliedOn ? "applied" : "saved";
    if (!stage) return skip(`unknown status "${status}"`);
    const early = stage === "saved" || stage === "applying";
    if (!early && !appliedOn) return skip("no date applied");
    const updated = parseDay(get(at.updated, 40));
    const url = get(at.url, 1000);
    rows.push({
      company,
      title,
      url: /^https?:\/\//i.test(url) ? url : "",
      location: get(at.location),
      stage,
      appliedOn: early ? null : appliedOn!,
      updatedOn: updated && updated <= latest && (!appliedOn || updated >= appliedOn) ? updated : null,
      notes: get(at.notes, 4000),
    });
  });
  return { rows, skipped, headerFound: true, truncated: Math.max(0, data.length - MAX_APPLICATION_ROWS) };
}

/** A posting link without the parts that differ between copies of it. */
export function linkKey(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    for (const name of [...u.searchParams.keys()]) if (/^(utm_|ref$|source$|src$|gh_src$|lever-source)/i.test(name)) u.searchParams.delete(name);
    return `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return "";
  }
}

/** A dedupe key split into "company|title" and its location bucket. */
export function splitDedupeKey(key: string): { role: string; place: string } {
  const at = key.lastIndexOf("|");
  return { role: key.slice(0, at), place: key.slice(at + 1) };
}

/** Whether two location buckets can be the same opening: "any" means the location was not given. */
export const samePlace = (a: string, b: string) => a === b || a === "any" || b === "any";
