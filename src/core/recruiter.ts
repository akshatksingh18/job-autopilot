// What the employer's side told you: who you are dealing with and their answers to what the posting
// left open. Recorded per job from a call or a message; nothing is sent or looked up.

import { money } from "./offers.ts";

export type SponsorAnswer = "yes" | "no";

export interface SaidInput {
  /** The recruiter or whoever is in touch. */
  name: string;
  /** Their email or phone. */
  contact: string;
  /** The base they said is budgeted, per year. */
  payLow: number | null;
  payHigh: number | null;
  sponsorship: SponsorAnswer | null;
  /** Days a week in the office; 0 is fully remote. */
  officeDays: number | null;
  /** The calendar day they said you would hear back by. */
  hearBy: string | null;
}

export interface EmployerSaid extends SaidInput {
  updatedAt: string;
}

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toJSON()?.startsWith(d) === true;

/** A validated record from the form, null when every field is blank, or what is wrong with it. */
export function parseSaid(form: URLSearchParams): SaidInput | null | string {
  const line = (k: string, max: number) => (form.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const name = line("name", 80);
  const contact = line("contact", 200);

  const pay = line("pay", 60);
  let payLow: number | null = null;
  let payHigh: number | null = null;
  if (pay) {
    const parts = pay.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
    const [a, b] = parts.map((p) => money(p));
    // "150-165k" means thousands on both ends.
    const low = a && b && a < 1000 && b >= 1000 ? a * 1000 : a;
    if (parts.length > 2 || !low || low < 1000 || (parts.length === 2 && (!b || b < low))) {
      return "Give their pay as a yearly amount or range, such as 150000 or 150k-165k.";
    }
    payLow = low;
    payHigh = b && b !== low ? b : null;
  }

  const sponsorship = line("sponsorship", 3);
  if (sponsorship && sponsorship !== "yes" && sponsorship !== "no") return "Sponsorship is yes, no or left blank.";
  const days = line("officeDays", 2);
  if (days && !/^[0-5]$/.test(days)) return "Office days are a whole number from 0 (remote) to 5.";
  const hearBy = line("hearBy", 10);
  if (hearBy && !isDay(hearBy)) return "Give the day you should hear by as a calendar date.";

  if (!name && !contact && !pay && !sponsorship && !days && !hearBy) return null;
  return {
    name,
    contact,
    payLow,
    payHigh,
    sponsorship: (sponsorship || null) as SponsorAnswer | null,
    officeDays: days ? Number(days) : null,
    hearBy: hearBy || null,
  };
}

/** The name to greet them by: the first word, or nothing. */
export const firstName = (name: string | null | undefined): string => name?.trim().split(/\s+/)[0] ?? "";
