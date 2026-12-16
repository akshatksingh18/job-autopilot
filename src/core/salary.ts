// What to say when an employer asks about pay, and a record of what was said. Deterministic: the
// figures come from the posting's own range, the employer's certified filings and the profile
// minimum, and with none of those there is no figure.

import { money } from "./offers.ts";
import type { JobRecord, PayBenchmark } from "./types.ts";

/** The base pay the user told this employer they are looking for, per year. */
export interface StatedPay {
  low: number;
  high: number | null;
  /** ISO timestamp it was recorded. */
  at: string;
}

export interface PayAdvice {
  /** Null when nothing gives a figure. */
  range: { low: number; high: number } | null;
  currency: string;
  /** Where the range comes from. */
  basis: string[];
  cautions: string[];
  /** A sentence to say or type, in the user's voice. */
  say: string;
}

/** Fewer similar filings than this say too little to quote. */
const MIN_FILINGS = 3;

const annual = (v: number, interval: string | undefined): number => Math.round(interval === "hour" ? v * 2080 : interval === "month" ? v * 12 : v);
const toThousand = (n: number) => Math.round(n / 1000) * 1000;

export const amount = (n: number, currency = "USD"): string => `${currency === "USD" ? "$" : `${currency} `}${n.toLocaleString("en-US")}`;

export const rangeText = (low: number, high: number | null, currency = "USD"): string =>
  high !== null && high !== low ? `${amount(low, currency)}–${amount(high, currency)}` : amount(low, currency);

/**
 * The upper half of a posted range; without one, the median to the 75th percentile of the
 * employer's similar filings. Never under the profile minimum. Filings and the minimum are US
 * dollars, so a posting in another currency is judged on its own range only. A budget the employer
 * gave you takes the posted range's place.
 */
export function payAdvice(
  job: Pick<JobRecord, "salary" | "country">,
  pay: PayBenchmark | null | undefined,
  minSalary?: number,
  budget?: { payLow: number | null; payHigh: number | null },
): PayAdvice {
  const quoted = budget?.payLow ? { min: budget.payLow, max: budget.payHigh ?? budget.payLow, interval: "year" as const, currency: job.salary?.currency } : undefined;
  const s = quoted ?? job.salary;
  const currency = s?.currency ?? "USD";
  const usd = currency === "USD" && job.country !== "other";
  const filed = usd && pay && pay.n >= MIN_FILINGS ? pay : undefined;
  const floor = usd ? minSalary : undefined;
  const basis: string[] = [];
  const cautions: string[] = [];
  let range: PayAdvice["range"] = null;

  const lo = s?.min ?? s?.max;
  const hi = s?.max ?? s?.min;
  if (lo !== undefined && hi !== undefined) {
    const posted = { lo: annual(lo, s!.interval), hi: annual(hi, s!.interval) };
    range = { low: toThousand((posted.lo + posted.hi) / 2), high: toThousand(posted.hi) };
    const rate = s!.interval === "hour" ? ", annualised at 2,080 hours" : s!.interval === "month" ? ", annualised" : "";
    basis.push(`Upper half of the ${quoted ? `${rangeText(posted.lo, posted.hi, currency)} they gave you` : `posted ${rangeText(posted.lo, posted.hi, currency)}`}${rate}.`);
    if (filed && filed.p50 > posted.hi) cautions.push(`This employer's similar filings have a ${amount(filed.p50)} median, above the ${quoted ? "top of the range they gave you" : "posted top"}: ask whether a higher level is open.`);
  } else if (filed) {
    range = { low: toThousand(filed.p50), high: toThousand(filed.p75) };
    basis.push(`Median to 75th percentile of ${filed.n} similar certified filings by this employer (${filed.scope}).`);
  }

  if (floor) {
    if (!range) {
      range = { low: floor, high: floor };
      basis.push("Your profile minimum; nothing on file says what this employer pays.");
      cautions.push("Ask for their range first: your minimum may be well under it.");
    } else if (range.low < floor) {
      if (range.high < floor) cautions.push(`Those figures stop at ${amount(range.high)}, under your ${amount(floor)} minimum.`);
      range = { low: floor, high: Math.max(floor, range.high) };
      basis.push("Raised to your profile minimum.");
    }
  }
  if (filed?.pw != null && range && range.low < filed.pw) {
    cautions.push(`The low end is under the ${amount(filed.pw)} median prevailing wage on those filings, which an H-1B petition for that level and area has to meet.`);
  }

  const say = range
    ? `I am looking for ${range.high === range.low ? `around ${amount(range.low, currency)}` : rangeText(range.low, range.high, currency)} in base salary, depending on the whole package.`
    : "What base salary range is budgeted for this role?";
  return { range, currency, basis, cautions, say };
}

/** "150k", "150,000 - 165,000" or "150k to 165k"; an error message for the user otherwise. */
export function parseStatedPay(text: string): { low: number; high: number | null } | string {
  const parts = text.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter((p) => p.trim());
  const values = parts.map((p) => money(p));
  if (!parts.length || parts.length > 2 || values.some((v) => !v)) return "Enter the figure you gave, such as 150000 or 150k-165k.";
  let [low, high] = values as [number, number | undefined];
  // "150-165k" means thousands on both ends.
  if (high !== undefined && low < 1000 && high >= 1000) low *= 1000;
  if (low < 1000) return "Enter a yearly amount, such as 150000 or 150k.";
  if (high !== undefined && high < low) return "The second figure is lower than the first.";
  return { low, high: high === undefined || high === low ? null : high };
}
