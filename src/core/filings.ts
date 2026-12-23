// What an employer's certified wage filings (LCAs) say about sponsorship. A filing is the step an
// employer takes before a visa petition: it shows the company sponsors, not that a visa was granted.

import type { LcaGroup } from "./pay.ts";
import type { FilingHistory, FilingSnapshot, SponsorHistory } from "./types.ts";

/** Totals per year, newest first, with the name, titles and states the employer files most. */
export function filingHistory(groups: LcaGroup[], match?: SponsorHistory["match"]): FilingHistory | null {
  if (!groups.length) return null;
  const years = new Map<number, { year: number; n: number; hires: number; placed: number }>();
  const names = new Map<string, number>();
  const titles = new Map<string, number>();
  const states = new Map<string, number>();
  const latest = Math.max(...groups.map((g) => g.year));
  for (const g of groups) {
    const y = years.get(g.year) ?? { year: g.year, n: 0, hires: 0, placed: 0 };
    years.set(g.year, { year: g.year, n: y.n + g.n, hires: y.hires + g.hires, placed: y.placed + g.placed });
    if (g.year !== latest) continue;
    names.set(g.employer, (names.get(g.employer) ?? 0) + g.n);
    titles.set(g.title, (titles.get(g.title) ?? 0) + g.n);
    if (g.state) states.set(g.state, (states.get(g.state) ?? 0) + g.n);
  }
  const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([v]) => v);
  return { name: top(names, 1)[0]!, years: [...years.values()].sort((a, b) => b.year - a.year), titles: top(titles, 3), states: top(states, 4), match };
}

export function filingSnapshot(h: FilingHistory | null): FilingSnapshot | null {
  const y = h?.years[0];
  return h && y ? { name: h.name, year: y.year, n: y.n, hires: y.hires } : null;
}

/** Whether most of an employer's filings put people to work at another company's site. */
export function placesStaff(y: { n: number; placed: number }): boolean {
  return y.n >= 3 && y.placed * 2 > y.n;
}

/** "62 visa filings in FY2026, 40 to hire someone new". */
export function filingText(f: Pick<FilingSnapshot, "n" | "hires" | "year">): string {
  return `${f.n.toLocaleString("en-US")} visa ${f.n === 1 ? "filing" : "filings"} in FY${f.year}, ${f.hires ? `${f.hires.toLocaleString("en-US")} to hire someone new` : "none to hire someone new"}`;
}

/** Whether the quarter after the newest one loaded should be published by now. */
export function newerQuarterLikely(quarters: Record<string, number[]>, now = Date.now()): boolean {
  const year = Math.max(0, ...Object.keys(quarters).map(Number));
  const q = Math.max(0, ...(quarters[String(year)] ?? []));
  if (!q) return false;
  // A fiscal year starts in October; the next quarter ends three months on and is out about two months later.
  return now >= Date.UTC(year - 1, 9 + q * 3 + 5, 1);
}
