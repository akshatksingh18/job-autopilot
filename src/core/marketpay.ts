// What postings that fit the user pay, by country and currency, from the pay they state themselves.
// Computed on each view of Progress; nothing stored and nothing converted between currencies.

import { countriesOf } from "./places.ts";
import { annualMid } from "./enrich.ts";
import { reaches } from "./fitwords.ts";
import { companyKey, titleKey } from "./search.ts";
import type { JobRecord } from "./types.ts";

/** Fewer postings than this say too little. */
export const PAY_SAMPLE = 5;
export const PAY_FIT = 50;

export interface MarketPay {
  country: string;
  currency: string;
  /** Postings the figures come from. */
  count: number;
  low: number;
  middle: number;
  high: number;
  /** How many reach the profile's minimum; only in US dollars, the currency the minimum is in. */
  reach: number | null;
}

function at(sorted: number[], share: number): number {
  const i = (sorted.length - 1) * share;
  const lo = Math.floor(i);
  return sorted[lo]! + ((sorted[lo + 1] ?? sorted[lo]!) - sorted[lo]!) * (i - lo);
}

/** Midpoints of the stated ranges: the quarter mark, the middle and the three-quarter mark. */
export function marketPay(jobs: readonly JobRecord[], minSalary?: number | null): { rows: MarketPay[]; stated: number; fitting: number } {
  const fitting = jobs.filter((j) => reaches(j, PAY_FIT) && j.stage !== "dismissed");
  const groups = new Map<string, { country: string; currency: string; pay: number[] }>();
  const counted = new Set<string>();
  let stated = 0;
  for (const j of fitting) {
    const mid = annualMid(j.salary);
    if (!mid) continue;
    stated++;
    // A posting open in several countries states one range, and not whose it is.
    const where = countriesOf(j.locationText);
    if (where.length !== 1) continue;
    const currency = (j.salary?.currency ?? "USD").toUpperCase();
    const key = `${where[0]}|${currency}`;
    // One role posted city by city is one figure, not ten.
    const role = `${key}|${companyKey(j.company)}|${titleKey(j.title)}|${mid}`;
    if (counted.has(role)) continue;
    counted.add(role);
    const g = groups.get(key) ?? { country: where[0]!, currency, pay: [] };
    g.pay.push(mid);
    groups.set(key, g);
  }
  const round = (n: number) => Math.round(n / 1000) * 1000;
  const rows = [...groups.values()]
    .filter((g) => g.pay.length >= PAY_SAMPLE)
    .map(({ country, currency, pay }) => {
      const s = pay.sort((a, b) => a - b);
      return { country, currency, count: s.length, low: round(at(s, 0.25)), middle: round(at(s, 0.5)), high: round(at(s, 0.75)), reach: minSalary && currency === "USD" ? s.filter((n) => n >= minSalary).length : null };
    })
    .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));
  return { rows, stated, fitting: fitting.length };
}
