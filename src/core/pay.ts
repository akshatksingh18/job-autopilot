// Pay benchmarks from an employer's certified LCA filings for similar titles.

import { percentile, similarTitle, titleCore, usState } from "../sources/lca.ts";
import type { JobRecord, PayBenchmark } from "./types.ts";

export interface LcaGroup {
  employer: string;
  year: number;
  titleCore: string;
  title: string;
  state: string;
  soc: string | null;
  n: number;
  /** Of `n`, those that bring someone in rather than extend a worker the employer already has. */
  hires: number;
  /** Of `n`, those that put the worker at another company's site. */
  placed: number;
  /** Sorted annual offered wages. */
  wages: number[];
  /** Sorted annual prevailing wages. */
  pw: number[];
  levels: Record<string, number>;
}

const annual = (v: number | undefined, interval: string | undefined): number | undefined =>
  v === undefined ? undefined : interval === "hour" ? v * 2080 : interval === "month" ? v * 12 : v;

/** Filings in the employer's two latest loaded years, narrowed to similar titles and, given enough, the posting's state. */
export function payBenchmark(job: Pick<JobRecord, "title" | "locationText" | "country" | "salary">, groups: LcaGroup[]): PayBenchmark | undefined {
  if (!groups.length) return undefined;
  const years = [...new Set(groups.map((g) => g.year))].sort((a, b) => b - a).slice(0, 2);
  const recent = groups.filter((g) => years.includes(g.year));
  const core = titleCore(job.title);
  let similar = recent.filter((g) => similarTitle(core, g.titleCore));
  const state = job.country !== "other" ? usState(job.locationText) : undefined;
  let scope = "all states";
  if (state) {
    const local = similar.filter((g) => g.state === state);
    if (local.reduce((a, g) => a + g.n, 0) >= 3) {
      similar = local;
      scope = state;
    }
  }
  const wages = similar.flatMap((g) => g.wages).sort((a, b) => a - b);
  const pw = similar.flatMap((g) => g.pw).sort((a, b) => a - b);
  const levels: Record<string, number> = {};
  for (const g of similar) for (const [k, v] of Object.entries(g.levels)) levels[k] = (levels[k] ?? 0) + v;
  const level = Object.entries(levels).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const titleCount = new Map<string, number>();
  for (const g of similar.length ? similar : recent) titleCount.set(g.title, (titleCount.get(g.title) ?? 0) + g.n);
  const titles = [...titleCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);

  const bench: PayBenchmark = {
    employer: groups[0]!.employer,
    years,
    scope,
    n: wages.length,
    total: recent.reduce((a, g) => a + g.n, 0),
    p25: percentile(wages, 0.25),
    p50: percentile(wages, 0.5),
    p75: percentile(wages, 0.75),
    pw: pw.length ? percentile(pw, 0.5) : null,
    level,
    titles,
    verdict: "unstated",
  };
  const s = job.salary;
  if (s && (s.currency ?? "USD") === "USD" && wages.length) {
    const lo = annual(s.min ?? s.max, s.interval);
    const hi = annual(s.max ?? s.min, s.interval);
    if (lo !== undefined && hi !== undefined) {
      bench.posted = { lo: Math.round(lo), hi: Math.round(hi) };
      bench.verdict = hi < bench.p25 ? "below" : lo > bench.p75 ? "above" : "within";
    }
  }
  return bench;
}

export const k$ = (n: number): string => `$${Math.round(n / 1000)}k`;
