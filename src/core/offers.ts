// Job offers: the numbers the user types from an offer letter, compared with each other and with
// the employer's own certified LCA filings. Pure functions; the store keeps one offer per job.

import type { PayBenchmark, Stage } from "./types.ts";

export interface OfferInput {
  /** Annual base salary. */
  base: number;
  /** Annual target bonus. */
  bonus: number;
  /** Equity value per year (a grant divided by its vesting years). */
  equityPerYear: number;
  /** One-time payments. */
  signOn: number;
  relocation: number;
  /** Paid days off a year, when stated. */
  ptoDays: number | null;
  /** YYYY-MM-DD dates, when stated. */
  startDate: string | null;
  deadline: string | null;
  notes: string;
}

export interface Offer extends OfferInput {
  jobId: number;
  updatedAt: string;
}

export interface OfferRow extends Offer {
  title: string;
  company: string;
  stage: Stage | null;
}

const MAX = 100_000_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "$150,000", "150k", "1.2m" or "" (0) to a whole number; undefined when it is not an amount. */
export function money(text: string | null): number | undefined {
  const t = (text ?? "").trim().toLowerCase().replace(/[$,\s]|usd/g, "");
  if (!t) return 0;
  const m = /^(\d+(?:\.\d+)?)([km]?)$/.exec(t);
  if (!m) return undefined;
  const n = Math.round(Number(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1));
  return n <= MAX ? n : undefined;
}

/** Validates the offer form; returns an error message for the user on bad input. */
export function parseOffer(f: { get(name: string): string | null }): OfferInput | string {
  const amounts: Record<string, number> = {};
  const labels = { base: "Base salary", bonus: "Bonus", equity: "Equity per year", signOn: "Sign-on bonus", relocation: "Relocation" };
  for (const [key, label] of Object.entries(labels)) {
    const n = money(f.get(key));
    if (n === undefined) return `${label} must be an amount such as 150000 or 150k.`;
    amounts[key] = n;
  }
  if (!amounts.base) return "Enter the base salary.";
  const date = (name: string, label: string): string | null | Error => {
    const v = (f.get(name) ?? "").trim();
    if (!v) return null;
    return DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : new Error(`${label} must be a date.`);
  };
  const startDate = date("startDate", "The start date");
  if (startDate instanceof Error) return startDate.message;
  const deadline = date("deadline", "The decision deadline");
  if (deadline instanceof Error) return deadline.message;
  const ptoText = (f.get("ptoDays") ?? "").trim();
  const pto = ptoText ? Number(ptoText) : null;
  if (pto !== null && (!Number.isInteger(pto) || pto < 0 || pto > 366)) return "Paid days off must be a whole number of days.";
  return {
    base: amounts.base!,
    bonus: amounts.bonus!,
    equityPerYear: amounts.equity!,
    signOn: amounts.signOn!,
    relocation: amounts.relocation!,
    ptoDays: pto,
    startDate,
    deadline,
    notes: (f.get("notes") ?? "").trim().slice(0, 4000),
  };
}

/** Pay in the first year, one-time payments included. */
export const firstYear = (o: OfferInput) => o.base + o.bonus + o.equityPerYear + o.signOn + o.relocation;

/** Pay in a usual year after the first. */
export const yearly = (o: OfferInput) => o.base + o.bonus + o.equityPerYear;

/** Recording an offer moves the job to Offer from any earlier stage, and never past an outcome. */
export function stageAfterOffer(current: Stage | undefined): Stage | undefined {
  return [undefined, "saved", "applying", "applied", "screening", "interviewing"].includes(current) ? "offer" : undefined;
}

export interface OfferCheck {
  tone: "good" | "warn" | "muted";
  text: string;
}

/**
 * Base salary against the employer's similar certified filings: where it falls among the offered
 * wages, and a warning when it is under their median prevailing wage, which an H-1B petition for
 * the same level and area has to meet.
 */
export function offerChecks(o: OfferInput, pay: PayBenchmark | null | undefined): OfferCheck[] {
  if (!pay || pay.n === 0) return [];
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  const out: OfferCheck[] = [];
  if (pay.pw !== null && o.base < pay.pw) {
    out.push({
      tone: "warn",
      text: `Base is under the ${k(pay.pw)} median prevailing wage on this employer's similar filings; an H-1B petition must pay at least the prevailing wage for the role's level and area.`,
    });
  }
  const where =
    o.base < pay.p25
      ? { tone: "warn" as const, text: `below the middle half (${k(pay.p25)}–${k(pay.p75)})` }
      : o.base > pay.p75
        ? { tone: "good" as const, text: `above the middle half (${k(pay.p25)}–${k(pay.p75)})` }
        : { tone: "muted" as const, text: `${o.base >= pay.p50 ? "at or above" : "below"} the ${k(pay.p50)} median` };
  out.push({ tone: where.tone, text: `Base is ${where.text} of ${pay.n} similar certified filings (${pay.scope}).` });
  return out;
}

/** Whole days from one YYYY-MM-DD date to another. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
