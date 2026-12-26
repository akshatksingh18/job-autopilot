// Job offers: the numbers the user types from an offer letter, compared with each other and with
// the employer's own certified LCA filings. Pure functions; the store keeps one offer per job.

import { dayText } from "./day.ts";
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
  // Offer letters often give the bonus as a share of the base.
  const share = /^(\d{1,3}(?:\.\d+)?)\s*%$/.exec((f.get("bonus") ?? "").trim())?.[1];
  const labels = { base: "Base salary", bonus: "Bonus", equity: "Equity per year", signOn: "Sign-on bonus", relocation: "Relocation" };
  for (const [key, label] of Object.entries(labels)) {
    const n = key === "bonus" && share ? Math.round((amounts.base! * Number(share)) / 100) : money(f.get(key));
    if (n === undefined) return `${label} must be an amount such as 150000 or 150k${key === "bonus" ? ", or a share of the base such as 10%" : ""}.`;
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

/** The typed fields of a stored offer. */
export function offerInput(o: OfferInput): OfferInput {
  const { base, bonus, equityPerYear, signOn, relocation, ptoDays, startDate, deadline, notes } = o;
  return { base, bonus, equityPerYear, signOn, relocation, ptoDays, startDate, deadline, notes };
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
export function offerChecks(o: OfferInput, pay: PayBenchmark | null | undefined, startBy?: string): OfferCheck[] {
  const late: OfferCheck[] =
    startBy && o.startDate && o.startDate > startBy
      ? [{ tone: "warn", text: `Starts ${dayText(o.startDate)}, ${daysUntil(o.startDate, startBy)} days after the latest date you can start (${dayText(startBy)}).` }]
      : [];
  if (!pay || pay.n === 0) return late;
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  const out: OfferCheck[] = [...late];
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

export interface CounterAnchor {
  label: string;
  base: number;
}

/** A reasoned counter: the base to ask for, the figures behind it, and other things to ask for. */
export interface CounterPlan {
  /** The highest anchor rounded up to $1,000; null when nothing is above the offered base. */
  ask: number | null;
  /** Figures above the offered base, lowest first. */
  anchors: CounterAnchor[];
  levers: string[];
}

export interface OtherOffer {
  company: string;
  offer: OfferInput;
}

const roundUp = (n: number) => Math.ceil(n / 1000) * 1000;

/**
 * Builds the counter from facts the app holds: the employer's own certified filings for similar
 * roles, the user's other offers with a higher base and the figure the user told this employer. Nothing is estimated: with no figure above
 * the base there is no ask, only the other things worth asking for.
 */
export function counterPlan(o: OfferInput, pay: PayBenchmark | null | undefined, others: OtherOffer[], told?: { low: number }, budget?: number | null): CounterPlan {
  const anchors: CounterAnchor[] = [];
  if (pay && pay.n > 0) {
    if (pay.pw !== null && pay.pw > o.base) anchors.push({ label: "median prevailing wage on this employer's similar filings", base: pay.pw });
    if (pay.p50 > o.base) anchors.push({ label: `median of this employer's ${pay.n} similar certified filings (${pay.scope})`, base: pay.p50 });
    if (pay.p75 > o.base) anchors.push({ label: "top of the middle half of those filings", base: pay.p75 });
  }
  for (const x of others) if (x.offer.base > o.base) anchors.push({ label: `your ${x.company} offer's base`, base: x.offer.base });
  if (told && told.low > o.base) anchors.push({ label: "what you told them you were looking for", base: told.low });
  if (budget && budget > o.base) anchors.push({ label: "top of the budget they gave you", base: budget });
  anchors.sort((a, b) => a.base - b.base);
  const top = anchors.at(-1);
  const levers: string[] = [];
  if (!o.signOn) levers.push("A sign-on bonus: one-time money is often easier to approve than base.");
  if (!o.equityPerYear) levers.push("Whether the role has equity or a retention grant.");
  if (!o.relocation) levers.push("Relocation support, if you would move.");
  if (o.ptoDays !== null && o.ptoDays < 20) levers.push(`More paid days off (the offer has ${o.ptoDays}).`);
  if (o.deadline) levers.push(`More time to decide than ${dayText(o.deadline)}, if other processes are still running.`);
  return { ask: top ? roundUp(top.base) : null, anchors, levers };
}

/** The figures a counter-offer draft may use, in the forms a letter writes them ($152,500, 152.5k). */
export function offerFacts(o: OfferInput, plan: CounterPlan): string {
  const fig = (n: number) => `${n} ${+(n / 1000).toFixed(1)}k`;
  const lines = [
    `base ${fig(o.base)}`,
    o.bonus ? `bonus ${fig(o.bonus)}` : "",
    o.equityPerYear ? `equity a year ${fig(o.equityPerYear)}` : "",
    o.signOn ? `sign-on ${fig(o.signOn)}` : "",
    o.relocation ? `relocation ${fig(o.relocation)}` : "",
    `first year ${fig(firstYear(o))}`,
    o.ptoDays !== null ? `paid days off ${o.ptoDays}` : "",
    o.startDate ? `start ${o.startDate}` : "",
    o.deadline ? `decide by ${o.deadline}` : "",
    ...plan.anchors.map((a) => `${a.label}: ${fig(a.base)}`),
    plan.ask ? `ask ${fig(plan.ask)}, ${fig(plan.ask - o.base)} more, ${Math.round((plan.ask / o.base - 1) * 100)}%` : "",
  ];
  return lines.filter(Boolean).join("\n");
}
