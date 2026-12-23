// The call sheet: what to have in front of you when an employer phones. Which application the call is
// about, and what the posting leaves open that is worth asking. Computed per request.

import { localDay } from "./day.ts";
import { openingStatus } from "./opening.ts";
import type { SaidInput } from "./recruiter.ts";
import { findOfficeDays } from "./requirements.ts";
import { findSuccess } from "./success.ts";
import { findReportsTo } from "./team.ts";
import { normalizeText } from "./text.ts";
import type { JobRecord, Stage } from "./types.ts";

export const CALL_NOTE_PREFIX = "Call: ";
export const CALL_NOTE_LIMIT = 500;

/** Stages a call is most likely about; finished applications sort after them. */
const LIVE: ReadonlySet<Stage> = new Set<Stage>(["saved", "applying", "applied", "screening", "interviewing", "offer"]);

export interface CallCandidate {
  jobId: number;
  title: string;
  company: string;
  stage: Stage;
  updatedAt: string;
}

/**
 * Applications whose employer or title holds every word typed, live ones first, then the most
 * recently touched. With nothing typed, every application.
 */
export function findCalls<T extends CallCandidate>(rows: readonly T[], query: string): T[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  return rows
    .filter((r) => {
      const hay = normalizeText(`${r.company} ${r.title}`);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => Number(LIVE.has(b.stage)) - Number(LIVE.has(a.stage)) || b.updatedAt.localeCompare(a.updatedAt) || a.jobId - b.jobId);
}

export interface CallQuestion {
  question: string;
  /** What on file makes it worth asking. */
  why: string;
}

/**
 * Questions for the caller, from what the posting does not say or what has changed since, most
 * useful first, ending with two that always apply. What they have already told you is left out.
 */
export function callQuestions(
  job: JobRecord,
  who: { needsSponsorship: boolean; prefersEVerify?: boolean | undefined },
  said?: Pick<SaidInput, "payLow" | "sponsorship" | "officeDays" | "hearBy">,
  today = localDay(),
): CallQuestion[] {
  const out: CallQuestion[] = [];
  const add = (question: string, why: string) => out.push({ question, why });
  const opening = openingStatus(job);
  if (job.closedAt) add("Is this role still open?", "The posting has come down.");
  else if (opening) add("Is there a specific open role behind this now?", "The posting reads as something other than one live opening.");
  if (job.repostCount > 0) add("What is the search still looking for?", "The role was listed again after closing.");
  if (who.needsSponsorship && job.visa.status === "unknown" && !said?.sponsorship) add("Does this role support H-1B visa sponsorship?", "The posting does not mention sponsorship.");
  if (who.needsSponsorship && who.prefersEVerify && !job.visa.everify) add("Is the company enrolled in E-Verify?", "The posting does not mention E-Verify.");
  if (!job.salary && !said?.payLow) add("What base salary range is budgeted for this role?", "The posting states no pay.");
  const toldDays = said !== undefined && said.officeDays !== null;
  if (toldDays) {
    // Where the work happens is answered.
  } else if (!job.remote && job.workplace === null) add("Is the role remote, hybrid or in the office, and where is the team?", "The posting does not say how you would work.");
  else if (job.workplace === "hybrid" && !findOfficeDays(job.description)) add("How many days a week are in the office?", "Hybrid, with no number of days.");
  if (findSuccess(job.description)) add("Which of the goals in the posting matters most in the first months?", "The posting says what they will judge the role on.");
  else add("What would the person in this role work on first?", "Worth knowing before any interview.");
  if (!findReportsTo(job.description)) add("Who does this role report to, and how big is the team?", "The posting does not say who you would work for.");
  if (!said?.hearBy || said.hearBy < today) add("What are the next steps and the timeline?", "So you know when to follow up.");
  return out;
}
