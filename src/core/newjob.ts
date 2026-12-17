// Getting ready to start an accepted job: a short dated checklist counted from the offer's start
// date. Pure and deterministic; the dates are customary lead times, not promises from the employer.

import { addDays } from "./day.ts";
import { daysUntil, type OfferRow } from "./offers.ts";

export interface NewJobStep {
  /** YYYY-MM-DD the step is due by. */
  date: string;
  text: string;
  /** Days from today; negative once the date has passed. */
  days: number;
}

export interface NewJob {
  jobId: number;
  title: string;
  company: string;
  startDate: string | null;
  /** Steps still ahead (or overdue before the start), earliest first; empty without a start date. */
  steps: NewJobStep[];
}

/** Steps as days before (negative) or after (positive) the first day. */
const STEPS: { offset: number; text: string }[] = [
  { offset: -14, text: "Give notice at your current job, if you have one; two weeks is customary." },
  { offset: -7, text: "Ask for the first-day details: when and where to arrive, who to ask for, what to bring and what equipment you get." },
  { offset: -2, text: "Put the original identity and work-authorisation documents where you can reach them; the employer has to check them within three business days of your first day." },
  { offset: 0, text: "First day." },
  { offset: 30, text: "Benefits enrolment often closes about a month after you start; ask for your exact deadline." },
];

/** Days after the first day when the checklist goes away. */
export const NEW_JOB_DAYS = 30;

/**
 * The checklist for the latest accepted offer. Undefined when nothing was accepted or the start
 * date is more than a month past. Without a start date the steps are empty and the panel only
 * asks for the date.
 */
export function newJob(offers: OfferRow[], today: string): NewJob | undefined {
  const o = offers
    .filter((x) => x.stage === "accepted")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.jobId - a.jobId)[0];
  if (!o) return undefined;
  const base = { jobId: o.jobId, title: o.title, company: o.company, startDate: o.startDate };
  if (!o.startDate) return { ...base, steps: [] };
  if (daysUntil(o.startDate, today) < -NEW_JOB_DAYS) return undefined;
  const started = daysUntil(o.startDate, today) <= 0;
  const steps = STEPS.map((s) => {
    const date = addDays(o.startDate!, s.offset);
    return { date, text: s.text, days: daysUntil(date, today) };
  })
    // Before the first day nothing is dropped, so an overdue step stays visible until the start.
    .filter((s) => s.days >= 0 || (!started && s.date < o.startDate!));
  return steps.length ? { ...base, steps } : undefined;
}

/** "in 3 days", "today", "overdue by 2 days". */
export function stepWhen(days: number): string {
  if (days === 0) return "today";
  if (days > 0) return `in ${days} day${days === 1 ? "" : "s"}`;
  return `overdue by ${-days} day${days === -1 ? "" : "s"}`;
}

/** Terminal lines for the digest. */
export function newJobLines(n: NewJob): string[] {
  if (!n.steps.length) return [`Add the start date to the ${n.company} offer to get a checklist for starting.`];
  return n.steps.map((s) => `${s.date}  ${s.text} (${stepWhen(s.days)})`);
}
