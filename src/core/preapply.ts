// What is worth knowing before sending an application: already applied, posting gone, hard
// blockers, history with the employer and who to ask first. Deterministic; advice only, the user
// decides whether to apply.

import { findAiRules } from "./airules.ts";
import { findApplyRules, limitUse } from "./applylimits.ts";
import { CLOSING_SOON_DAYS, deadlineLabel, jobDeadline } from "./deadline.ts";
import { agoText, dayOf, dayText, localDay } from "./day.ts";
import { daysUntil } from "./offers.ts";
import { OLD_POSTING_DAYS } from "./queue.ts";
import { companyKey } from "./search.ts";
import { findRelocation } from "./requirements.ts";
import { readAsTheyArrive } from "./reviewing.ts";
import { disputedRemote } from "./workplace.ts";
import { findShifts, findTravel } from "./conditions.ts";
import { jobType, KIND_NAMES, PAY_WARNING_NAMES, payWarnings } from "./jobtype.ts";
import { openingStatus, OPENING_NAMES } from "./opening.ts";
import { applicationAsks, type Ask } from "./asks.ts";
import { NO_RECORD_FLAG } from "./score.ts";
import { startsTooLate } from "./startby.ts";
import { namedEmployer, staffingSign } from "./staffing.ts";
import { pieceworkSign } from "./piecework.ts";
import type { JobRecord, Stage } from "./types.ts";
import { exportRule } from "./visa.ts";

/** "stop": do not apply without looking; "warn": a reason to think twice; "tip": something to do first. */
export type CheckLevel = "stop" | "warn" | "tip";

export interface Check {
  level: CheckLevel;
  text: string;
}

export interface Tracked {
  stage: Stage;
  appliedAt: string | null;
}

export interface PreApplyInput {
  application?: Tracked | undefined;
  /** Applications recorded on other postings of this role (duplicates and earlier reposts). */
  earlier?: Tracked[] | undefined;
  /** Postings under another company name or title with nearly the same text, and what was sent to each. */
  copies?: { company: string; title: string; application?: Tracked | undefined }[] | undefined;
  /** They told you this role is not sponsored, and you need sponsorship. */
  refused?: boolean | undefined;
  /** Cautions from the history with this employer. */
  historyNotes?: string[] | undefined;
  /** The date of each application sent to this employer, and of each rejection from it. */
  sentAt?: string[] | undefined;
  rejectedAt?: string[] | undefined;
  /** Contacts at the employer. */
  people?: number | undefined;
  /** Who offered a referral for this job, as the user noted it. */
  offeredBy?: string | undefined;
  /** Profile skills the posting names that the resume never says. */
  unsaid?: string[] | undefined;
  /** A referral was already asked for on this job. */
  asked?: boolean | undefined;
  /** The latest day you can start work. */
  startBy?: string | undefined;
  needsSponsorship?: boolean | undefined;
  /** They told you this role is sponsored. */
  promised?: boolean | undefined;
  /** The newest year of the employer's visa filings, when most of them place people at other companies. */
  places?: { year: number; n: number; placed: number } | undefined;
  now?: number | undefined;
}

export const SENT: Stage[] = ["applied", "screening", "interviewing", "offer", "accepted", "rejected", "withdrawn", "ghosted"];

/** True once an application has gone out, whatever happened to it afterwards. */
export const wasSent = (a: Tracked | undefined): boolean => !!a && (a.appliedAt !== null || SENT.includes(a.stage));

/** When to ask the people you know: some employers cannot add a referral once the application is in. */
export function referralAdvice(application: Tracked | undefined, asked: boolean): string {
  if (!wasSent(application)) {
    return asked
      ? "You asked for a referral. Give it a few days before you apply, unless the posting closes sooner."
      : "Ask one person before you apply: some employers cannot add a referral once the application is in.";
  }
  if (application!.stage !== "applied" && application!.stage !== "screening") return "For another role here, ask one person before you apply.";
  return asked ? "Your application is in and you asked for a referral." : "Your application is in. Some employers can still add a referral, so one person is worth asking.";
}

const on = (at: string | null) => (at ? ` on ${dayOf(at)}` : "");

/** Score flags that are reasons to think twice on their own. */
const CAUTION_FLAG = /^(Asks \d|Avoid: |Pay below your minimum|Filed wages below your minimum|Clearance required|Requires |Graduation window: |Remote only from |Remote not open to |Outside your countries$)/;

/** Travel below this is ordinary enough to leave to the job page. */
const TRAVEL_TIP_PERCENT = 25;

/** What to get ready for something the posting asks for; nothing for what is merely allowed. */
function askCheck(a: Ask): [CheckLevel, string] | undefined {
  if (a.kind === "wording") return ["warn", `The posting asks for particular wording, and may discard applications without it: “${a.quote}”`];
  if (a.kind === "email") return ["tip", `The posting asks for applications by email to ${a.address}: “${a.quote}”`];
  if (a.level !== "asked") return undefined;
  const thing = a.kind === "cover" ? "a cover letter" : a.kind === "samples" ? "work samples or links" : a.kind === "references" ? "names of references" : "a transcript";
  return ["tip", `The posting asks for ${thing}: “${a.quote}”`];
}

const ORDER: Record<CheckLevel, number> = { stop: 0, warn: 1, tip: 2 };

/** Checks for one job, most serious first. An application already sent is the only thing reported. */
export function preApplyChecks(job: JobRecord, input: PreApplyInput = {}): Check[] {
  const now = input.now ?? Date.now();
  if (wasSent(input.application)) {
    return [{ level: "stop", text: `You already applied to this job${on(input.application!.appliedAt)}.` }];
  }
  const out: Check[] = [];
  const add = (level: CheckLevel, text: string) => out.push({ level, text });
  const before = (input.earlier ?? []).find(wasSent);
  if (before) add("stop", `You already applied to this role through another posting${on(before.appliedAt)}.`);
  for (const c of input.copies ?? []) {
    const own = companyKey(c.company) === companyKey(job.company);
    if (own && wasSent(c.application)) add("stop", `You already applied to what looks like the same job, listed as “${c.title}”${on(c.application!.appliedAt)}.`);
    else if (own) add("warn", `Another site lists nearly the same text as “${c.title}”, so it is probably the same job. Apply through one of them only.`);
    else if (wasSent(c.application)) add("stop", `You already applied to what looks like the same job at ${c.company}${on(c.application!.appliedAt)}. Put forward twice, you can be dropped from both.`);
    else add("warn", `${c.company} posts nearly the same text as “${c.title}”, so it is probably the same job. Apply through one of them only.`);
  }
  if (job.closedAt !== null && job.source !== "import") add("stop", "The source no longer lists this posting, so it may not be taking applications.");
  if (job.score?.blocked) {
    const quote = job.visa.evidence[0];
    add("stop", `Marked blocked for your work authorisation${quote ? `: the posting says “${quote}”` : "."}`);
  }
  if (input.refused) add("stop", "You recorded that they do not sponsor this role.");
  const deadline = jobDeadline(job);
  if (deadline) {
    const days = daysUntil(deadline.date, localDay(new Date(now)));
    if (days < 0) add("stop", `The posting's deadline passed on ${dayText(deadline.date)}: “${deadline.quote}”`);
    else if (days <= CLOSING_SOON_DAYS) add("warn", `${deadlineLabel(days)} (${dayText(deadline.date)}).`);
  }
  const opening = openingStatus(job);
  if (opening) {
    const level = opening.kind === "closed" ? "stop" : opening.kind === "pool" ? "warn" : "tip";
    add(level, `${OPENING_NAMES[opening.kind]}: the posting says “${opening.quote}”`);
  }
  const late = startsTooLate(job, input.startBy);
  if (late) add("warn", `Starts after the latest date you can (${dayText(input.startBy!)}): the posting says “${late.quote}”`);
  if (input.application?.stage === "dismissed") add("warn", "You dismissed this job earlier.");
  const unwaged = payWarnings(job);
  for (const w of unwaged) add("warn", `${PAY_WARNING_NAMES[w.kind]}: the posting says “${w.quote}”`);
  const type = jobType(job);
  // An internship is already judged by its level.
  const kinds = type?.kinds.filter((k) => k !== "internship") ?? [];
  if (kinds.length) {
    const name = kinds.map((k) => KIND_NAMES[k].toLowerCase()).join(", ");
    add("warn", `Not a permanent full-time job (${name}${type!.toHire ? ", to hire" : ""}): “${type!.quote}”`);
  }
  const agency = staffingSign(job);
  const named = namedEmployer(job);
  if (named) add("warn", `Listed under ${job.company}, but the text says ${named.name} is hiring: “${named.quote}”. Find the job on that company's own site before you apply or send any details.`);
  else if (agency) add("warn", `This may be a staffing agency hiring for another company: “${agency.quote}”. Ask who you would work for and who would employ you${input.needsSponsorship ? " and sign your visa papers" : ""}.`);
  else if (input.needsSponsorship && input.places) add("warn", `Most of this employer's visa filings in FY${input.places.year} (${input.places.placed} of ${input.places.n}) send people to work at another company. Ask where you would work and who would employ you.`);
  if (input.needsSponsorship && !input.refused && !input.promised && job.score?.flags.includes(NO_RECORD_FLAG))
    add("warn", `The posting does not say whether they sponsor, and no visa filings or approvals were found for ${job.company}. Ask early whether they do.`);
  const exportLine = input.needsSponsorship && !job.score?.blocked ? exportRule(job.description) : undefined;
  if (exportLine?.lists) add("warn", `Export rules: anyone not on their list needs a U.S. government licence for this work, on top of a visa. Ask whether they apply for one: “${exportLine.quote}”`);
  else if (exportLine) add("tip", `Export rules: some nationalities may need a U.S. government licence for this work, on top of a visa. Ask whether that covers you and whether they apply for one: “${exportLine.quote}”`);
  const cap = job.score?.parts.find((p) => p.key === "cap");
  const samples = pieceworkSign(job);
  if (samples) add("warn", `The work looks like rating or writing samples to train AI, often paid by the task: “${samples}”. Ask about steady hours, pay and who employs you.`);
  // A pay or opening warning above already says why it is capped.
  const said = [...unwaged.map((w) => PAY_WARNING_NAMES[w.kind]), ...(opening ? [OPENING_NAMES[opening.kind]] : [])];
  if (cap && !said.some((reason) => cap.detail.startsWith(reason))) add("warn", `Hard mismatch: ${cap.detail}.`);
  for (const flag of job.score?.flags ?? []) {
    // The cap's reason is already listed above.
    if (CAUTION_FLAG.test(flag) && !cap?.detail.startsWith(flag)) add("warn", `${flag}.`);
  }
  for (const note of input.historyNotes ?? []) add("warn", note);
  const rules = findApplyRules(job.description);
  if (rules?.limit) {
    const { max, period, soft, quote } = rules.limit;
    const { used, freeOn } = limitUse(rules.limit, input.sentAt ?? [], now);
    const sent = `You sent ${used} application${used === 1 ? "" : "s"} here in the last ${period.replace(/^an? /, "")}`;
    if (freeOn) add(soft ? "warn" : "stop", `${sent}, and they ${soft ? "advise at most" : "allow"} ${max}. The next one fits from ${dayText(freeOn)}: “${quote}”`);
    else add("tip", `${used ? `${sent}. ` : ""}They limit how often you can apply, so pick the roles that fit best: “${quote}”`);
  }
  const wait = rules?.reapply;
  const refusedOn = [...(input.rejectedAt ?? [])].sort().at(-1);
  if (wait && refusedOn && (wait.days === null || now - Date.parse(refusedOn) < wait.days * 86_400_000)) {
    add("warn", `They turned you down on ${dayOf(refusedOn)}, and ask people to wait before trying again: “${wait.quote}”`);
  }
  if (job.repostCount > 0) add("warn", `Reposted ${job.repostCount} time${job.repostCount === 1 ? "" : "s"} after closing, which can mean a ghost job.`);
  const posted = job.postedAt ? Date.parse(job.postedAt) : NaN;
  const age = Math.floor((now - posted) / 86_400_000);
  if (age >= OLD_POSTING_DAYS) add("tip", `Posted ${agoText(age)}, ${age < 90 ? "so apply soon if you are going to" : "so check it is still being filled first"}.`);
  const arriving = deadline ? undefined : readAsTheyArrive(job.description);
  if (arriving) add("tip", `Sooner is better here: “${arriving}”`);
  const location = job.score?.parts.find((p) => p.key === "location");
  if (location && location.points < location.max && !job.remote) {
    const relocation = findRelocation(job.description);
    if (relocation?.offered === false) add("tip", `Outside your preferred cities, and the posting says “${relocation.quote}”.`);
  }
  const place = disputedRemote(job);
  if (place) add("warn", `Listed as remote, but the posting reads as ${place.workplace === "hybrid" ? "hybrid" : "in the office"}: “${place.quote}”`);
  const travel = findTravel(job.description);
  if ((travel?.percent ?? 0) >= TRAVEL_TIP_PERCENT) add("tip", `Expects travel up to ${travel!.percent}% of the time: “${travel!.quote}”`);
  const shifts = findShifts(job.description);
  if (shifts) add("tip", `Mentions night, weekend or shift work: “${shifts.quote}”`);
  for (const ask of applicationAsks(job)) {
    const check = askCheck(ask);
    if (check) add(...check);
  }
  const ai = findAiRules(job.description)?.use;
  if (ai?.kind === "no") add("warn", `They do not allow AI in applications, so write yours yourself: “${ai.quote}”`);
  else if (ai && ai.kind !== "yes") add("tip", `${ai.kind === "limits" ? "They limit what AI may be used for" : "They have rules on using AI, so read them first"}: “${ai.quote}”`);
  const unsaid = input.unsaid ?? [];
  if (unsaid.length) {
    add("tip", `Your resume never says ${unsaid.slice(0, 6).join(", ")}, which the posting names and your profile lists. Add what is true before sending.`);
  }
  const people = input.people ?? 0;
  if (input.offeredBy && !input.asked) {
    add("tip", `${input.offeredBy} offered a referral: write to them before you apply, since some employers cannot add one afterwards.`);
  } else if (people > 0 && !input.asked) {
    add("tip", `You know ${people === 1 ? "someone" : `${people} people`} at ${job.company}: ask for a referral before you apply, since some employers cannot add one afterwards.`);
  }
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}
