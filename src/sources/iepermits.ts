// Employment permits issued in Ireland, by employer, from the Department of Enterprise, Tourism and
// Employment.
//   Page:  https://enterprise.gov.ie/en/publications/employment-permit-statistics-<year>.html
//   File:  the workbook that page links as permits issued to companies; its name changes each year
//   Terms: https://enterprise.gov.ie/en/re-use-of-public-service-info/ (re-use with the source named)
// One row is one employer with its permits by month and the year's total so far.

import { employerKey } from "./h1b.ts";
import { normalizeText } from "../core/text.ts";

const HOST = "https://enterprise.gov.ie";
export const iePermitsPage = (year: number): string => `${HOST}/en/publications/employment-permit-statistics-${year}.html`;

export interface IePermits {
  name: string;
  permits: number;
}

export interface IePermitsFound extends IePermits {
  match: "exact" | "similar";
  /** What the count covers: "January to November 2026". */
  period: string;
}

/** The workbook a year's page links; undefined when it has none. Only the department's own host is accepted. */
export function iePermitsFile(page: string, year: number): string | undefined {
  for (const m of page.matchAll(/href="([^"]+\.xlsx)"/gi)) {
    const url = URL.parse(m[1]!, iePermitsPage(year));
    if (url?.origin === HOST && new RegExp(`permits-issued-to-companies-${year}`, "i").test(url.pathname)) return url.href;
  }
  return undefined;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Employers by the name they can be looked up under, with the period the header's months cover. */
export async function parseIePermits(rows: AsyncIterable<string[]> | Iterable<string[]>, year: number): Promise<{ entries: Map<string, IePermits>; period: string }> {
  const entries = new Map<string, IePermits>();
  let [name, total] = [-1, -1];
  let period = String(year);
  for await (const r of rows) {
    if (name < 0) {
      const header = r.map(normalizeText);
      name = header.findIndex((h) => /^employer name/.test(h));
      total = header.findIndex((h) => /^(?:grand )?total/.test(h));
      if (name < 0 || total < 0) {
        name = -1;
        continue;
      }
      const months = header.flatMap((h) => {
        const i = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}`, "i").test(h));
        return i < 0 ? [] : [i];
      });
      if (months.length) {
        const [a, b] = [MONTHS[Math.min(...months)]!, MONTHS[Math.max(...months)]!];
        period = a === b ? `${a} ${year}` : `${a} to ${b} ${year}`;
      }
      continue;
    }
    const employer = (r[name] ?? "").replace(/\s+/g, " ").trim();
    const permits = Number(r[total]);
    const key = employerKey(employer);
    if (key.length < 2 || !(permits > 0) || /^(?:grand )?total$/i.test(employer)) continue;
    const known = entries.get(key);
    // The same employer can be listed under two spellings of its legal name.
    if (known) known.permits += permits;
    else entries.set(key, { name: employer, permits });
  }
  if (name < 0) throw new Error("no employer name and total columns found; is this the file of permits issued to companies?");
  return { entries, period };
}

/** Words an Irish arm adds to its parent's name. */
export const IE_TAIL: ReadonlySet<string> = new Set(["ireland", "irl", "irish", "dublin", "europe", "european", "emea", "international", "global", "group", "operations", "unlimited", "uc", "ulc", "dac", "designated", "activity", "r", "d", "research", "development"]);
