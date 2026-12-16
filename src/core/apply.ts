// What the browser extension needs to fill an application form: the job the page belongs to, the
// user's contact details and work-authorisation answers, and answers they wrote or approved.

import type { DraftAnswer } from "../ai/kit.ts";
import type { Check } from "./preapply.ts";
import type { Contact, Profile, SourceKind } from "./types.ts";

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
  workAuth: { needsSponsorship: boolean; authorizedToWork: boolean | null };
  answers: FillAnswer[];
  /** Worth reading before submitting; empty when the page is not a known job. */
  checks: Check[];
}

/** Draft answers go in only when every check passed and they rest on the user's own text. */
export function fillAnswers(bank: { question: string; answer: string }[], drafts: DraftAnswer[] | undefined): FillAnswer[] {
  const job = (drafts ?? [])
    .filter((d) => d.ok && d.basis !== "needs your input" && d.answer.trim())
    .map((d): FillAnswer => ({ question: d.question, answer: d.answer, from: "job" }));
  return [...job, ...bank.filter((b) => b.answer.trim()).map((b): FillAnswer => ({ question: b.question, answer: b.answer, from: "bank" }))];
}

export function workAuth(profile: Profile): FillPack["workAuth"] {
  return { needsSponsorship: profile.needsSponsorship, authorizedToWork: profile.authorizedToWork ?? null };
}
