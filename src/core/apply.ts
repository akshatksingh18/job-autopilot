// What the browser extension needs to fill an application form: the job the page belongs to, the
// user's contact details and work-authorisation answers, and answers they wrote or approved.

import type { DraftAnswer } from "../ai/kit.ts";
import type { Check } from "./preapply.ts";
import { isAbroad } from "./score.ts";
import type { Contact, JobRecord, Profile, SourceKind } from "./types.ts";

export interface JobRef {
  source: SourceKind;
  externalId: string;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** The ATS job an application page belongs to, from its URL; undefined for other pages. */
export function jobRefFromUrl(raw: string): JobRef | undefined {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io" || host.endsWith(".greenhouse.io")) {
    const m = /\/jobs\/(\d+)/.exec(path);
    if (m) return { source: "greenhouse", externalId: m[1]! };
    // Embedded application form: /embed/job_app?for=<board>&token=<job id>
    const token = u.searchParams.get("token");
    if (/\/embed\/job_app/.test(path) && token && /^\d+$/.test(token)) return { source: "greenhouse", externalId: token };
  }
  // Company career sites that embed Greenhouse pass the job id as gh_jid.
  const ghJid = u.searchParams.get("gh_jid");
  if (ghJid && /^\d+$/.test(ghJid)) return { source: "greenhouse", externalId: ghJid };
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    const m = new RegExp(`^/[^/]+/(${UUID})`, "i").exec(path);
    if (m) return { source: "lever", externalId: m[1]!.toLowerCase() };
  }
  if (host === "jobs.ashbyhq.com") {
    const m = new RegExp(`^/[^/]+/(${UUID})`, "i").exec(path);
    if (m) return { source: "ashby", externalId: m[1]!.toLowerCase() };
  }
  if (/^[a-z0-9-]+\.jobs\.personio\.(?:de|com)$/.test(host)) {
    const m = /^\/job\/(\d+)/.exec(path);
    if (m) return { source: "personio", externalId: m[1]! };
  }
  return undefined;
}

export interface FillAnswer {
  question: string;
  answer: string;
  /** "job" for a checked Claude draft for this posting, "bank" for the answer bank. */
  from: "job" | "bank";
}

export interface FillPack {
  job: { id: number; title: string; company: string; link: string } | null;
  contact: Contact;
  /** Null leaves both questions to the user. */
  workAuth: { needsSponsorship: boolean; authorizedToWork: boolean | null } | null;
  answers: FillAnswer[];
  yearsExperience: number | null;
  /** The answer to "how did you hear about us"; null leaves it to the user. */
  heard: string | null;
  /** Worth reading before submitting; empty when the page is not a known job. */
  checks: Check[];
  /** What to name if the form asks about pay. Shown to the user, never typed in; null when unknown. */
  pay: string | null;
}

/** Contact facts as sent to the filler: a start date already past is left out rather than typed. */
export function fillContact(contact: Contact | undefined, today: string): Contact {
  const { startDate, ...rest } = contact ?? {};
  const past = !!startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate < today;
  return startDate && !past ? { ...rest, startDate } : rest;
}

/**
 * A known job's application page is on the employer's own board, so that is where it was seen,
 * unless the user asked someone for a referral: then they choose the answer themselves.
 */
export const heardFrom = (knownJob: boolean, askedReferral: boolean): string | null => (knownJob && !askedReferral ? "Company careers page" : null);

/** Draft answers go in only when every check passed and they rest on the user's own text. */
export function fillAnswers(bank: { question: string; answer: string }[], drafts: DraftAnswer[] | undefined): FillAnswer[] {
  const job = (drafts ?? [])
    .filter((d) => d.ok && d.basis !== "needs your input" && d.answer.trim())
    .map((d): FillAnswer => ({ question: d.question, answer: d.answer, from: "job" }));
  return [...job, ...bank.filter((b) => b.answer.trim()).map((b): FillAnswer => ({ question: b.question, answer: b.answer, from: "bank" }))];
}

/** The profile answers for the user's own countries, so a job anywhere else leaves both questions open. */
export function workAuth(profile: Profile, job?: Pick<JobRecord, "country">): FillPack["workAuth"] {
  if (job && isAbroad(job, profile)) return null;
  return { needsSponsorship: profile.needsSponsorship, authorizedToWork: profile.authorizedToWork ?? null };
}
