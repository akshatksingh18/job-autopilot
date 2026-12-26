// Server-rendered pages. Plain layout: neutral surfaces, one accent, data shown as bars and badges.

import { END_STAGES, REJECTION_REASONS, daysToRejection, reachedBeforeEnd, type Endings, type Rejection } from "../core/outcomes.ts";
import { canFollowUp, followUpDraft } from "../core/cadence.ts";
import { WITHDRAWN_NOTE, withdrawalDraft, type Closeout } from "../core/closeout.ts";
import { extensionDraft, speedUpDraft, type Decision } from "../core/decision.ts";
import { isReferralAsk, offerReply, peopleDraftLink, referralAskNote, referralNote, type Connection, type ReferralOffer } from "../core/contacts.ts";
import { MAX_APPLICATION_ROWS, type ParsedApplications } from "../core/applications.ts";
import type { ImportOutcome, SimilarEmployer } from "../db/store.ts";
import { filingText, placesStaff } from "../core/filings.ts";
import type { CompanyHistory } from "../core/history.ts";
import type { KeywordCheck, Wording } from "../core/keywords.ts";
import { capExempt } from "../core/capexempt.ts";
import { jobType, KIND_NAMES, PAY_WARNING_NAMES, payWarnings } from "../core/jobtype.ts";
import { openingStatus, OPENING_NAMES } from "../core/opening.ts";
import { findApplyRules, limitLabel, limitUse } from "../core/applylimits.ts";
import { applicationAsks, askLabel } from "../core/asks.ts";
import { headsUpNote, MAX_REFEREES, REFEREE_STATUS_LABELS, REFEREE_STATUSES, type Referee, type RefereeState } from "../core/referees.ts";
import type { CommonQuestion } from "../core/commonquestions.ts";
import type { FormQuestion } from "../core/formquestions.ts";
import type { ReadField } from "../core/formread.ts";
import { LIFETIME_SAMPLE, RECENT_DAYS, type CompanyView } from "../core/company.ts";
import { referralAdvice, wasSent, type Check } from "../core/preapply.ts";
import { DEGREE_NAMES, findDegree, findOfficeDays, findRelocation, officeDaysText } from "../core/requirements.ts";
import { askedHours, hiringLevels, inPersonInterview, payWithCommission, readAsTheyArrive, replyPromise } from "../core/reviewing.ts";
import { namedEmployer } from "../core/staffing.ts";
import { disputedRemote, statedWorkplace } from "../core/workplace.ts";
import { findExcludedStates, findResidency, residencyPlaces } from "../core/residency.ts";
import { findGraduationWindow, findLanguages, languageLabel, windowLabel } from "../core/eligibility.ts";
import { findOnCall, findShifts, findTravel } from "../core/conditions.ts";
import type { PostingChanges } from "../core/snapshot.ts";
import type { FilingHistory, JobRecord, Level, PayBenchmark, Profile, SavedSearch, ScoreResult, SearchSpec, SponsorHistory, Stage } from "../core/types.ts";
import { ATS_KINDS, FEED_KINDS } from "../core/types.ts";
import { NO_RECORD_FLAG } from "../core/score.ts";
import { VISA_LABELS } from "../core/visa.ts";
import { titleLevels } from "../core/enrich.ts";
import type { InboxSort } from "../core/search.ts";
import type { ExclusionSuggestion } from "../core/tuning.ts";
import type { SkillGaps } from "../core/skillgaps.ts";
import { alsoIn, onePerRole, sameRoles } from "../core/roles.ts";
import { jobLine, payText } from "./jobs.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";
import { refusedText, sourceName, type Board, type Discovery } from "../sources/ats.ts";
import type { FetchRun } from "../db/store.ts";
import type { Segment } from "../core/insights.ts";
import type { Review } from "../core/review.ts";
import type { SourceYield } from "../core/sourceyield.ts";
import type { Config } from "../config.ts";
import type { AnswerBankEntry, AnswersDraft, CoverDraft, KitKind, NegotiateDraft, PrepBrief, Requirements, TailorDraft, TailorLine, ThanksDraft } from "../ai/kit.ts";
import type { ResumeVersion, SentRecord, StoredKit } from "../db/store.ts";
import { LCA_PAGE } from "../sources/lca.ts";
import type { AiConfig } from "../ai/claude.ts";
import { racingText, digestEmpty, type Digest } from "../core/digest.ts";
import { problemText, type BoardProblem } from "../core/boardhealth.ts";
import { BUFFER_MINUTES, clockValue, type AvailabilityOptions } from "../core/availability.ts";
import { INTERVIEW_KINDS, INTERVIEW_OUTCOMES, interviewWhen, localStamp, theirTime, whenLabel, type Interview, type UpcomingInterview } from "../core/interviews.ts";
import { convertStamp, isZone, localZone, ZONES, type Zone } from "../core/zones.ts";
import { MAIL_KINDS, type MailCandidate, type MailKind, type MailMatches, type MailReading } from "../core/mail.ts";
import { SCAM_SIGNS, scamWarnings } from "../core/scam.ts";
import type { AskedBefore, AskedQuestion } from "../core/debrief.ts";
import { MAX_STORIES, missingThemes, STORY_BODY_LIMIT, STORY_TITLE_LIMIT, storiesForQuestion, storySkills, THEME_KEYS, THEMES, type JobStories, type Story, type StoryStarter } from "../core/stories.ts";
import type { OtherJobs } from "../core/similar.ts";
import type { StillOpen } from "../core/stillopen.ts";
import { CLOSING_SOON_DAYS, deadlineLabel, jobDeadline } from "../core/deadline.ts";
import { clockText, dayText, localDay } from "../core/day.ts";
import { rangeText, type PayAdvice, type StatedPay } from "../core/salary.ts";
import type { EmployerSaid } from "../core/recruiter.ts";
import { CALL_NOTE_LIMIT, CALL_NOTE_PREFIX, type CallCandidate, type CallQuestion } from "../core/callsheet.ts";
import { daysUntil, firstYear, offerChecks, yearly, type Offer, type OfferRow, type CounterPlan } from "../core/offers.ts";
import { findBenefits } from "../core/benefits.ts";
import { findInterviewSteps } from "../core/interviewsteps.ts";
import { iePermitsPage, type IePermitsFound } from "../sources/iepermits.ts";
import { companyWords, ieSection } from "./postingextras.ts";
import { findSuccess } from "../core/success.ts";
import { findReportsTo } from "../core/team.ts";
import { SKILLED_WORKER, UK_REGISTER_PAGE, type UkSponsorFound } from "../sources/uksponsors.ts";
import { countriesOf, COUNTRY_NAMES } from "../core/places.ts";
import { newJobLines, stepWhen } from "../core/newjob.ts";
import { findStartDate, startLines, startsTooLate } from "../core/startby.ts";

export const ACTIVE_STAGES: Stage[] = ["saved", "applying", "applied", "screening", "interviewing", "offer"];
export const STAGE_LABELS: Record<Stage | "new", string> = {
  new: "New",
  saved: "Saved",
  applying: "Applying",
  applied: "Applied",
  screening: "Screening",
  interviewing: "Interviewing",
  offer: "Offer",
  accepted: "Accepted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  ghosted: "No response",
  dismissed: "Not for me",
};

/** A stage in its own colour. */
export const stageBadge = (stage: Stage): Raw => html`<span class="badge hue" data-hue="${stage}">${STAGE_LABELS[stage] ?? stage}</span>`;

/** Hides a company's untriaged postings, or shows them again. */
function muteForm(ctx: PageContext, name: string, hide: boolean, back: string, label: string): Raw {
  return html`<form method="post" action="/company/mute" class="inline">${csrfField(ctx)}<input type="hidden" name="name" value="${name}"><input type="hidden" name="hide" value="${hide ? "1" : "0"}"><input type="hidden" name="back" value="${back}"><button class="small ghost">${label}</button></form>`;
}

export function muteLine(ctx: PageContext, name: string, muted: boolean, back: string): Raw {
  return muted
    ? html`<div class="small warn">You hid this company: its new postings stay out of Jobs, Today and alerts. ${muteForm(ctx, name, false, back, "Show it again")}</div>`
    : html`<div class="small">${muteForm(ctx, name, true, back, "Hide this company")}</div>`;
}

function hiddenPanel(ctx: PageContext, names: string[]): Raw {
  return html`<section class="panel" id="hidden">
  <h2>Hidden companies <span class="count">${names.length}</span></h2>
  <p class="muted small">Their new postings stay out of Jobs, Today and alerts. Jobs you saved, applied to or dismissed are kept.</p>
  ${names.length ? html`<ul class="related">${names.map((n) => html`<li>${n} ${muteForm(ctx, n, false, "/searches#hidden", "Show again")}</li>`)}</ul>` : ""}
  <form method="post" action="/company/mute" class="row">${csrfField(ctx)}<input type="hidden" name="hide" value="1">
    <label>Company name <input name="name" required maxlength="200"></label><button class="small">Hide</button></form>
</section>`;
}

export function scoreBar(score: ScoreResult | null): Raw {
  const total = score?.total ?? 0;
  return html`<span class="score ${score?.blocked ? "blocked" : ""}" title="Fit score ${total}/100">
    <span class="num">${score ? total : "–"}</span><span class="bar"><span style="width:${total}%"></span></span></span>`;
}

export function sponsorBadge(job: JobRecord): Raw | string {
  const { sponsor: sp, filings } = job.score ?? {};
  // The filings are years newer than the approvals, so they speak first when they show new hires.
  if (filings && (filings.hires > 0 || !sp)) return html` <span class="badge ${filings.hires > 0 ? "good" : "muted"}" title="${filingText(filings)} (${filings.name})${sp ? `. USCIS FY${sp.year}: ${sp.initial} new, ${sp.continuing} continuing approvals` : ""}">${filings.hires > 0 ? `Visa filings for ${filings.hires.toLocaleString("en-US")} new ${filings.hires === 1 ? "hire" : "hires"}` : "Visa filings, none for new hires"}</span>`;
  if (!sp) return "";
  const cls = sp.initial > 0 ? "good" : "muted";
  return html` <span class="badge ${cls}" title="USCIS FY${sp.year}: ${sp.initial} new, ${sp.continuing} continuing approvals (${sp.name})">${sp.initial ? `H-1B for ${sp.initial.toLocaleString("en-US")} new ${sp.initial === 1 ? "hire" : "hires"}, ${sp.year}` : `H-1B renewals only, ${sp.year}`}</span>`;
}

/** What the posting says about visas; when it says nothing, as most do, what the government files say instead. */
export function visaBadge(job: JobRecord): Raw {
  const st = job.visa.status;
  const record = sponsorBadge(job);
  const said =
    st !== "unknown"
      ? html`<span class="badge ${st === "sponsors" ? "good" : "bad"}" title="${job.visa.evidence.join(" | ")}">${VISA_LABELS[st]}</span>`
      : record
        ? ""
        : job.score?.flags.includes(NO_RECORD_FLAG)
          ? html`<span class="badge warn" title="The posting does not mention visas, and no H-1B approvals or visa filings were found under this name.">No H-1B record</span>`
          : html`<span class="badge muted">Visa not stated</span>`;
  return html`${said}${job.visa.everify ? html` <span class="badge good" title="Posting mentions E-Verify">E-Verify</span>` : ""}${record}`;
}

export function stageButtons(ctx: PageContext, job: JobRecord, back: string): Raw {
  return html`<form method="post" action="/job/${job.id}/stage" class="inline">
    ${csrfField(ctx)}<input type="hidden" name="back" value="${back}">
    <button name="stage" value="saved" class="small">Save</button>
    <button name="stage" value="dismissed" class="small ghost">Dismiss</button>
  </form>`;
}

/** Flags a stated deadline that is close or past on the inbox row. */
export function deadlineBadge(job: JobRecord): Raw | string {
  const d = jobDeadline(job);
  if (!d) return "";
  const days = daysUntil(d.date, localDay());
  if (days > CLOSING_SOON_DAYS) return "";
  return html` <span class="badge ${days < 0 ? "bad" : "accent"}" title="${d.quote}">${deadlineLabel(days)}</span>`;
}

export function deadlineFact(job: JobRecord): Raw | string {
  const d = jobDeadline(job);
  if (!d) return "";
  const days = daysUntil(d.date, localDay());
  return html`<dt>Apply by</dt><dd>${dayText(d.date)} (${days < 0 ? "passed" : deadlineLabel(days).toLowerCase()})<div class="muted small">“${d.quote}”</div></dd>`;
}

export function startBadge(job: JobRecord, startBy: string | undefined): Raw | string {
  const s = startsTooLate(job, startBy);
  return s ? html` · <span class="badge bad" title="${s.quote}">Starts after ${dayText(startBy!)}</span>` : "";
}

/** The start date the posting states, flagged when it is after the latest day you can start. */
export function startFact(job: JobRecord, startBy: string | undefined): Raw | string {
  const s = findStartDate(job.description);
  if (!s) return "";
  const late = startBy && s.from > startBy;
  return html`<dt>Starts</dt><dd>${late ? html`<span class="warn">After the latest date you can (${dayText(startBy)})</span>` : "As the posting says"}<div class="muted small">“${s.quote}”</div></dd>`;
}

export function capBadge(job: Parameters<typeof capExempt>[0]): Raw | string {
  const c = capExempt(job);
  return c ? html` · <span class="badge" title="${c.reason}. Confirm with the employer.">May be cap-exempt</span>` : "";
}

/** For someone who needs sponsorship: an employer that may file outside the H-1B lottery. */
export function capFact(job: JobRecord): Raw | string {
  const c = capExempt(job);
  if (!c) return "";
  return html`<dt>H-1B cap</dt><dd>May be exempt: such an employer can file at any time of year, without the lottery.<div class="muted small">${c.reason}${c.quote ? `: “${c.quote}”` : ""}. Confirm with the employer.</div></dd>`;
}

/** Contract, temporary or part-time work, on an inbox row; internships show in the title and level. */
export function typeBadge(job: JobRecord): Raw | string {
  const t = jobType(job);
  const kinds = t?.kinds.filter((k) => k !== "internship") ?? [];
  if (!kinds.length) return "";
  return html` · <span class="badge" title="${t!.quote}">${kinds.map((k) => KIND_NAMES[k]).join(", ")}${t!.toHire ? " to hire" : ""}</span>`;
}

/** A talent pool, evergreen listing or closed posting, on an inbox row. */
export function openingBadge(job: JobRecord): Raw | string {
  const o = openingStatus(job);
  if (!o) return "";
  const short = o.kind === "pool" ? "Talent pool" : OPENING_NAMES[o.kind];
  return html` · <span class="badge" title="${o.quote}">${short}</span>`;
}

/** Whether this is a live opening and what it asks you to send, each with the posting's words. */
export function applyingFacts(job: JobRecord): Raw {
  const o = openingStatus(job);
  const quote = (text: string) => html`<div class="muted small">“${text}”</div>`;
  const rules = findApplyRules(job.description);
  const arriving = readAsTheyArrive(job.description);
  const wait = rules?.reapply;
  const reply = replyPromise(job.description);
  return html`${o ? html`<dt>Opening</dt><dd>${OPENING_NAMES[o.kind]}${quote(o.quote)}</dd>` : ""}
    ${arriving ? html`<dt>When to apply</dt><dd>Sooner is better${quote(arriving)}</dd>` : ""}
    ${rules?.limit ? html`<dt>Application limit</dt><dd>${limitLabel(rules.limit)}${quote(rules.limit.quote)}</dd>` : ""}
    ${wait ? html`<dt>Applying again</dt><dd>${wait.days === null ? "Wait for the next season" : `Wait ${wait.days} days`}${quote(wait.quote)}</dd>` : ""}
    ${reply ? html`<dt>Hearing back</dt><dd>Within ${reply.label}, they say${quote(reply.quote)}</dd>` : ""}
    ${applicationAsks(job).map((a) => html`<dt>To send</dt><dd>${askLabel(a)}${quote(a.quote)}</dd>`)}`;
}

/** The kind of job and any sign it pays no wage, each with the posting's words. */
export function typeFacts(job: JobRecord): Raw {
  const t = jobType(job);
  const quote = (text: string) => html`<div class="muted small">“${text}”</div>`;
  const kind = t && (t.kinds.length ? `${t.kinds.map((k) => KIND_NAMES[k]).join(", ")}${t.toHire ? " to hire" : ""}` : "Full-time");
  const named = namedEmployer(job);
  return html`${named ? html`<dt>Who is hiring</dt><dd>${named.name}, by the text${quote(named.quote)}</dd>` : ""}
    ${t ? html`<dt>Job type</dt><dd>${kind}${quote(t.quote)}</dd>` : ""}
    ${payWarnings(job).map((w) => html`<dt>Pay warning</dt><dd>${PAY_WARNING_NAMES[w.kind]}${quote(w.quote)}</dd>`)}`;
}

/** The degree, graduation window, languages, office, relocation and living limits the posting states. */
export function requirementFacts(job: JobRecord): Raw {
  const degree = findDegree(job.description);
  const graduation = findGraduationWindow(`${job.title}\n${job.description}`);
  const languages = findLanguages(job.title, job.description);
  const office = findOfficeDays(job.description);
  const move = findRelocation(job.description);
  const live = findResidency(job.description);
  const excluded = findExcludedStates(job.description);
  const travel = findTravel(job.description);
  const onCall = findOnCall(job.description);
  const shifts = findShifts(job.description);
  const hours = askedHours(job.description);
  const quote = (text: string) => html`<div class="muted small">“${text}”</div>`;
  return html`${degree ? html`<dt>Degree</dt><dd>${DEGREE_NAMES[degree.level]} ${degree.required ? "required" : "preferred"}${degree.orExperience ? ", or equivalent experience" : ""}${quote(degree.quote)}</dd>` : ""}
    ${graduation ? html`<dt>Graduation</dt><dd>${windowLabel(graduation)}${graduation.required ? "" : " preferred"}${quote(graduation.quote)}</dd>` : ""}
    ${languages.map((l) => html`<dt>Language</dt><dd>${languageLabel(l)} ${l.required ? "required" : "preferred"}${quote(l.quote)}</dd>`)}
    ${office ? html`<dt>In the office</dt><dd>${officeDaysText(office)} or more${quote(office.quote)}</dd>` : ""}
    ${move ? html`<dt>Relocation</dt><dd>${move.offered ? "Offered" : "Not offered"}${quote(move.quote)}</dd>` : ""}
    ${live ? html`<dt>Where you can live</dt><dd>${live.complete ? residencyPlaces(live) : "Limited, see the wording"}${live.relocatable ? ", or willing to move there" : ""}${quote(live.quote)}</dd>` : ""}
    ${excluded ? html`<dt>Not hiring in</dt><dd>${residencyPlaces({ states: excluded.states, zones: [] })}${quote(excluded.quote)}</dd>` : ""}
    ${travel ? html`<dt>Travel</dt><dd>${travel.amount === "percent" ? `Up to ${travel.percent}% of the time` : travel.amount === "occasional" ? "Occasional" : "None"}${quote(travel.quote)}</dd>` : ""}
    ${onCall ? html`<dt>On call</dt><dd>Yes${quote(onCall.quote)}</dd>` : ""}
    ${hours && !(live && hours.includes(live.quote)) ? html`<dt>Hours to keep</dt><dd>Tied to a time zone${quote(hours)}</dd>` : ""}
    ${shifts ? html`<dt>Nights, weekends or shifts</dt><dd>Mentioned${quote(shifts.quote)}</dd>` : ""}`;
}

/** What the posting says it gives on top of pay; the words are one tap away, as there can be many. */
export function benefitFacts(job: JobRecord): Raw | string {
  const all = findBenefits(job.description);
  if (!all.length) return "";
  return html`<dt>Benefits</dt><dd>${all.map((b) => b.label).join(", ")}<details class="inline-more"><summary>The posting's words</summary><ul class="quotes">${all.map((b) => html`<li>${b.label}: “${b.quote}”</li>`)}</ul></details></dd>`;
}

/** The interview stages the posting lists, for the job's Interviews tab. */
export function stepsPanel(job: JobRecord): Raw | string {
  const s = findInterviewSteps(job.description);
  const inPerson = inPersonInterview(job.description);
  if (!s && !inPerson) return "";
  return html`<section class="panel" id="steps"><h2>What the posting says to expect</h2>
    ${!s ? "" : s.steps.length ? html`<ol class="steps">${s.steps.map((x) => html`<li>${x}</li>`)}</ol>` : html`<p>“${s.text}”</p>`}
    ${s?.homework ? html`<p class="s">Includes work to do on your own time.</p>` : ""}
    ${inPerson ? html`<p class="s">An interview may be in person, so ask who pays for the trip.</p><ul class="quotes"><li>“${inPerson}”</li></ul>` : ""}</section>`;
}

/** Under the pay: the range is what you earn when you meet your sales targets, not a fixed salary. */
export function commissionNote(job: JobRecord): Raw | string {
  const quote = payWithCommission(job);
  return quote ? html`<p class="small warn">This counts commission or a target bonus, so the fixed salary is lower.</p><p class="muted small">“${quote}”</p>` : "";
}

/** The level in the title, unless the posting says it hires at several. */
export function levelFact(job: JobRecord): Raw {
  const several = hiringLevels(job.description);
  const listed = several ? [] : titleLevels(job.title);
  return html`<dt>Level</dt><dd>${job.seniority === "unknown" ? "Not in the title" : job.seniority}${job.minYears !== null ? ` · asks ${job.minYears}+ years` : ""}${several ? html`<div class="small">Hiring at several levels${several.levels.length ? `: ${several.levels.join(", ")}` : ""}</div><div class="muted small">“${several.quote}”</div>` : ""}${listed.length ? html`<div class="small">The title lists several levels: ${listed.join(", ")}</div>` : ""}</dd>`;
}

const H1B_PAGE = "https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations";

/** General facts from the official page, for a US job and someone who needs sponsorship; employers often ask about it. */
export const h1bPaymentNote = (): Raw => html`<details class="inline-more"><summary>The $100,000 H-1B payment</summary>
  <p class="small">It was set for some petitions filed since September 21, 2025, for people outside the US without a valid H-1B visa. USCIS says it does not apply when it grants a change of status, amendment or extension inside the US.</p>
  <p class="small">A federal court set the guidance aside on June 8, 2026. The case goes on, and USCIS says it would collect again if that order is lifted.</p>
  <p class="muted small">From the <a href="${H1B_PAGE}" target="_blank" rel="noopener noreferrer">USCIS H-1B page</a>, read in December 2026. This changes, so read the page itself, and ask an immigration lawyer about your own case.</p></details>`;

/** For someone on STEM OPT, whose employer must be enrolled in E-Verify whatever the posting says. */
export const everifyNote = (job: JobRecord): Raw =>
  html`<p class="muted small">${job.visa.everify ? "The posting mentions E-Verify." : "The posting does not mention E-Verify."} STEM OPT needs an enrolled employer: <a href="https://www.e-verify.gov/e-verify-employer-search" target="_blank" rel="noopener noreferrer">look ${job.company} up</a>, and ask them if it is not listed.</p>`;

/** The employer's own cap on applications, from any of its postings, against what you sent there. */
function companyLimit(v: CompanyView): Raw | string {
  const limit = [...v.open, ...v.tracked.map((r) => r.job)].map((j) => findApplyRules(j.description)?.limit).find((l) => l !== undefined);
  if (!limit) return "";
  const { used, freeOn } = limitUse(limit, v.tracked.flatMap((r) => r.appliedAt ?? []));
  return html`<p class="small ${freeOn ? "warn" : ""}">${limitLabel(limit)}. You sent ${used}${freeOn ? `, so the next one fits from ${dayText(freeOn)}` : ""}.</p><p class="muted small">“${limit.quote}”</p>`;
}

const inUk = (locationText: string) => countriesOf(locationText).includes("United Kingdom");

/** Shown beside UK jobs only, and only for a sure match: being listed allows sponsoring, it does not promise it. */
export function ukBadge(job: JobRecord, find: (company: string) => UkSponsorFound | null | undefined): Raw | string {
  if (!inUk(job.locationText)) return "";
  const e = find(job.company);
  return e?.match === "exact" && e.routes.includes(SKILLED_WORKER) && !e.bRated ? html` <span class="badge good" title="On the UK register of licensed sponsors as ${e.name}">UK licensed sponsor</span>` : "";
}

/** The employer on the UK register, for a UK job or a company with UK openings. */
export function ukSection(e: UkSponsorFound | null | undefined): Raw {
  const page = html`<a href="${UK_REGISTER_PAGE}" target="_blank" rel="noopener noreferrer">UK register of licensed sponsors</a>`;
  if (e === undefined) return html`<h3>Sponsoring in the UK</h3><p class="muted small">Load the ${page} on <a href="/sources">Sources</a> to see whether this employer may sponsor there.</p>`;
  if (e === null) return html`<h3>Sponsoring in the UK</h3><p class="muted small">Not found on the ${page} under this name. The legal name may differ, so ask them.</p>`;
  const skilled = e.routes.includes(SKILLED_WORKER);
  return html`<h3>Sponsoring in the UK</h3>
    <p class="small">${e.match === "exact" ? html`On the ${page} as <b>${e.name}</b>` : html`A similar name, <b>${e.name}</b>, is on the ${page}; check it is the same employer`}${e.town ? `, ${e.town}` : ""}.
      ${skilled ? "Licensed for the Skilled Worker route, the usual one for a new hire." : `Licensed only for ${e.routes.join(", ")}, not the usual Skilled Worker route.`}
      ${e.bRated ? "Its licence is B rated, so it cannot sponsor anyone new until that is fixed." : ""}</p>
    <p class="muted small">Being listed lets them sponsor. It does not promise it for this job.</p>`;
}

export function appliedBadge(n: number): Raw | string {
  return n ? html` · <span class="badge" title="You have tracked ${n} other application${n === 1 ? "" : "s"} at this employer">Applied here${n > 1 ? ` ×${n}` : ""}</span>` : "";
}

export function knowsBadge(n: number): Raw | string {
  return n ? html` · <span class="badge" title="People you know there">${n} contact${n === 1 ? "" : "s"}</span>` : "";
}

export const SORT_LABELS: [InboxSort, string][] = [
  ["fit", "Best fit"],
  ["new", "Newest first"],
  ["pay", "Highest posted pay"],
];

export const WORKPLACE_NAMES = { remote: "Remote", hybrid: "Hybrid", onsite: "In the office" } as const;

/** How the work is done, under the row's location, unless the location already says it. */
export function officeNote(job: JobRecord): Raw | string {
  const d = job.remote ? undefined : findOfficeDays(job.description);
  if (d) return html`<div class="muted small" title="${d.quote}">${officeDaysText(d)} in office</div>`;
  if (!job.workplace || /\b(?:remote|hybrid|on-?site)\b/i.test(job.locationText)) return "";
  return html`<div class="muted small">${WORKPLACE_NAMES[job.workplace]}</div>`;
}

/** The posting's own words on where the work happens, when they say more than the days in the office do. */
export function workplaceFact(job: JobRecord): Raw {
  const under = [job.department, job.employmentType].filter(Boolean).map((x) => ` · ${x}`).join("");
  const said = statedWorkplace(job.description);
  const name = job.remote ? WORKPLACE_NAMES.remote : job.workplace ? WORKPLACE_NAMES[job.workplace] : "Not stated";
  const differs = disputedRemote(job);
  const words = said && (differs || (said.workplace === job.workplace && !findOfficeDays(job.description)));
  return html`<dt>Workplace</dt><dd>${name}${differs ? `, but the posting reads as ${differs.workplace === "hybrid" ? "hybrid" : "in the office"}` : ""}${under}${words ? html`<div class="muted small">“${said.quote}”</div>` : ""}</dd>`;
}

/** The stories that bear on an upcoming interview's posting, under its row. */
function toldFor(jobId: number, toTell: Map<number, Story[]>): Raw | string {
  const stories = toTell.get(jobId);
  return stories?.length ? html`<tr><td></td><td colspan="2" class="small muted">Stories to tell: ${stories.map((s, n) => html`${n ? ", " : ""}<a href="/materials#story-${s.id}">${s.title}</a>`)}</td></tr>` : "";
}

/** Follow-up and snooze buttons for an application row on Today. */
function quietActions(ctx: PageContext, jobId: number, stage: string): Raw {
  return html`${canFollowUp(stage) ? html`<form method="post" action="/job/${jobId}/followed-up" class="inline">${csrfField(ctx)}<button class="small">I followed up</button></form> ` : ""}<form method="post" action="/job/${jobId}/snooze" class="inline">${csrfField(ctx)}<span class="muted small">Snooze</span> ${[3, 7, 14].map((n) => html`<button name="days" value="${n}" class="small ghost">${n}d</button> `)}</form>`;
}

export const companyLink = (name: string) => html`<a href="/company?${new URLSearchParams({ name }).toString()}">${name}</a>`;
export const findBoard = (name: string) => html`<a class="small" href="/sources?${new URLSearchParams({ discover: name }).toString()}">Find board</a>`;

const tile = (n: number, one: string, many: string): Raw => html`<div><b>${n}</b><span>${n === 1 ? one : many}</span></div>`;

/** Every list behind Today, in full. */
export function todayLists(ctx: PageContext, d: Digest, days: number, senderName?: string, toTell: Map<number, Story[]> = new Map()): Raw {
  const choices: [number, string][] = [
    [1, "Past day"],
    [3, "Past 3 days"],
    [7, "Past week"],
  ];
  const jobLink = (id: number, title: string, company: string) => html`<a href="/job/${id}">${title}</a> <span class="muted">· ${company}</span>`;
  const w = d.week;
  const body = html`
<section class="stats">
  ${d.offerDeadlines.length ? tile(d.offerDeadlines.length, "offer deadline", "offer deadlines") : ""}
  ${w.goal ? html`<div><b>${w.applied}/${w.goal}</b><span>applied this week</span></div>` : ""}
  ${tile(d.interviewsSoon.length, "interview this week", "interviews this week")}
  ${tile(d.followUpsDue.length, "follow-up due", "follow-ups due")}
  ${tile(d.newMatches.length, "new match", "new matches")}
  ${d.closing.length ? html`<div><b>${d.closing.length}</b><span>closing soon</span></div>` : ""}
  <div><b>${d.toApply.length}</b><span>saved, time to apply</span></div>
  ${tile(d.closedTracked.length, "saved job closed", "saved jobs closed")}
  ${tile(d.quiet.length, "quiet application", "quiet applications")}
  <div><b>${d.stale.length}</b><span>likely ghosted</span></div>
  ${d.closeout ? html`<div><b>${d.closeout.others.length}</b><span>to withdraw</span></div>` : ""}
</section>
<div class="tabs">${choices.map(([n, label]) => html`<a class="tab ${n === days ? "on" : ""}" href="/today?days=${n}">${label}</a>`)}</div>
${digestEmpty(d) ? html`<p class="empty">Nothing needs you. New matches show up here after a refresh.</p>` : ""}
${d.closeout ? html`<section class="panel"><h2>Close out your other applications <span class="count">${d.closeout.others.length}</span></h2>
  <p>You accepted ${jobLink(d.closeout.accepted.jobId, d.closeout.accepted.title, d.closeout.accepted.company)}. <a href="/pipeline#closeout">Withdraw from the rest on Applications</a>.</p></section>` : ""}
${d.newJob ? html`<section class="panel"><h2>Starting at ${d.newJob.company}</h2>
  ${d.newJob.steps.length ? html`<table class="list compact">${d.newJob.steps.map((s) => html`<tr><td class="nowrap">${dayText(s.date)}</td><td>${s.text}</td><td class="muted nowrap ${s.days < 0 ? "warn" : ""}">${stepWhen(s.days)}</td></tr>`)}</table>
  <p class="muted small">Customary lead times, not the employer's deadlines; ask them for the real ones.</p>`
    : html`<p class="small">${newJobLines(d.newJob)[0]} <a href="/job/${d.newJob.jobId}">Open the offer</a>.</p>`}</section>` : ""}
${d.start ? html`<section class="panel"><h2>Your start date</h2>
  ${startLines(d.start, localDay()).map((line) => html`<p class="small">${line}</p>`)}</section>` : ""}
${d.offerDeadlines.length ? html`<section class="panel"><h2>Offer deadlines <span class="count">${d.offerDeadlines.length}</span></h2>
  <table class="list compact">${d.offerDeadlines.map((o) => html`<tr><td class="nowrap">${dayText(o.deadline!)}${o.deadline! < localDay() ? html`<div class="muted small">passed</div>` : ""}</td><td>${jobLink(o.jobId, o.title, o.company)}</td><td class="muted nowrap">${usd(o.base)} base</td></tr>`)}</table>
  ${d.racing ? html`<p class="small">${racingText(d.racing)} <a href="/pipeline#decide">Ask for more time or tell them</a>.</p>` : ""}
  <p class="muted small"><a href="/pipeline">Compare offers on Applications</a>.</p></section>` : ""}
${d.awaitingOutcome.length ? html`<section class="panel"><h2>Interview outcomes to record <span class="count">${d.awaitingOutcome.length}</span></h2>
  <table class="list compact">${d.awaitingOutcome.map((i) => html`<tr><td class="nowrap">${whenLabel(i)}</td><td>${jobLink(i.jobId, i.title, i.company)}</td><td class="muted nowrap">${INTERVIEW_KINDS[i.kind]}</td><td class="nowrap"><a href="/job/${i.jobId}#interviews" class="small">Record</a>${i.kind === "assessment" ? "" : html` · <a href="/job/${i.jobId}#prep" class="small">Thank-you note</a>`}</td></tr>`)}</table>
  <p class="muted small">A short thank-you note the same day is still worth sending; the app never sends it for you.</p></section>` : ""}
${d.interviewsSoon.length ? html`<section class="panel"><h2>Interviews this week <span class="count">${d.interviewsSoon.length}</span></h2>
  <table class="list compact">${d.interviewsSoon.map((i) => html`<tr><td class="nowrap">${whenLabel(i)}</td><td>${jobLink(i.jobId, i.title, i.company)}</td><td class="muted nowrap">${INTERVIEW_KINDS[i.kind]}${i.withWhom ? ` · ${i.withWhom}` : ""}${d.overlapping.has(i.id) ? html` <span class="badge bad">overlaps another</span>` : ""}</td></tr>${toldFor(i.jobId, toTell)}`)}</table></section>` : ""}
${d.changed.length ? html`<section class="panel"><h2>Changed since you applied <span class="count">${d.changed.length}</span></h2>
  <table class="list compact">${d.changed.map((c) => html`<tr><td>${jobLink(c.jobId, c.title, c.company)}<div class="muted small">${c.summary}</div></td><td class="muted nowrap">${STAGE_LABELS[c.stage]}</td><td class="nowrap"><a href="/job/${c.jobId}#changed" class="small">What changed</a> ${seenForm(ctx, c.jobId, c.signature, "/today")}</td></tr>`)}</table></section>` : ""}
${d.followUpsDue.length ? html`<section class="panel"><h2>Follow-ups due <span class="count">${d.followUpsDue.length}</span></h2>
  <table class="list compact">${d.followUpsDue.map((f) => html`<tr><td>${jobLink(f.jobId, f.title, f.company)}</td><td class="muted nowrap">${STAGE_LABELS[f.stage as Stage] ?? f.stage}</td><td class="muted nowrap">due ${dayText(f.date)}</td><td class="nowrap">${quietActions(ctx, f.jobId, f.stage)}</td></tr>`)}</table></section>` : ""}
${d.newMatches.length ? html`<section class="panel"><h2>New matches <span class="count">${d.newMatches.length}</span></h2>
  <table class="list compact">${d.newMatches.slice(0, 25).map((j) => html`<tr><td>${scoreBar(j.score)}</td><td class="full">${jobLink(j.id, j.title, j.company)}${d.newAlsoIn.has(j.id) ? html`<div class="muted small">${d.newAlsoIn.get(j.id)}</div>` : ""}</td><td>${visaBadge(j)}</td><td class="nowrap">${stageButtons(ctx, j, "/today")}</td></tr>`)}</table>
  ${d.newMatches.length > 25 ? html`<p class="muted small">${d.newMatches.length - 25} more in <a href="/">Jobs</a>.</p>` : ""}</section>` : ""}
${d.closing.length ? html`<section class="panel"><h2>Closing soon, not saved <span class="count">${d.closing.length}</span></h2>
  <table class="list compact">${d.closing.slice(0, 25).map((c) => html`<tr><td>${scoreBar(c.job.score)}</td><td class="full">${jobLink(c.job.id, c.job.title, c.job.company)}</td><td class="muted nowrap">${deadlineLabel(c.days)} · ${dayText(c.date)}</td><td class="nowrap">${stageButtons(ctx, c.job, "/today")}</td></tr>`)}</table></section>` : ""}
${d.toApply.length ? html`<section class="panel"><h2>Saved, time to apply <span class="count">${d.toApply.length}</span></h2>
  <table class="list compact">${d.toApply.slice(0, 25).map((w) => html`<tr><td>${scoreBar(w.job.score)}</td><td>${jobLink(w.job.id, w.job.title, w.job.company)}<div class="muted small">${STAGE_LABELS[w.job.stage ?? "saved"]} ${w.days} day${w.days === 1 ? "" : "s"}${w.listedDays === null ? "" : ` · posted ${w.listedDays === 0 ? "today" : `${w.listedDays} day${w.listedDays === 1 ? "" : "s"} ago`}`}${w.remindedFor ? ` · reminder ${dayText(w.remindedFor)}` : ""}</div></td><td class="muted small">${w.advice}</td>
    <td class="nowrap"><a href="${safeUrl(w.job.applyUrl ?? w.job.url)}" target="_blank" rel="noopener noreferrer" class="small">Apply page</a>
    <form method="post" action="/job/${w.job.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/today"><button name="stage" value="applied" class="small">Mark applied</button> <button name="stage" value="dismissed" class="small ghost">Dismiss</button></form><br>${quietActions(ctx, w.job.id, w.job.stage ?? "saved")}</td></tr>`)}</table>
  ${d.toApply.length > 25 ? html`<p class="muted small">${d.toApply.length - 25} more on <a href="/pipeline">Applications</a>.</p>` : ""}</section>` : ""}
${d.closedTracked.length ? html`<section class="panel"><h2>Saved jobs that closed <span class="count">${d.closedTracked.length}</span></h2>
  <p class="muted small">The posting disappeared from its board. Apply elsewhere or move them out of your applications.</p>
  <table class="list compact">${d.closedTracked.map((j) => html`<tr><td>${jobLink(j.id, j.title, j.company)}</td><td class="muted nowrap">${j.stage ? STAGE_LABELS[j.stage] : ""}</td><td class="muted nowrap">closed ${dayText(j.closedAt ?? "")}</td></tr>`)}</table></section>` : ""}
${d.quiet.length ? html`<section class="panel"><h2>Quiet applications <span class="count">${d.quiet.length}</span></h2>
  <table class="list compact">${d.quiet.map((n) => html`<tr><td>${jobLink(n.history.jobId, n.history.title, n.history.company)}</td><td class="muted nowrap">${STAGE_LABELS[n.history.stage]} · ${n.quietDays} days quiet</td><td class="muted small">${n.advice}${n.sent ? ` Followed up ${n.sent === 1 ? "once" : `${n.sent} times`}.` : ""}
    <details><summary class="small">Follow-up note</summary><textarea readonly rows="9" aria-label="Follow-up note">${followUpDraft(n.history, senderName)}</textarea></details></td><td class="nowrap">${quietActions(ctx, n.history.jobId, n.history.stage)}</td></tr>`)}</table>
  <p class="muted small">Copy the note, send it yourself, then press "I followed up". The app never sends anything for you.</p></section>` : ""}
${d.stale.length ? html`<section class="panel"><h2>Likely ghosted <span class="count">${d.stale.length}</span></h2>
  <table class="list compact">${d.stale.map((h) => html`<tr><td>${jobLink(h.jobId, h.title, h.company)}</td><td class="muted nowrap">since ${dayText(h.updatedAt)}</td>
    <td><form method="post" action="/job/${h.jobId}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="stage" value="ghosted"><input type="hidden" name="back" value="/today"><button class="small ghost">Mark no response</button></form></td></tr>`)}</table></section>` : ""}
${d.boards.length ? html`<section class="panel"><h2>Boards to check <span class="count">${d.boards.length}</span></h2>
  <table class="list compact">${d.boards.map((b) => html`<tr><td>${b.name} <span class="muted">· ${b.key}</span></td><td class="muted small" title="${b.error ?? ""}">${problemText(b)}</td><td class="nowrap">${findBoard(b.name)}</td></tr>`)}</table>
  <p class="muted small">The company may have moved to another job board. Find the new one, then remove the old one on <a href="/sources">Sources</a>.</p></section>` : ""}`;
  return body;
}

/** This job's own application form, read before opening it. */
export interface FormView {
  /** Its board publishes the questions. */
  readable: boolean;
  fields?: ReadField[] | undefined;
  voluntary: number;
  readAt?: string | undefined;
}

export interface JobData {
  /** Who offered to refer people for it. */
  referrer?: ReferralOffer | undefined;
  needsSponsorship: boolean;
  prefersEVerify?: boolean | undefined;
  startBy?: string | undefined;
  muted?: boolean | undefined;
  job: JobRecord;
  application: { stage: Stage; appliedAt: string | null; nextActionAt: string | null; notes: string } | undefined;
  events: { stage: string; at: string; note: string | null }[];
  related: JobRecord[];
  sponsor: SponsorRecord;
  /** The employer on the UK register, for a UK job; undefined: not loaded; null: not found. */
  uk: UkSponsorFound | null | undefined;
  /** Employment permits issued to the employer, for an Irish job; undefined: not loaded; null: not found. */
  ie: IePermitsFound | null | undefined;
  kit: KitData;
  /** undefined: no LCA data loaded; null: loaded, no employer match. */
  pay: PayBenchmark | null | undefined;
  interviews: Interview[];
  schedule: Schedule;
  asked: AskedBefore;
  stories: Story[];
  jobStories: JobStories;
  offer: Offer | undefined;
  rejection: Rejection | undefined;
  /** The reasoned counter for the offer, when there is one. */
  counter: CounterPlan | undefined;
  payAdvice: PayAdvice;
  statedPay: StatedPay | undefined;
  said: EmployerSaid | undefined;
  history: CompanyHistory;
  /** What to look at before applying. */
  checks: Check[];
  /** How the posting differs from the copy kept when the application was sent. */
  changes: PostingChanges | undefined;
  keptDescription: string | undefined;
  contacts: Connection[];
  contactTotal: number;
  /** Questions this job's application form asked that no saved answer matches. */
  formAsked: FormQuestion[];
  form: FormView;
  referees: RefereeState[];
  /** The user's name, to sign referral notes. */
  senderName: string;
  /** The job came from a feed and the employer's own board is not watched. */
  unwatchedFeed: boolean;
  stillOpen: StillOpen | undefined;
  others: OtherJobs;
  /** The same job under another company name or title. */
  copies: JobRecord[];
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

export function endingSection(ctx: PageContext, d: JobData): Raw | string {
  if (d.application?.stage !== "rejected") return "";
  const history = { stage: d.application.stage, appliedAt: d.application.appliedAt, events: d.events };
  const days = daysToRejection(history);
  const r = d.rejection;
  return html`<h3 id="ending">Why it ended</h3>
    <p class="small">${END_STAGES[reachedBeforeEnd(history)]}${days === null ? "" : ` · rejected ${days === 0 ? "the day you applied" : `${days} day${days === 1 ? "" : "s"} after applying`}`}${r ? html` · <b>${REJECTION_REASONS[r.reason]}</b>` : ""}</p>
    ${r?.quote ? html`<ul class="quotes"><li>“${r.quote}”</li></ul>` : ""}
    <details ${raw(r ? "" : "open")}><summary class="small">${r ? "Change the reason" : "Record the reason"}</summary>
    <form method="post" action="/job/${d.job.id}/rejection" class="stack">
      ${csrfField(ctx)}
      <label>Reason
        <select name="reason">
          <option value="auto">Read it from the message below</option>
          ${Object.entries(REJECTION_REASONS).map(([key, label]) => html`<option value="${key}" ${raw(r?.reason === key ? "selected" : "")}>${label}</option>`)}
        </select></label>
      <label>Their message <textarea name="message" rows="4"></textarea></label>
      <p class="muted small">Only the sentence that gives the reason is kept.</p>
      <button>Save reason</button>
    </form></details>`;
}

/** One line of what they told you, for a summary. */
function saidSummary(s: EmployerSaid): string {
  return [
    s.name,
    s.payLow ? `pays ${rangeText(s.payLow, s.payHigh)}` : "",
    s.sponsorship ? (s.sponsorship === "yes" ? "sponsors" : "does not sponsor") : "",
    s.officeDays === null ? "" : s.officeDays ? `${s.officeDays} office day${s.officeDays === 1 ? "" : "s"} a week` : "remote",
    s.hearBy ? `hear by ${s.hearBy}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The form for who is in touch and what they answered; saving it empty clears it. */
function saidForm(ctx: PageContext, jobId: number, s: EmployerSaid | undefined, back: "job" | "call"): Raw {
  const pay = s?.payLow ? (s.payHigh === null ? String(s.payLow) : `${s.payLow}-${s.payHigh}`) : "";
  const option = (value: string, label: string) => html`<option value="${value}" ${raw((s?.sponsorship ?? "") === value ? "selected" : "")}>${label}</option>`;
  return html`<form method="post" action="/job/${jobId}/told" class="stack">${csrfField(ctx)}<input type="hidden" name="back" value="${back}">
      <label>Who is in touch <input name="name" maxlength="80" value="${s?.name ?? ""}"></label>
      <label>Their email or phone <input name="contact" maxlength="200" value="${s?.contact ?? ""}"></label>
      <label>Base pay they said is budgeted, a year <input name="pay" value="${pay}" placeholder="150k or 150k-165k"></label>
      <label>Do they sponsor this role? <select name="sponsorship">${option("", "Not said")}${option("yes", "Yes")}${option("no", "No")}</select></label>
      <label>Office days a week (0 is remote) <input name="officeDays" type="number" min="0" max="5" value="${s?.officeDays ?? ""}"></label>
      <label>You should hear by <input name="hearBy" type="date" value="${s?.hearBy ?? ""}"></label>
      <div><button>Save</button>${s ? html` <span class="muted small">Recorded ${dayText(s.updatedAt)}.</span>` : ""}</div></form>`;
}

export function saidSection(ctx: PageContext, d: JobData): Raw {
  return html`<details id="told"><summary class="small">What they told you${d.said ? html`: <b>${saidSummary(d.said)}</b>` : ""}</summary>
    ${d.said?.contact ? html`<p class="muted small">Reach them at ${d.said.contact}.</p>` : ""}
    ${saidForm(ctx, d.job.id, d.said, "job")}
  </details>`;
}

/** What to say about pay, until there is an offer to judge instead; what was said stays visible. */
export function payAskSection(ctx: PageContext, d: JobData): Raw | string {
  const told = d.statedPay;
  const stage = d.application?.stage;
  if (!told && (d.offer || (stage && ["offer", "accepted", "rejected", "withdrawn", "ghosted", "dismissed"].includes(stage)))) return "";
  const a = d.payAdvice;
  return html`<details id="pay-ask" ${raw(told ? "open" : "")}><summary class="small">If they ask about pay${told ? html`: you told them <b>${rangeText(told.low, told.high)}</b>` : a.range ? html`: name <b>${rangeText(a.range.low, a.range.high, a.currency)}</b>` : ""}</summary>
    ${a.basis.map((b) => html`<p class="muted small">${b}</p>`)}
    ${a.cautions.map((c) => html`<p class="small warn">${c}</p>`)}
    <p class="small">“${a.say}”</p>
    <form method="post" action="/job/${d.job.id}/stated-pay" class="stack">${csrfField(ctx)}
      <label>What you told them, base a year <input name="told" value="${told ? (told.high === null ? String(told.low) : `${told.low}-${told.high}`) : ""}" placeholder="150k or 150k-165k" required></label>
      <div><button>Save</button>${told ? html` <span class="muted small">Recorded ${dayText(told.at)}.</span>` : ""}</div></form>
    ${told ? html`<form method="post" action="/job/${d.job.id}/stated-pay" class="inline">${csrfField(ctx)}<input type="hidden" name="action" value="remove"><button class="small ghost">Remove</button></form>` : ""}
  </details>`;
}

export function offerSection(ctx: PageContext, d: JobData): Raw | string {
  const o = d.offer;
  if (!o && !["interviewing", "offer", "accepted"].includes(d.application?.stage ?? "")) {
    return html`<details id="offer"><summary class="small">Record an offer</summary>${offerForm(ctx, d.job.id, undefined)}</details>`;
  }
  return html`<h3 id="offer">Offer</h3>
    ${o
      ? html`<dl class="facts">
          <dt>Base</dt><dd>${usd(o.base)}</dd>
          ${o.bonus ? html`<dt>Bonus</dt><dd>${usd(o.bonus)}</dd>` : ""}
          ${o.equityPerYear ? html`<dt>Equity a year</dt><dd>${usd(o.equityPerYear)}</dd>` : ""}
          ${o.signOn || o.relocation ? html`<dt>One-time</dt><dd>${usd(o.signOn + o.relocation)}</dd>` : ""}
          <dt>First year</dt><dd><b>${usd(firstYear(o))}</b> <span class="muted small">then ${usd(yearly(o))} a year</span></dd>
          ${o.ptoDays !== null ? html`<dt>Paid days off</dt><dd>${o.ptoDays}</dd>` : ""}
          ${o.startDate ? html`<dt>Start</dt><dd>${dayText(o.startDate)}</dd>` : ""}
          ${o.deadline ? html`<dt>Decide by</dt><dd>${dayText(o.deadline)}</dd>` : ""}
        </dl>
        ${d.application?.stage === "offer" && o.deadline && daysUntil(o.deadline, localDay()) >= 0 ? html`<p class="small"><a href="/pipeline#decide">Ask for more time, or tell others you are waiting on</a></p>` : ""}
        ${offerChecks(o, d.pay, d.startBy).map((c) => html`<p class="small ${c.tone === "warn" ? "warn" : "muted"}">${c.text}</p>`)}
        ${o.notes ? html`<p class="muted small">${o.notes}</p>` : ""}
        ${negotiateBlock(ctx, d)}
        <details><summary class="small">Edit the offer</summary>${offerForm(ctx, d.job.id, o)}
          <form method="post" action="/job/${d.job.id}/offer" class="inline">${csrfField(ctx)}<input type="hidden" name="action" value="remove"><button class="small ghost">Remove the offer</button></form>
        </details>`
      : html`<details><summary class="small">Record an offer</summary>${offerForm(ctx, d.job.id, undefined)}</details>`}`;
}

function negotiateBlock(ctx: PageContext, d: JobData): Raw | string {
  const plan = d.counter;
  if (!plan || !d.offer) return "";
  const stored = d.kit.outputs.negotiate;
  const draft = stored?.output as NegotiateDraft | undefined;
  return html`<details id="negotiate" ${raw(draft ? "open" : "")}><summary class="small">Negotiate${plan.ask ? html`: a reasoned ask of <b>${usd(plan.ask)}</b> base (+${usd(plan.ask - d.offer.base)})` : ""}</summary>
    ${plan.anchors.length
      ? html`<ul class="small">${plan.anchors.map((a) => html`<li>${usd(a.base)}: ${a.label}</li>`)}</ul>`
      : html`<p class="muted small">No loaded pay data or other offer is above this base, so there is no figure to anchor a higher ask; ask about the other parts instead.</p>`}
    ${plan.levers.length ? html`<p class="small"><b>Also worth asking about</b></p><ul class="small">${plan.levers.map((l) => html`<li>${l}</li>`)}</ul>` : ""}
    <form method="post" action="/job/${d.job.id}/kit/negotiate" class="stack">${csrfField(ctx)}
      <label>What matters most to you (optional) <textarea name="priorities" rows="2" placeholder="Base over equity, a later start date">${draft?.priorities ?? ""}</textarea></label>
      <div><button ${raw(d.kit.aiEnabled ? "" : "disabled")}>${draft ? "Draft again" : "Draft a counter-offer email"}</button>${d.kit.aiEnabled ? "" : html` <span class="muted small">Turn on Claude drafts under <a href="/materials">Settings, Resume and answers</a>.</span>`}</div></form>
    ${draft
      ? html`${madeWith(stored, false)}
        ${draft.problems.map((p) => html`<p class="small warn">${p}</p>`)}
        <label>Copy, edit and send it yourself <textarea rows="${Math.min(14, draft.text.split("\n").length + 3)}">${draft.subject ? `Subject: ${draft.subject}\n\n` : ""}${draft.text}</textarea></label>`
      : html`<p class="muted small">Claude writes a polite counter that may use only your offer, the figures above and your priorities; other numbers are flagged. The app never sends it.</p>`}
  </details>`;
}

function offerForm(ctx: PageContext, jobId: number, o: Offer | undefined): Raw {
  const amt = (n: number | undefined) => (n ? String(n) : "");
  return html`<form method="post" action="/job/${jobId}/offer" class="stack">${csrfField(ctx)}
    <div class="row"><label>Base salary <input name="base" value="${amt(o?.base)}" placeholder="150000 or 150k" required></label><label>Target bonus <input name="bonus" value="${amt(o?.bonus)}" placeholder="15000 or 10%"></label></div>
    <div class="row"><label>Equity a year <input name="equity" value="${amt(o?.equityPerYear)}" placeholder="grant / vesting years"></label><label>Sign-on <input name="signOn" value="${amt(o?.signOn)}"></label><label>Relocation <input name="relocation" value="${amt(o?.relocation)}"></label></div>
    <div class="row"><label>Start date <input type="date" name="startDate" value="${o?.startDate ?? ""}"></label><label>Decide by <input type="date" name="deadline" value="${o?.deadline ?? ""}"></label><label>Paid days off <input type="number" name="ptoDays" min="0" max="366" value="${o?.ptoDays ?? ""}"></label></div>
    <label>Notes <textarea name="notes" rows="2" placeholder="Benefits, remote policy, visa support">${o?.notes ?? ""}</textarea></label>
    <button>${o ? "Save the offer" : "Record the offer"}</button>
    <p class="muted small">Amounts are yearly, in the offer's currency. Recording an offer moves the job to Offer.</p>
  </form>`;
}

function askedForm(ctx: PageContext, i: Interview): Raw | string {
  if (i.outcome === "cancelled" || (i.at > localStamp(new Date()) && !i.asked.length)) return "";
  return html`<details><summary class="small">${i.asked.length ? `Questions they asked (${i.asked.length})` : "Write down what they asked"}</summary>
    <form method="post" action="/job/${i.jobId}/interviews/${i.id}" class="stack">${csrfField(ctx)}<input type="hidden" name="action" value="questions">
      <label>One question a line <textarea name="asked" rows="${Math.min(12, Math.max(4, i.asked.length + 1))}">${i.asked.join("\n")}</textarea></label>
      <div><button class="small">Save questions</button></div></form></details>`;
}

/** Links to the stories that could answer a question. */
function answerWith(question: string, stories: Story[]): Raw | string {
  const fit = storiesForQuestion(question, stories);
  return fit.length ? html`<div class="muted">Story: ${fit.map((s, i) => html`${i ? " · " : ""}<a href="/materials#story-${s.id}">${s.title}</a>`)}</div>` : "";
}

function askedList(title: string, items: AskedQuestion[], stories: Story[]): Raw | string {
  if (!items.length) return "";
  return html`<p class="small"><b>${title}</b></p><ul class="small">${items.map((q) => html`<li>${q.question} <span class="muted">· ${q.times > 1 ? `${q.times} times, last ` : ""}${q.last.company}, ${dayText(q.last.at)}</span>${answerWith(q.question, stories)}</li>`)}</ul>`;
}

/** Which of the user's stories bear on this posting, and what it stresses that none shows. */
function storiesBlock(d: JobData): Raw | string {
  if (!d.stories.length) {
    return d.interviews.length ? html`<p class="muted small">Keep a few <a href="/materials#stories">interview stories</a> and the ones that fit this posting are listed here.</p>` : "";
  }
  const { matches, uncoveredSkills, uncoveredThemes } = d.jobStories;
  const uncovered = [...uncoveredSkills, ...uncoveredThemes.map((t) => THEMES[t].label.toLowerCase())];
  return html`<details id="stories"><summary class="small">Stories to tell (${matches.length})</summary>
    ${matches.length
      ? html`<ul class="small">${matches.slice(0, 5).map((m) => html`<li><a href="/materials#story-${m.story.id}">${m.story.title}</a> <span class="muted">· ${[...m.skills, ...m.themes.map((t) => THEMES[t].label.toLowerCase())].join(", ")}</span></li>`)}</ul>`
      : html`<p class="muted small">None of your stories shows a skill or theme read from this posting.</p>`}
    ${uncovered.length ? html`<p class="muted small">No story yet for: ${uncovered.join(", ")}.</p>` : ""}</details>`;
}

function askedBlock(d: JobData): Raw | string {
  const { here, sameKind, kind } = d.asked;
  if (!here.length && !sameKind.length) return "";
  return html`<details id="asked"><summary class="small">Asked in earlier interviews (${here.length + sameKind.length})</summary>
    ${askedList(`At ${d.job.company}`, here, d.stories)}
    ${kind ? askedList(`In other ${INTERVIEW_KINDS[kind].toLowerCase()} rounds`, sameKind, d.stories) : ""}</details>`;
}

export interface Schedule {
  options: AvailabilityOptions;
  /** The times to paste into a reply; empty when every day listed is full. */
  text: string;
  /** The user changed the options, so the block opens. */
  asked: boolean;
  clashes: Map<number, UpcomingInterview[]>;
  /** Preselected in the add form, when an email named a zone. */
  zone?: Zone | undefined;
}

/** The zones other than the computer's, after a first choice that stands for it. */
function zoneSelect(name: string, selected: Zone | undefined): Raw {
  const own = localZone();
  return html`<select name="${name}" aria-label="Time zone"><option value="">This computer's</option>${Object.entries(ZONES).filter(([id]) => id !== own).map(([id, l]) => html`<option value="${id}" ${raw(id === selected ? "selected" : "")}>${l}</option>`)}</select>`;
}

const kindSelect = (selected: string, assessment = true): Raw =>
  html`<select name="kind" aria-label="Kind">${Object.entries(INTERVIEW_KINDS).filter(([v]) => assessment || v !== "assessment").map(([v, l]) => html`<option value="${v}" ${raw(v === selected ? "selected" : "")}>${l}</option>`)}</select>`;

function availabilityBlock(jobId: number, s: Schedule): Raw {
  const o = s.options;
  return html`<details id="availability" ${raw(s.asked ? "open" : "")}><summary class="small">Times you can offer</summary>
    <form method="get" action="/job/${jobId}#availability" class="stack">
      <div class="row"><label>Working days <input type="number" name="days" value="${o.days}" min="1" max="15" class="narrow"></label><label>From <input type="time" name="from" value="${clockValue(o.from)}"></label><label>To <input type="time" name="to" value="${clockValue(o.to)}"></label><label>At least (minutes) <input type="number" name="minutes" value="${o.minutes}" min="15" max="480" class="narrow"></label><label>Write them in ${zoneSelect("tz", o.zone)}</label><button class="small">Update</button></div>
    </form>
    ${s.text ? html`<textarea readonly rows="${s.text.split("\n").length + 1}" aria-label="Times you can offer">${s.text}</textarea>` : html`<p class="muted small">No gap that long on those days.</p>`}
    <p class="muted small">${o.zone ? "From and To are your own clock. " : ""}From tomorrow, weekends and US holidays left out, around the interviews recorded here with ${BUFFER_MINUTES} minutes to spare on each side. Your other calendar is not known, so read it before sending.</p>
  </details>`;
}

/** A round's fields, filled in from `i` in the zone its time was given in. */
function roundFields(i: Interview | undefined, zone: Zone | undefined): Raw {
  const at = i ? (zone ? convertStamp(i.at, undefined, zone) : i.at) : "";
  return html`<div class="row"><label>Date <input type="date" name="date" value="${at.slice(0, 10)}" required></label><label>Time <input type="time" name="time" value="${at.slice(11)}" required></label><label>Minutes <input type="number" name="minutes" value="${i?.minutes ?? 45}" min="5" max="600" class="narrow"></label><label>Time zone ${zoneSelect("zone", zone)}</label></div>
        <label>Kind ${kindSelect(i?.kind ?? "screen")}</label>
        <label>With <input name="with" maxlength="200" placeholder="Names and roles" value="${i?.withWhom ?? ""}"></label>
        <label>Where <input name="location" maxlength="500" placeholder="Video link, phone or address" value="${i?.location ?? ""}"></label>
        <label>Prep notes <textarea name="notes" rows="3">${i?.notes ?? ""}</textarea></label>`;
}

function changeForm(ctx: PageContext, i: Interview): Raw {
  return html`<details><summary class="small">Change the time or details</summary>
    <form method="post" action="/job/${i.jobId}/interviews/${i.id}" class="stack">${csrfField(ctx)}<input type="hidden" name="action" value="change">
        ${roundFields(i, isZone(i.zone) ? i.zone : undefined)}
      <div><button class="small">Save changes</button></div></form></details>`;
}

export function interviewsSection(ctx: PageContext, d: JobData): Raw {
  const j = d.job;
  const place = (loc: string) => (/^https?:\/\//i.test(loc) ? html`<a href="${safeUrl(loc)}" target="_blank" rel="noopener noreferrer">join link</a>` : loc);
  return html`<h3 id="interviews">Interviews${d.interviews.length ? html` <span class="count">${d.interviews.length}</span>` : ""}</h3>
    ${d.interviews.length
      ? html`<ul class="people">${d.interviews.map(
          (i) => html`<li><b>${whenLabel(i)}</b> · ${INTERVIEW_KINDS[i.kind]} <span class="muted">(${i.minutes} min)</span>${i.withWhom ? html` · ${i.withWhom}` : ""}${i.location ? html` · ${place(i.location)}` : ""}
            ${theirTime(i) ? html`<div class="muted small">Their time: ${theirTime(i)}</div>` : ""}
            ${i.notes ? html`<div class="muted small">${i.notes}</div>` : ""}
            ${(d.schedule.clashes.get(i.id) ?? []).map((o) => html`<div class="warn small">Overlaps with <a href="/job/${o.jobId}#interviews">${o.title}</a> at ${o.company}, ${interviewWhen(o.at)}.</div>`)}
            <form method="post" action="/job/${j.id}/interviews/${i.id}" class="inline">${csrfField(ctx)}
              <select name="outcome" aria-label="Outcome" data-autosubmit><option value="">Outcome pending</option>${Object.entries(INTERVIEW_OUTCOMES).map(([v, l]) => html`<option value="${v}" ${raw(i.outcome === v ? "selected" : "")}>${l}</option>`)}</select>
              <noscript><button class="small">Save</button></noscript></form>
            <form method="post" action="/job/${j.id}/interviews/${i.id}" class="inline">${csrfField(ctx)}<input type="hidden" name="action" value="remove"><button class="small ghost">Remove</button></form>
            ${changeForm(ctx, i)}
            ${askedForm(ctx, i)}</li>`,
        )}</ul>`
      : ""}
    ${availabilityBlock(j.id, d.schedule)}
    ${askedBlock(d)}
    ${storiesBlock(d)}
    <p><a class="button" href="/practice?job=${j.id}">Practise questions for it</a></p>
    <details id="add-interview" ${raw(d.schedule.zone || (j.stage === "interviewing" && !d.interviews.length) ? "open" : "")}><summary class="small">Add an interview</summary>
      <form method="post" action="/job/${j.id}/interviews" class="stack">${csrfField(ctx)}
        ${roundFields(undefined, d.schedule.zone)}
        <button>Add interview</button>
        <p class="muted small">The date and time are read in the time zone picked and shown in yours; for an online assessment, enter when it is due. A screen or assessment moves the job to Screening, any other round to Interviewing; it never moves a job backwards.</p>
      </form>
    </details>`;
}

const CHECK_LABELS = { stop: "Stop", warn: "Check", tip: "Tip" } as const;
const CHECK_BADGES = { stop: "bad", warn: "", tip: "accent" } as const;

export const checkList = (checks: Check[]): Raw =>
  html`<ul class="reqs">${checks.map((c) => html`<li class="small"><span class="badge ${CHECK_BADGES[c.level]}">${CHECK_LABELS[c.level]}</span> ${c.text}</li>`)}</ul>`;

export function checksSection(d: JobData): Raw | string {
  if (wasSent(d.application) || !d.checks.length) return "";
  return html`<h3>Before you apply</h3>
    ${checkList(d.checks)}`;
}

const CHANGE_LINES = 15;

function changeList(title: string, lines: string[]): Raw | string {
  if (!lines.length) return "";
  return html`<h3>${title} <span class="count">${lines.length}</span></h3>
    <ul class="quotes">${lines.slice(0, CHANGE_LINES).map((l) => html`<li>${l}</li>`)}</ul>
    ${lines.length > CHANGE_LINES ? html`<p class="muted small">${lines.length - CHANGE_LINES} more; compare with the kept text below.</p>` : ""}`;
}

const seenForm = (ctx: PageContext, jobId: number, signature: string, back?: string) =>
  html`<form method="post" action="/job/${jobId}/posting-seen" class="inline">${csrfField(ctx)}<input type="hidden" name="signature" value="${signature}">${back ? html`<input type="hidden" name="back" value="${back}">` : ""}<button class="small ghost">Seen</button></form>`;

export function changesPanel(ctx: PageContext, jobId: number, c: PostingChanges | undefined, kept: string | undefined): Raw | string {
  if (!c) return "";
  const on = dayText(c.takenAt);
  return html`<section class="panel" id="changed">
    <h2>Changed since you applied ${c.seen ? "" : seenForm(ctx, jobId, c.signature)}</h2>
    <p class="muted small">Compared with the text kept on ${on}. Claude drafts use the current text.</p>
    ${c.facts.length ? html`<ul class="reqs">${c.facts.map((f) => html`<li class="small">${f}</li>`)}</ul>` : ""}
    ${c.repost ? html`<p class="small">The role was <a href="/job/${c.repost.jobId}">listed again</a> on ${dayText(c.repost.firstSeen)}.</p>` : ""}
    ${changeList("Added", c.added)}
    ${changeList("Removed", c.removed)}
    ${kept && (c.added.length || c.removed.length) ? html`<details><summary class="small">The description as it was on ${on}</summary><div class="desc">${kept}</div></details>` : ""}
  </section>`;
}

export function historySection(d: JobData): Raw | string {
  const h = d.history;
  if (!h.rows.length) return "";
  return html`<h3>Your history with this company <span class="count">${h.rows.length}</span></h3>
    ${wasSent(d.application) ? h.notes.map((n) => html`<p class="small warn">${n}</p>`) : ""}
    <ul class="related">${h.rows.map(
      (r) => html`<li><a href="/job/${r.jobId}">${r.title}</a> ${stageBadge(r.stage)} <span class="muted small">${r.appliedAt ? `applied ${dayText(r.appliedAt)}` : ""}${r.closed ? `${r.appliedAt ? " · " : ""}posting closed` : ""}</span></li>`,
    )}</ul>`;
}

/** Someone offered to refer people for this job: a message to copy, and saying it was sent. */
export function referrerPart(ctx: PageContext, d: JobData): Raw | string {
  const o = d.referrer;
  const j = d.job;
  if (!o) return "";
  const asked = d.events.some((e) => e.note === referralAskNote(o.name));
  return html`<h3 id="referrer">${o.url ? html`<a href="${safeUrl(o.url)}" target="_blank" rel="noopener noreferrer">${o.name}</a>` : o.name} offered a referral</h3>
    <p class="muted small">${asked ? "You wrote to them. Give it a few days before you apply, unless the posting closes sooner." : "Check that they work there, fill in the bracket, and send it yourself. Nobody honest charges for a referral."}</p>
    ${asked ? "" : html`<div class="copy"><pre>${offerReply(o, j, d.senderName)}</pre><button type="button" class="small" data-copy>Copy</button></div>`}
    <div class="acts">${asked ? "" : html`<form method="post" action="/job/${j.id}/referral" class="inline">${csrfField(ctx)}<input type="hidden" name="offer" value="1"><button class="small">I wrote to them</button></form>`}<form method="post" action="/job/${j.id}/referrer" class="inline">${csrfField(ctx)}<button class="small ghost">Remove</button></form></div>`;
}

export function peopleSection(ctx: PageContext, d: JobData): Raw | string {
  const j = d.job;
  if (!d.contactTotal) return html`<h3>People you know here</h3><p class="muted small">${ctx.people ? html`<a href="/people/#data">Bring your LinkedIn data into People</a>` : html`Import your contacts on <a href="/companies#contacts">Companies</a>`} to see who you know at each employer.</p>`;
  if (!d.contacts.length) return "";
  return html`<h3>People you know here <span class="count">${d.contacts.length}</span></h3>
    <p class="muted small">${referralAdvice(d.application, d.events.some((e) => isReferralAsk(e.note)))}</p>
    <ul class="people">${d.contacts.slice(0, 20).map(
      (c) => html`<li>${c.url ? html`<a href="${safeUrl(c.url)}" target="_blank" rel="noopener noreferrer">${c.name}</a>` : c.name}${c.title ? html` <span class="muted">· ${c.title}</span>` : ""}${c.tier || (c.strength !== null && c.strength >= 40) ? html` <span class="badge ${c.strength !== null && c.strength >= 40 ? "good" : ""}" title="${c.strength !== null ? `Recorded activity ${c.strength} of 100` : "From your networking tool"}">${c.tier ?? "Warm"}</span>` : ""}${c.alumni ? html` <span class="badge">Alumni</span>` : ""}${c.referral ? html` <span class="badge accent">Referral: ${c.referral}</span>` : ""}${c.lastContact ? html` <span class="muted small">· last talked ${c.lastContact}</span>` : ""}
        ${ctx.people
          ? html`<div class="acts"><a class="button small" href="${peopleDraftLink(c, j)}">Write to ${firstName(c.name)}</a>${iAskedForm(ctx, j.id, c)}</div>`
          : html`<details><summary class="small">Referral note</summary>
          <textarea readonly rows="8" aria-label="Referral note">${referralNote(c, j, d.senderName)}</textarea>
          ${iAskedForm(ctx, j.id, c)}
        </details>`}</li>`,
    )}</ul>`;
}

const firstName = (name: string): string => name.split(/\s+/)[0] ?? name;
const iAskedForm = (ctx: PageContext, jobId: number, c: { id: number; name: string }): Raw =>
  html`<form method="post" action="/job/${jobId}/referral" class="inline">${csrfField(ctx)}<input type="hidden" name="contact" value="${c.id}"><button class="small ghost">I asked ${firstName(c.name)}</button></form>`;

export interface KitData {
  aiEnabled: boolean;
  hasResume: boolean;
  /** The master resume has bullet points to tailor. */
  canTailor: boolean;
  /** Which files of this job's tailored resume exist. */
  tailorFiles: { pdf: boolean; source: boolean };
  outputs: Partial<Record<KitKind, StoredKit>>;
  /** Kinds whose stored draft was made from different inputs than the current ones. */
  stale: KitKind[];
  coverage: { item: string; must: boolean; covered: boolean }[];
  /** Posting skills against the resume that would be sent; null without a resume. */
  keywords: (KeywordCheck & { tailored: boolean }) | null;
  /** The user keeps a cover letter of their own for drafts to follow. */
  ownLetter: boolean;
  /** Sentences of the cover note an earlier one to another employer already used. */
  reused: { sentence: string; company: string }[];
  sent: SentRecord[];
  /** Names of saved resume versions, for tagging what was sent. */
  versions: string[];
  /** Interviews that have happened (not cancelled), for the thank-you note. */
  pastInterviews: Interview[];
}

export const SENT_KINDS = ["resume", "cover note", "answers", "other"] as const;

function kitButton(ctx: PageContext, jobId: number, kind: KitKind, label: string, enabled: boolean): Raw {
  return html`<form method="post" action="/job/${jobId}/kit/${kind}" class="inline">${csrfField(ctx)}<button ${raw(enabled ? "" : "disabled")}>${label}</button></form>`;
}

function sentForm(ctx: PageContext, jobId: number, kind: (typeof SENT_KINDS)[number], content: string, applied: boolean, versions: string[]): Raw {
  return html`<form method="post" action="/job/${jobId}/sent" class="stack">${csrfField(ctx)}<input type="hidden" name="kind" value="${kind}">
    <label>Edit before sending <textarea name="content" rows="${Math.min(16, Math.max(4, content.split("\n").length + 1))}">${content}</textarea></label>
    <div class="row">${versions.length ? html`<label>Resume version <select name="version"><option value="">not recorded</option>${versions.map((v) => html`<option>${v}</option>`)}</select></label>` : ""}${applied ? "" : html`<label class="check"><input type="checkbox" name="markApplied"> Also mark as applied</label>`}<button>Record as sent</button></div>
  </form>`;
}

const madeWith = (o: StoredKit | undefined, stale: boolean, inputs = "your resume, answer bank or the posting") =>
  o ? html`<span class="muted small">Drafted ${clockText(o.createdAt)} with ${o.model}${stale ? html` · <b>${inputs} changed since</b>` : ""}</span>` : "";

/** On the job page: answer what this form asked once, and the filler and drafts have it. */
const FIELD_STATES: Record<ReadField["state"], [title: string, cls: string]> = {
  ready: ["Filled from your details", "good"],
  saved: ["Filled from your saved answers", "good"],
  detail: ["Missing from your details", "bad"],
  answer: ["Yours to answer", "bad"],
  form: ["Do these on the form itself", ""],
};

/** What the form asks, in the order things need doing, and the button that reads it. */
export function formPanel(ctx: PageContext, jobId: number, f: FormView): Raw | string {
  if (!f.readable && !f.fields) return "";
  const read = (label: string, cls = "") => html`<form method="post" action="/job/${jobId}/form" class="inline">${csrfField(ctx)}<button class="${cls}">${label}</button></form>`;
  if (!f.fields)
    return html`<div id="form"><h3>What the form asks</h3><p class="s">This job's board publishes its application form, so you can see the questions before you open it.</p>${read("Read the form's questions")}</div>`;
  const group = (state: ReadField["state"]) => {
    const list = f.fields!.filter((x) => x.state === state);
    if (!list.length) return "";
    const [title, cls] = FIELD_STATES[state];
    return html`<li><span class="badge ${cls}">${list.length}</span> <b>${title}</b>${state === "detail" ? html` <a class="small" href="/profile#contact">Add them</a>` : ""}
      <details><summary class="small">Show ${list.length === 1 ? "it" : "them"}</summary><ul class="quotes">${list.map((x) => html`<li>${x.label}${x.required ? "" : html` <span class="muted small">(optional)</span>`}${x.value ? html`: <b>${x.value}</b>` : x.options.length > 1 ? html` <span class="muted small">Choices: ${x.options.slice(0, 6).join(", ")}${x.options.length > 6 ? ", …" : ""}</span>` : ""}</li>`)}</ul></details></li>`;
  };
  return html`<div id="form"><h3>What the form asks <span class="count">${f.fields.length}</span></h3>
    ${f.fields.length ? html`<ul class="reqs">${(["detail", "answer", "ready", "saved", "form"] as const).map(group)}</ul>` : html`<p class="s">The board lists no questions for this job.</p>`}
    ${f.voluntary ? html`<p class="muted small">It also has ${f.voluntary} voluntary question${f.voluntary === 1 ? "" : "s"} about you, which are always left to you.</p>` : ""}
    <p class="muted small">Read ${f.readAt ? dayText(f.readAt) : ""}. "Filled" means the browser extension can put it in for you to check.</p><div class="row">${read("Read again", "small")}</div></div>`;
}

function jobQuestions(ctx: PageContext, jobId: number, asked: FormQuestion[], form: FormView): Raw | string {
  if (!asked.length) return "";
  const choices = new Map((form.fields ?? []).filter((x) => x.options.length > 1).map((x) => [x.label.replace(/\s*\*$/, ""), x.options]));
  return html`<div id="asked-here"><p class="small">Its form asked ${asked.length === 1 ? "a question" : `${asked.length} questions`} with no saved answer:</p>
  ${asked.map((q) => html`<form method="post" action="/materials/answer" class="stack bank">${csrfField(ctx)}<input type="hidden" name="question" value="${q.question}"><input type="hidden" name="key" value="${q.key}"><input type="hidden" name="job" value="${jobId}">
    <label>${q.question}<textarea name="answer" rows="2" maxlength="5000" required></textarea></label>
    ${choices.has(q.question) ? html`<p class="muted small">The form's choices: ${choices.get(q.question)!.slice(0, 12).join(", ")}</p>` : ""}
    <div class="row"><button class="small">Add to answer bank</button><button class="link" formaction="/materials/question" formnovalidate>Not this one</button></div></form>`)}</div>`;
}

export interface KitParts {
  intro: Raw | string;
  requirements: Raw;
  resume: Raw;
  cover: Raw;
  questions: Raw;
  prep: Raw;
  sent: Raw;
}

/** The application kit, in the parts the steps of applying show. */
export function kitParts(ctx: PageContext, jobId: number, k: KitData, applied: boolean, asked: FormQuestion[], tips: string[], form: FormView): KitParts {
  const can = k.aiEnabled;
  const canDraft = can && k.hasResume;
  const req = k.outputs.requirements?.output as Requirements | undefined;
  const tailor = k.outputs.tailor?.output as TailorDraft | undefined;
  const cover = k.outputs.cover?.output as CoverDraft | undefined;
  const answers = k.outputs.answers?.output as AnswersDraft | undefined;
  const isStale = (kind: KitKind) => k.stale.includes(kind);
  // The last draft's questions, then whatever the form asked that is not among them.
  const drafted = answers?.answers.map((a) => a.question) ?? [];
  const toDraft = [...drafted, ...asked.map((q) => q.question).filter((q) => !drafted.includes(q))];
  return {
    intro: !can
    ? html`<p class="muted small">Claude drafts are off. Turn them on under <a href="/materials">Settings, Resume and answers</a>; they run through Claude Code on this computer with your Claude subscription.</p>`
    : !k.hasResume
      ? html`<p class="muted small">Add your master resume under <a href="/materials">Settings, Resume and answers</a> to tailor it, draft a cover note and answers. Every claim is checked against it.</p>`
      : "",
    requirements: html`<h3>What it asks for ${kitButton(ctx, jobId, "requirements", req ? "Read again" : "Read requirements", can)}</h3>
  ${req
    ? html`${madeWith(k.outputs.requirements, isStale("requirements"))}
      <p>${req.summary}</p>
      <details><summary class="small">Everything it asks for (${req.mustHave.length} required, ${req.niceToHave.length} preferred)</summary>
        <ul class="quotes">${req.mustHave.map((x) => html`<li>${x}</li>`)}${req.niceToHave.map((x) => html`<li>${x} <span class="small">(preferred)</span></li>`)}</ul></details>
      <ul class="reqs">${k.coverage.map((c) => html`<li><span class="badge ${c.covered ? "good" : "bad"}">${c.covered ? "have" : "gap"}</span> ${c.item}${c.must ? "" : html` <span class="muted small">(nice to have)</span>`}</li>`)}</ul>
      <p class="muted small">${[
        req.minYears !== null ? `${req.minYears}+ years` : "",
        req.degree ?? "",
        `sponsorship: ${req.sponsorship}`,
        req.clearance ? "clearance required" : "",
        req.travel ? `travel ${req.travel}` : "",
        req.onCall ? "on-call" : "",
      ].filter(Boolean).join(" · ")}</p>
      <p class="muted small">"have" means a profile skill or your resume mentions it.${(req.mustSkills ?? []).length + (req.niceSkills ?? []).length ? " The fit score's skills part uses this list." : " Read again to get the skill list the fit score uses."}</p>`
    : html`<p class="muted small">Splits the posting into must-haves and nice-to-haves and marks which ones you already cover.</p>`}`,
    resume: html`<h3>Tailored resume ${kitButton(ctx, jobId, "tailor", tailor ? "Tailor again" : "Tailor my resume", canDraft && k.canTailor)}</h3>
  ${keywordLines(k.keywords)}
  ${tailor
    ? tailoredSection(ctx, jobId, k, tailor, isStale("tailor"), applied)
    : html`<p class="muted small">${k.hasResume && !k.canTailor ? "No bullet points were found in your master resume, so there is nothing to tailor." : "Reorders and rewords your master resume's bullets toward this job and puts its skills first. A rewording is used only if it adds no number, skill or tool its bullet lacks and makes your part no bigger; gaps stay gaps. LaTeX resumes come back as a PDF in your own template."}</p>`}`,
    cover: html`<h3>Cover note ${kitButton(ctx, jobId, "cover", cover ? "Draft again" : "Draft cover note", canDraft)}</h3>
  ${tips.map((t) => html`<p class="small">${t}</p>`)}
  ${cover
    ? html`${madeWith(k.outputs.cover, isStale("cover"), "your resume, letter, answer bank or the posting")}
      ${cover.problems.map((p) => html`<p class="small warn">${p}</p>`)}
      ${k.reused.length ? html`<details><summary class="small">${k.reused.length === 1 ? "One sentence is" : `${k.reused.length} sentences are`} the same as in a note you sent before</summary><ul class="small">${k.reused.map((r) => html`<li>${r.sentence} <span class="muted">Sent to ${r.company}</span></li>`)}</ul></details>` : ""}
      ${sentForm(ctx, jobId, "cover note", cover.text, applied, k.versions)}
      <details><summary class="small">Claims and their sources (${cover.claims.filter((c) => c.ok).length}/${cover.claims.length} verified)</summary>
        <ul class="claims">${cover.claims.map((c) => html`<li class="${c.ok ? "" : "unverified"}">${c.text}<div class="muted small">${c.ok ? "" : html`<b>${c.problems.join("; ")}</b> `}“${c.evidence}”</div></li>`)}</ul></details>`
    : k.ownLetter
      ? ""
      : html`<p class="muted small">Have a letter you like? <a href="/materials#letter">Keep it in Settings</a> and drafts follow its voice.</p>`}`,
    questions: html`<h3>Application questions</h3>
  ${formPanel(ctx, jobId, form)}
  ${jobQuestions(ctx, jobId, asked, form)}
  <form method="post" action="/job/${jobId}/kit/answers" class="stack">${csrfField(ctx)}
    <label>Paste the form's questions, one per line <textarea name="questions" rows="4">${toDraft.join("\n")}</textarea></label>
    <button ${raw(canDraft ? "" : "disabled")}>Draft answers</button>
  </form>
  ${answers
    ? html`${madeWith(k.outputs.answers, false)}
      <ul class="claims">${answers.answers.map((a) => html`<li class="${a.ok ? "" : "unverified"}"><b>${a.question}</b><div>${a.answer || html`<span class="muted">Answer this one yourself.</span>`}</div>
        ${a.answer ? html`<div class="muted small">${a.ok ? `From your ${a.basis}` : html`<b>Not verified:</b> ${a.problems.join("; ")}`}: “${a.evidence}”</div>` : ""}</li>`)}</ul>
      ${sentForm(ctx, jobId, "answers", answers.answers.map((a) => `${a.question}\n${a.answer}`).join("\n\n"), applied, k.versions)}`
    : html`<p class="muted small">Answers come from your answer bank first, then your resume. Salary, demographic and criminal-history questions are always left to you.</p>`}`,
    prep: prepSection(ctx, jobId, k, canDraft),
    sent: html`<h3>What was sent</h3>
  ${k.sent.length
    ? html`<ul class="sent">${k.sent.map((s) => html`<li><details><summary><b>${s.kind}</b>${s.version ? html` · ${s.version}` : ""} <span class="muted small">${clockText(s.createdAt)} · ${s.contentHash.slice(0, 10)}</span></summary><pre class="sentbody">${s.content}</pre></details></li>`)}</ul>`
    : html`<p class="muted small">Nothing recorded yet. Records are permanent, so you can see later exactly what each company received.</p>`}
  <details><summary class="small">Record something else</summary>${sentForm(ctx, jobId, "other", "", applied, k.versions)}</details>`,
  };
}

function keywordLines(k: KitData["keywords"]): Raw | string {
  if (!k?.named) return "";
  const said = k.named - k.missing.length - k.reworded.length;
  return html`<p class="small">Of the ${k.named} skill${k.named === 1 ? "" : "s"} of yours this posting names, your ${k.tailored ? "tailored" : "master"} resume says <b>${said}</b> in the posting's words.</p>
    ${k.missing.length ? html`<p class="small">${k.missing.map((m) => html`<span class="badge bad">not said</span> ${m} `)}<span class="muted">Add to your master resume what is true.</span></p>` : ""}
    ${k.reworded.length ? html`<p class="small muted">Worded differently: ${k.reworded.map((r, i) => html`${i ? "; " : ""}the posting says “${r.posting}”, your resume says “${r.resume}”`)}.</p>` : ""}`;
}

function tailoredSection(ctx: PageContext, jobId: number, k: KitData, t: TailorDraft, stale: boolean, applied: boolean): Raw {
  const must = k.coverage.filter((c) => c.must);
  const nice = k.coverage.filter((c) => !c.must);
  const have = must.filter((c) => c.covered).length;
  const pct = must.length ? (have / must.length) * 100 : 0;
  const pdf = t.pdf;
  const changed = t.groups.flatMap((g) => g.lines).filter((l) => l.text !== l.original || !l.ok);
  const fileLabel = t.format === "tex" ? "Download .tex" : "Download .md";
  return html`${madeWith(k.outputs.tailor, stale)}
    ${must.length
      ? html`<div class="cover"><span class="bar" title="${have} of ${must.length} must-haves"><i style="width:${pct.toFixed(0)}%;background:var(--good)"></i><i style="width:${(100 - pct).toFixed(0)}%;background:var(--bad)"></i></span>
        <span class="small">Covers <b>${have} of ${must.length}</b> must-haves${nice.length ? ` · ${nice.filter((c) => c.covered).length} of ${nice.length} nice-to-haves` : ""}</span></div>`
      : ""}
    ${t.gaps.length ? html`<p class="small">${t.gaps.map((g) => html`<span class="badge bad">gap</span> ${g} `)}<span class="muted">Left as is; nothing was stretched.</span></p>` : ""}
    <div class="acts">
      ${k.tailorFiles.pdf ? html`<a class="button primary" href="/job/${jobId}/tailored/pdf">Download PDF</a>` : ""}
      ${k.tailorFiles.source ? html`<a class="button" href="/job/${jobId}/tailored/source">${fileLabel}</a>` : ""}
      <form method="post" action="/job/${jobId}/tailored/version" class="inline-form">${csrfField(ctx)}<button>Save as resume version</button></form>
      ${pdf
        ? pdf.error
          ? html`<span class="small warn">PDF: ${pdf.error}</span>`
          : html`<span class="muted small">${pdf.pages} page${pdf.pages === 1 ? "" : "s"} · compiled on this computer with your LaTeX template</span>`
        : ""}
    </div>
    <div class="paper">
      ${t.groups.map((g) => html`${g.heading ? html`<div class="ph">${g.heading}</div>` : ""}<ul>${g.lines.map((l) => html`<li>${marked(l)}${tags(l)}</li>`)}</ul>`)}
      ${t.skillsFirst.length ? html`<div class="ph">Skills</div><p><b>${t.skillsFirst.join(", ")}</b> moved to the front of your skill lists <span class="chg mv">posting's skills first</span></p>` : ""}
      <p class="pnote">Only the bullets and skill order change; the rest of your resume is copied as is.</p>
    </div>
    ${t.left.length ? html`<p class="small"><b>Left out:</b> ${t.left.map((l, i) => html`${i ? "; " : ""}${l.text} <span class="muted">(${l.reason})</span>`)}</p>` : ""}
    ${changed.length
      ? html`<details><summary class="small">Changes and their sources (${changed.filter((l) => l.ok).length}/${changed.length} used)</summary>
        <ul class="claims">${changed.map((l) => html`<li class="${l.ok ? "" : "unverified"}">${l.ok ? l.text : l.proposed}
          <div class="muted small">${l.ok ? "From your resume" : html`<b>Kept your wording</b> because it ${l.problems.join("; ")}`}: “${l.original}”${l.requirement ? ` · for ${l.requirement}` : ""}</div></li>`)}</ul></details>`
      : ""}
    ${t.text ? sentForm(ctx, jobId, "resume", t.text, applied, k.versions) : ""}`;
}

/** A tailored bullet with the words it adds over the original highlighted. */
function marked(l: TailorLine): Raw {
  if (!l.added.length) return html`${l.text}`;
  const set = new Set(l.added);
  return html`${l.text.split(/(\s+)/).map((w) => {
    const core = w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9+#]+$/g, "");
    return set.has(core) ? html`<span class="ins">${w}</span>` : w;
  })}`;
}

function tags(l: TailorLine): Raw {
  const out: Raw[] = [];
  if (l.text !== l.original) out.push(html`<span class="chg rw">reworded</span>`);
  if (l.moved) out.push(html`<span class="chg mv">moved up</span>`);
  if (!out.length) out.push(html`<span class="chg kp">same</span>`);
  return html`${out}`;
}

export function prepSection(ctx: PageContext, jobId: number, k: KitData, canDraft: boolean): Raw {
  const prep = k.outputs.prep?.output as PrepBrief | undefined;
  const thanks = k.outputs.thanks?.output as ThanksDraft | undefined;
  const thanksFor = thanks ? k.pastInterviews.find((i) => i.id === thanks.interviewId) : undefined;
  return html`<h3 id="prep">Interview prep ${kitButton(ctx, jobId, "prep", prep ? "Draft again" : "Draft a prep brief", canDraft)}</h3>
  ${prep
    ? html`${madeWith(k.outputs.prep, k.stale.includes("prep"), "your resume, the posting, your stories or your recorded questions")}${prep.round ? html` <span class="badge">for the ${prep.round.toLowerCase()}</span>` : ""}
      ${prep.focus.length ? html`<p><b>They will probe:</b> ${prep.focus.join(" · ")}</p>` : ""}
      <details open><summary class="small">Likely questions (${prep.questions.length})</summary>
        <ul class="claims">${prep.questions.map((q) => html`<li>${q.question} <span class="badge">${q.kind}</span>
          <div class="muted small">${q.grounded ? html`From the posting: “${q.basis}”` : html`<b>Not found in the posting:</b> “${q.basis}”`}</div></li>`)}</ul></details>
      <details open><summary class="small">Your talking points (${prep.stories.filter((s) => s.ok).length}/${prep.stories.length} verified)</summary>
        <ul class="claims">${prep.stories.map((s) => html`<li class="${s.ok ? "" : "unverified"}">${s.text}
          <div class="muted small">${s.ok ? (s.from === "stories" ? "From your stories" : "From your resume") : html`<b>Not verified:</b> ${s.problems.join("; ")}`}: “${s.evidence}”${s.requirement ? ` · for ${s.requirement}` : ""}</div></li>`)}</ul></details>
      ${prep.gaps.length ? html`<details><summary class="small">Gaps and how to handle them honestly (${prep.gaps.length})</summary>
        <ul>${prep.gaps.map((g) => html`<li><b>${g.requirement}</b>: ${g.approach}</li>`)}</ul></details>` : ""}
      ${prep.askThem.length ? html`<details><summary class="small">Questions to ask them (${prep.askThem.length})</summary><ul>${prep.askThem.map((q) => html`<li>${q}</li>`)}</ul></details>` : ""}`
    : html`<p class="muted small">Likely questions tied to the posting, talking points from your resume and stories (each checked against them), honest answers for gaps and questions to ask, tuned to the next scheduled round.</p>`}
  <h3>Thank-you note</h3>
  ${k.pastInterviews.length
    ? html`<form method="post" action="/job/${jobId}/kit/thanks" class="inline">${csrfField(ctx)}
        <select name="interview" aria-label="Interview to thank them for">${k.pastInterviews.map((i) => html`<option value="${i.id}" ${raw(thanks?.interviewId === i.id ? "selected" : "")}>${interviewWhen(i.at)} · ${INTERVIEW_KINDS[i.kind]}</option>`)}</select>
        <button ${raw(canDraft ? "" : "disabled")}>${thanks ? "Draft again" : "Draft a thank-you note"}</button></form>
      ${thanks
        ? html`${madeWith(k.outputs.thanks, false)}${thanksFor ? html` <span class="muted small">for ${interviewWhen(thanksFor.at)}</span>` : ""}
          ${thanks.problems.map((p) => html`<p class="small warn">${p}</p>`)}
          <label>Copy, edit and send it yourself <textarea rows="${Math.min(14, thanks.text.split("\n").length + 3)}">${thanks.subject ? `Subject: ${thanks.subject}\n\n` : ""}${thanks.text}</textarea></label>`
        : html`<p class="muted small">Uses the prep notes you wrote on the interview (what you discussed) and only facts from your resume. The app never sends it.</p>`}`
    : html`<p class="muted small">After an interview added above has taken place, draft a short thank-you note here.</p>`}`;
}

export interface MaterialsData {
  /** Pairing token the browser extension sends with each request. */
  fillToken: string;
  appUrl: string;
  ai: AiConfig;
  resume: string;
  resumeSource: {
    /** The resume file read on every draft, or null when the text kept here is used. */
    file: string | null;
    found: boolean;
    format: "tex" | "text";
    groups: number;
    bullets: number;
    skillLists: number;
    /** What drafts see: the resume as plain text. */
    text: string;
    latexCommand: string;
    latex: boolean;
  };
  bank: AnswerBankEntry[];
  /** Questions forms asked that no saved answer matches. */
  asked: FormQuestion[];
  /** Common questions with no saved answer yet. */
  common: CommonQuestion[];
  askedDismissed: number;
  versions: ResumeVersion[];
  /** A cover letter the user wrote; empty when none is kept. */
  ownLetter: string;
  stories: Story[];
  starters: StoryStarter[];
  /** For naming the skills each story shows. */
  profile: Profile;
}

export const AI_MODELS = ["sonnet", "opus", "haiku"] as const;

function resumeSourceForm(ctx: PageContext, r: MaterialsData["resumeSource"]): Raw {
  return html`<form method="post" action="/materials/resume-source" class="stack src">${csrfField(ctx)}
    <label class="check"><input type="radio" name="source" value="text" ${raw(r.file ? "" : "checked")}> Text kept here</label>
    <label class="check"><input type="radio" name="source" value="file" ${raw(r.file ? "checked" : "")}> A resume file on this computer (.tex, .md or .txt), read fresh for every draft and never copied</label>
    <input name="file" aria-label="Path of the resume file" value="${r.file ?? ""}" placeholder="Full path, for example C:\\Users\\you\\resume\\resume.tex">
    <button>Save</button>
  </form>`;
}

function storyForm(ctx: PageContext, story: Story | undefined, start?: StoryStarter): Raw {
  const from = story ?? start;
  return html`<form method="post" action="/materials/story" class="stack bank">${csrfField(ctx)}${story ? html`<input type="hidden" name="id" value="${story.id}">` : ""}
    <input name="title" aria-label="Story name" value="${from?.title ?? ""}" placeholder="Short name, such as Cut training cost" maxlength="${STORY_TITLE_LIMIT}" required>
    <textarea name="body" aria-label="The story" rows="${from ? 7 : 5}" maxlength="${STORY_BODY_LIMIT}" placeholder="The situation, what you did, and what came of it" required>${from?.body ?? ""}</textarea>
    <fieldset><legend>What it shows</legend>${THEME_KEYS.map((k) => html`<label class="check"><input type="checkbox" name="theme" value="${k}" ${raw(from?.themes.includes(k) ? "checked" : "")}> ${THEMES[k].label}</label>`)}</fieldset>
    <div class="row"><button>${story ? "Save" : "Add story"}</button>${story ? html`<button name="delete" value="1" class="link" formnovalidate>Delete</button>` : ""}</div></form>`;
}

function storiesPanel(ctx: PageContext, d: MaterialsData): Raw {
  const missing = missingThemes(d.stories);
  return html`<section class="panel narrow" id="stories">
  <h2>Interview stories${d.stories.length ? html` <span class="count">${d.stories.length}</span>` : ""}</h2>
  <p class="muted small">Things you did, written once. A job's page lists the ones that fit its posting and the questions asked before, and a prep brief may quote them. <a href="/practice">Practise telling them</a>.</p>
  ${d.stories.map((s) => {
    const skills = storySkills(s, d.profile);
    return html`<details id="story-${s.id}"><summary><b>${s.title}</b> <span class="muted small">${[...s.themes.map((t) => THEMES[t].label.toLowerCase()), ...skills].join(", ")}</span></summary>
      ${/\d/.test(s.body) ? "" : html`<p class="muted small">No number in it yet. A result you can count is easier to remember.</p>`}
      ${storyForm(ctx, s)}</details>`;
  })}
  ${d.stories.length && missing.length ? html`<p class="muted small">No story yet for: ${missing.map((t) => THEMES[t].label.toLowerCase()).join(", ")}.</p>` : ""}
  ${d.starters.length && d.stories.length < MAX_STORIES ? html`<h3>Start from your resume</h3><p class="muted small">Lines of your resume no story tells yet. Open one, add the situation and what came of it, then save.</p>
  ${d.starters.map((s) => html`<details><summary>${s.title}…</summary>${storyForm(ctx, undefined, s)}</details>`)}` : ""}
  ${d.stories.length < MAX_STORIES ? html`<details><summary class="small">Add a story</summary>${storyForm(ctx, undefined)}</details>` : html`<p class="muted small">That is the most kept (${MAX_STORIES}).</p>`}
</section>`;
}

/** Under the answer bank: what forms asked that it could not answer. */
function askedQuestions(ctx: PageContext, d: MaterialsData): Raw | string {
  const restore = d.askedDismissed
    ? html`<form method="post" action="/materials/question" class="inline">${csrfField(ctx)}<input type="hidden" name="restore" value="1"><button class="small link">Show ${d.askedDismissed} turned down again</button></form>`
    : "";
  if (!d.asked.length) return restore;
  return html`<h3 id="asked">Asked by forms, no saved answer <span class="count">${d.asked.length}</span></h3>
  <p class="muted small">Questions the extension could not fill. An answer saved here fills them next time.</p>
  ${d.asked.map((q) => {
    const names = [...new Set(q.pages.map((p) => p.company).filter((c): c is string => !!c))];
    return html`<form method="post" action="/materials/answer" class="stack bank">${csrfField(ctx)}<input type="hidden" name="question" value="${q.question}"><input type="hidden" name="key" value="${q.key}">
      <label>${q.question}<textarea name="answer" rows="2" maxlength="5000" required></textarea></label>
      <p class="muted small">Asked on ${q.pages.length} application page${q.pages.length === 1 ? "" : "s"}${names.length ? ` (${names.slice(0, 4).join(", ")}${names.length > 4 ? ", …" : ""})` : ""}</p>
      <div class="row"><button>Add to answer bank</button><button class="link" formaction="/materials/question" formnovalidate>Not this one</button></div></form>`;
  })}
  ${restore}`;
}

export function materialsPage(ctx: PageContext, d: MaterialsData): string {
  const body = html`
<section class="panel narrow">
  <h2>Claude drafts</h2>
  <p class="small">Drafts run through Claude Code on this computer (<code>${d.ai.command}</code>) using your Claude subscription login; API keys in the environment are ignored, so nothing is billed per token. Each draft sends the posting, your master resume and your answer bank (a cover note also your own letter, a prep brief your interview stories) to Anthropic, and counts toward your plan's usage limits. Nothing is sent while this is off.</p>
  <form method="post" action="/materials/ai" class="stack">${csrfField(ctx)}
    <label class="check"><input type="checkbox" name="enabled" ${raw(d.ai.enabled ? "checked" : "")}> Use Claude for application-kit drafts</label>
    <label>Model <select name="model">${AI_MODELS.map((m) => html`<option ${raw(d.ai.model === m ? "selected" : "")}>${m}</option>`)}${(AI_MODELS as readonly string[]).includes(d.ai.model) ? "" : html`<option selected>${d.ai.model}</option>`}</select></label>
    <p class="muted small">Sonnet stretches a Pro plan's limits furthest; Opus writes better but uses more of them.</p>
    <button>Save</button>
  </form>
</section>
<section class="panel narrow" id="resume">
  <h2>Master resume</h2>
  <p class="muted small">Everything you might claim: roles, projects, numbers, skills. Tailored resumes and drafts may only use facts found here.</p>
  ${resumeSourceForm(ctx, d.resumeSource)}
  ${d.resumeSource.file
    ? html`<p class="small">${d.resumeSource.found ? html`<span class="badge good">read</span>` : html`<span class="badge bad">not found</span>`} ${d.resumeSource.bullets} bullets in ${d.resumeSource.groups} group${d.resumeSource.groups === 1 ? "" : "s"}${d.resumeSource.skillLists ? `, ${d.resumeSource.skillLists} skill list${d.resumeSource.skillLists === 1 ? "" : "s"}` : ""}</p>
      ${d.resumeSource.format === "tex"
        ? d.resumeSource.latex
          ? html`<p class="muted small">LaTeX: <code>${d.resumeSource.latexCommand}</code> found, so tailored resumes come back as a PDF in your template.</p>`
          : html`<p class="small warn">LaTeX: <code>${d.resumeSource.latexCommand}</code> did not run, so tailored resumes come back as .tex only. Install a LaTeX distribution or set <code>resume.latexCommand</code> in data/config.json.</p>`
        : ""}
      <details><summary class="small">What Claude sees (text read from the file)</summary><pre class="sentbody">${d.resumeSource.text}</pre></details>`
    : html`<form method="post" action="/materials/resume" class="stack">${csrfField(ctx)}
    <textarea name="resume" rows="22" aria-label="Your resume">${d.resume}</textarea>
    <button>Save resume</button>
  </form>`}
  <p class="muted small">Text kept here is saved to <code>data/resume.md</code>; tailored resumes are saved per job in <code>data/tailored/</code>. Both stay on this computer and out of Git, and a resume file is never changed.</p>
</section>
<section class="panel narrow">
  <h2>Resume versions</h2>
  <p class="muted small">Named copies of the resume you actually send (say "ML research" and "ML infra"). Pick the version when you record something as sent, and Progress shows which version gets responses. Drafts still use only the master resume.</p>
  ${d.versions.map(
    (v) => html`<details><summary><b>${v.name}</b> <span class="muted small">saved ${dayText(v.updatedAt)}</span></summary>
      <form method="post" action="/materials/version" class="stack bank">${csrfField(ctx)}<input type="hidden" name="id" value="${v.id}">
      <input name="name" aria-label="Version name" value="${v.name}" maxlength="60" required>
      <textarea name="content" rows="12" aria-label="Text of this version">${v.content}</textarea>
      <div class="row"><button>Save</button><button name="delete" value="1" class="link">Delete</button></div></form></details>`,
  )}
  <form method="post" action="/materials/version" class="stack bank">${csrfField(ctx)}
    <input name="name" aria-label="Version name" placeholder="Version name" maxlength="60" required>
    <textarea name="content" aria-label="Text of this version" rows="4" placeholder="Paste this version, or leave empty to start from the master resume"></textarea>
    <button>Add version</button>
  </form>
</section>
<section class="panel narrow" id="letter">
  <h2>Your own cover letter</h2>
  <p class="muted small">Optional. Paste one you wrote and like. Cover notes then keep its voice, order and length, and change only what the job needs. Write [Company] where the employer's name goes.</p>
  <form method="post" action="/materials/letter" class="stack">${csrfField(ctx)}
    <textarea name="letter" rows="${d.ownLetter ? 14 : 5}" maxlength="10000" aria-label="Your own cover letter">${d.ownLetter}</textarea>
    <div><button>Save letter</button></div>
  </form>
</section>
<section class="panel narrow" id="answers">
  <h2>Answer bank</h2>
  <p class="muted small">Your own answers to questions forms keep asking (why this field, work authorisation, notice period, relocation). Drafted answers quote these first.</p>
  ${d.bank.map(
    (b) => html`<form method="post" action="/materials/answer" class="stack bank">${csrfField(ctx)}<input type="hidden" name="id" value="${b.id}">
      <input name="question" aria-label="Question" value="${b.question}" maxlength="500" required>
      <textarea name="answer" rows="3" maxlength="5000" aria-label="Your answer">${b.answer}</textarea>
      <div class="row"><button>Save</button><button name="delete" value="1" class="link">Delete</button></div></form>`,
  )}
  <form method="post" action="/materials/answer" class="stack bank">${csrfField(ctx)}
    <input name="question" aria-label="Question" placeholder="Question" maxlength="500" required>
    <textarea name="answer" aria-label="Your answer" rows="3" placeholder="Your answer" maxlength="5000"></textarea>
    <button>Add to answer bank</button>
  </form>
  ${askedQuestions(ctx, d)}
  ${d.common.length
    ? html`<details id="common" ${raw(d.bank.length ? "" : "open")}><summary>Questions forms often ask (${d.common.length} without an answer)</summary>
    <p class="muted small">Answer the ones you like, in your own words. Each is used the next time a form asks it.</p>
    ${d.common.map((q) => html`<form method="post" action="/materials/answer" class="stack bank">${csrfField(ctx)}<input type="hidden" name="question" value="${q.question}">
      <label>${q.question}<textarea name="answer" rows="2" maxlength="5000" placeholder="${q.hint}" required></textarea></label>
      <div><button class="small">Add to answer bank</button></div></form>`)}</details>`
    : ""}
</section>
${storiesPanel(ctx, d)}
<section class="panel narrow">
  <h2>Browser extension</h2>
  <p class="small">Fills empty fields on Greenhouse, Lever and Ashby application pages from your profile's contact details, work-authorisation answers, this answer bank and checked Claude answers for that job. It never presses submit, and it leaves voluntary self-identification questions, file uploads and captchas to you. The wording of questions it could not answer is listed under the answer bank above.</p>
  <ol class="small">
    <li>In Chrome or Edge, open <code>chrome://extensions</code>, turn on Developer mode, choose <b>Load unpacked</b> and pick the <code>extension</code> folder of this app.</li>
    <li>In the extension's options, enter the app address <code>${d.appUrl}</code> and the pairing token below.</li>
    <li>On an application page, press <b>Fill from Job Autopilot</b>, then check every field before you submit.</li>
  </ol>
  <label>Pairing token <input value="${d.fillToken}" readonly class="mono"></label>
  <form method="post" action="/materials/fill-token" class="inline">${csrfField(ctx)}<button class="small ghost">Make a new token</button></form>
  <p class="muted small">The token lets the extension read your contact details and answers from this app. Making a new one disconnects the extension until you enter it again.</p>
</section>`;
  return layout(ctx, "Resume and answers", body);
}

const MATCH_LABELS = { alias: "by your alias", exact: "by exact name", legal: "the company's legal name", prefix: "by a similar name; check it is the right employer" } as const;

function aliasForm(ctx: PageContext, jobId: number, alias: string | undefined): Raw {
  return html`<form method="post" action="/job/${jobId}/alias" class="row">${csrfField(ctx)}
    <label>The name this company files under <input name="employer" value="${alias ?? ""}" maxlength="200" placeholder="e.g. Example Technologies Inc"></label>
    <button class="small ghost">${alias ? "Update alias" : "Set alias"}</button></form>`;
}

/** What the government files say about one employer: undefined where a file is not loaded, null where it has no match. */
export interface SponsorRecord {
  history: SponsorHistory | null | undefined;
  filings: FilingHistory | null | undefined;
  /** Employers it could be under another name, when neither file matched. */
  similar: SimilarEmployer[];
  alias: string | undefined;
}

export function sponsorSection(ctx: PageContext, jobId: number | null, rec: SponsorRecord): Raw | string {
  const { history: sp, filings, alias } = rec;
  if (sp === undefined && filings === undefined) return html`<p class="muted small">Load employer visa data on <a href="/sources#visa-filings">Job sources</a> to see whether this employer sponsors.</p>`;
  const load = filings === undefined ? html` <a href="/sources#visa-filings">Load visa filings</a> to see what it has asked for lately.` : "";
  if (!sp && !filings)
    return html`<p class="small">${filings === undefined ? "No H-1B approvals found under this name. It may file under another, or be new to sponsoring." : "No visa filings or H-1B approvals found under this name."}${load}</p>
    ${rec.similar.length
      ? html`<p class="small">It may file under another name:</p><ul class="related">${rec.similar.map(
          (e) => html`<li>${e.name} <span class="muted">${[e.state ?? "", e.filings ? `${e.filings.toLocaleString("en-US")} ${e.filings === 1 ? "filing" : "filings"}` : "", e.approvals ? `${e.approvals.toLocaleString("en-US")} ${e.approvals === 1 ? "approval" : "approvals"}` : ""].filter(Boolean).join(" · ")}</span>${jobId === null
            ? ""
            : html` <form method="post" action="/job/${jobId}/alias" class="inline">${csrfField(ctx)}<input type="hidden" name="employer" value="${e.alias}"><button class="small ghost" aria-label="${e.name} is this company">This is them</button></form>`}</li>`,
        )}</ul>`
      : ""}
    ${jobId === null ? html`<p class="muted small">Set the name on one of this company's job pages.</p>` : aliasForm(ctx, jobId, alias)}`;
  const guess = (sp ?? filings)!.match === "prefix" || !!alias;
  return html`${filings ? filingsPart(filings) : ""}${sp ? historyPart(sp) : filings ? html`<p class="muted small">No H-1B approvals found under this name.</p>` : ""}${sp && !filings ? html`<p class="muted small">${filings === null ? "It made no visa filings in the newest year loaded." : ""}${load}</p>` : ""}
    ${guess && jobId !== null ? aliasForm(ctx, jobId, alias) : ""}`;
}

function filingsPart(f: FilingHistory): Raw {
  const latest = f.years[0]!;
  return html`<h3>Visa filings <span class="muted small">Labor Department, ${f.name}${f.match ? ` ${MATCH_LABELS[f.match]}` : ""}</span></h3>
    <ul class="related">${f.years.slice(0, 3).map((y) => html`<li>${filingText(y)}</li>`)}</ul>
    ${placesStaff(latest) ? html`<p class="small warn">Most of these place people at another company's site.</p>` : ""}
    <p class="small">Mostly for ${f.titles.join("; ")}${f.states.length ? ` (${f.states.join(", ")})` : ""}.</p>
    <p class="muted small">An employer files this before asking for an H-1B or similar visa. It shows the company sponsors, not that a visa was granted.</p>`;
}

function historyPart(sp: SponsorHistory): Raw {
  const n = (v: number) => v.toLocaleString("en-US");
  const moved = sp.years.find((y) => (y.transfers ?? 0) > 0);
  const newest = sp.years[0]?.year ?? 0;
  // One quiet year is common for a small employer.
  const gone = sp.latest !== undefined && newest < sp.latest - 1;
  return html`<h3>H-1B history <span class="muted small">USCIS, matched to ${sp.name}${sp.state ? `, ${sp.state}` : ""}${sp.match ? ` ${MATCH_LABELS[sp.match]}` : ""}</span></h3>
    <table class="list compact"><thead><tr><th>Fiscal year</th><th>New</th><th>Continuing</th><th>Denials</th></tr></thead>
    ${sp.years.slice(0, 6).map((y) => html`<tr><td>FY${y.year}</td><td>${n(y.initial)}</td><td>${n(y.continuing)}</td><td>${n(y.denials)}</td></tr>`)}</table>
    ${moved ? html`<p class="small">In FY${moved.year}, ${n(moved.transfers ?? 0)} of the ${n(moved.continuing)} continuing approvals brought someone over from another employer.</p>` : ""}
    ${gone ? html`<p class="small warn">Nothing under this name since FY${newest}. It may have stopped, or file under a new name.</p>` : ""}
    <p class="muted small">Approvals are first decisions. New means new employment, including cap-subject petitions for new hires.</p>`;
}

const VERDICT = {
  below: "below the middle half of these filings",
  within: "within or overlapping the middle half of these filings",
  above: "above the middle half of these filings",
  unstated: "",
} as const;

/** Entries in the H-1B cap draw by wage level, since the FY 2027 season. */
const DRAW_ENTRIES: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
const DRAW_PAGE = "https://www.uscis.gov/working-in-the-united-states/temporary-workers/h-1b-specialty-occupations/h-1b-cap-season";

function drawNote(level: string): Raw | string {
  const n = DRAW_ENTRIES[level];
  return n ? html`<p class="small">In the <a href="${DRAW_PAGE}" target="_blank" rel="noopener noreferrer">H-1B draw</a>, a level ${level} job gets ${n} ${n === 1 ? "entry" : "entries"}, out of a possible 4. The level follows from the pay you are offered and where the job is.</p>` : "";
}

export function paySection(pay: PayBenchmark | null | undefined, needsSponsorship = false): Raw | string {
  if (pay === undefined) return html`<p class="muted small">Load employer visa filings on <a href="/sources#visa-filings">Job sources</a> to compare pay with the wages this employer files for H-1B workers.</p>`;
  if (pay === null) return html`<p class="muted small">No visa filings by this employer to compare pay with. A name set under Visa also applies here.</p>`;
  const fy = `FY${pay.years.join(", FY")}`;
  if (!pay.n) {
    return html`<h3>Pay on file <span class="muted small">DOL LCA, ${pay.employer}, ${fy}</span></h3>
      <p class="small">${pay.total} certified filings, none for a similar title. Most filed: ${pay.titles.join("; ")}.</p>`;
  }
  return html`<h3>Pay on file <span class="muted small">DOL LCA, ${pay.employer}, ${fy}</span></h3>
    <table class="list compact">
      <tr><th>Offered wage, ${pay.n} similar filing${pay.n === 1 ? "" : "s"} (${pay.scope})</th><td>${usd(pay.p25)} · <b>${usd(pay.p50)}</b> · ${usd(pay.p75)}</td></tr>
      ${pay.pw !== null ? html`<tr><th>Prevailing wage, median</th><td>${usd(pay.pw)}${pay.level ? ` · mostly level ${pay.level}` : ""}</td></tr>` : ""}
      ${pay.posted ? html`<tr><th>This posting</th><td>${usd(pay.posted.lo)}${pay.posted.hi !== pay.posted.lo ? ` – ${usd(pay.posted.hi)}` : ""}, ${VERDICT[pay.verdict]}</td></tr>` : ""}
    </table>
    <p class="muted small">25th percentile · median · 75th percentile of annualised base wages the employer attested to, for titles like: ${pay.titles.join("; ")}. Bonus and equity are not included.</p>
    ${needsSponsorship && pay.level ? drawNote(pay.level) : ""}`;
}

/** Stages at which an employer may ask who can speak for you. */
const REFEREE_STAGES: ReadonlySet<Stage> = new Set<Stage>(["applied", "screening", "interviewing", "offer"]);

export function refereeSection(ctx: PageContext, d: JobData): Raw | string {
  const j = d.job;
  const given = d.referees.filter((s) => s.uses.some((u) => u.jobId === j.id));
  if (!given.length && !(d.application && REFEREE_STAGES.has(d.application.stage))) return "";
  const free = d.referees.filter((s) => s.referee.status === "agreed" && !given.includes(s));
  const action = `/job/${j.id}/reference`;
  return html`<h3 id="references">References</h3>
    ${given.map((s) => {
      const note = headsUpNote(s.referee, j, d.senderName);
      return html`<form method="post" action="${action}" class="small">${csrfField(ctx)}<input type="hidden" name="referee" value="${s.referee.id}"><input type="hidden" name="action" value="remove">
          You gave <b>${s.referee.name}</b> on ${s.uses.find((u) => u.jobId === j.id)!.givenOn}. <button>Undo</button></form>
        <details><summary class="small">Note to tell them</summary><textarea readonly rows="${note.split("\n").length + 2}" aria-label="Note to tell them">${note}</textarea></details>`;
    })}
    ${free.length
      ? html`<form method="post" action="${action}" class="stack">${csrfField(ctx)}
          <label>You gave this name <select name="referee">${free.map((s) => html`<option value="${s.referee.id}">${s.referee.name}${s.referee.relation ? ` (${s.referee.relation})` : ""}${s.warning ? " – see warning" : ""}</option>`)}</select></label>
          <button>Record</button></form>
          ${free.filter((s) => s.warning).map((s) => html`<p class="small warn">${s.referee.name}: ${s.warning}</p>`)}`
      : ""}
    <p class="small"><a href="/references">${d.referees.length ? "Your references" : "Add the people who can speak for you"}</a></p>`;
}

function refereeForm(ctx: PageContext, r: Referee | undefined): Raw {
  return html`<form method="post" action="/references" class="stack">${csrfField(ctx)}
    ${r ? html`<input type="hidden" name="id" value="${r.id}">` : ""}
    <label>Name <input name="name" maxlength="80" value="${r?.name ?? ""}" required></label>
    <label>How they know your work <input name="relation" maxlength="80" value="${r?.relation ?? ""}"></label>
    <label>Email or phone to give employers <input name="contact" maxlength="200" value="${r?.contact ?? ""}"></label>
    <label>Where things stand <select name="status">${REFEREE_STATUSES.map((st) => html`<option value="${st}" ${raw((r?.status ?? "to-ask") === st ? "selected" : "")}>${REFEREE_STATUS_LABELS[st]}</option>`)}</select></label>
    <label>Last asked or checked <input type="date" name="askedOn" value="${r?.askedOn ?? ""}"></label>
    <label>Notes <input name="notes" maxlength="500" value="${r?.notes ?? ""}"></label>
    <div><button>${r ? "Save" : "Add reference"}</button></div>
  </form>`;
}

export function referencesPage(ctx: PageContext, rows: RefereeState[]): string {
  const body = html`<section class="panel">
  <p class="muted small">Who will speak for you, and which applications have their name. Stored on this computer only.</p>
  ${rows.map(
    (s) => html`<h2>${s.referee.name} <span class="badge">${REFEREE_STATUS_LABELS[s.referee.status]}</span></h2>
    <p class="muted small">${[s.referee.relation, s.referee.contact].filter(Boolean).join(" · ")}${s.referee.askedOn ? ` · last asked ${s.referee.askedOn}` : ""}</p>
    ${s.warning ? html`<p class="small warn">${s.warning}</p>` : ""}
    ${s.referee.notes ? html`<p class="small">${s.referee.notes}</p>` : ""}
    ${s.uses.length ? html`<ul class="related">${s.uses.map((u) => html`<li><a href="/job/${u.jobId}#references">${u.company}: ${u.title}</a> <span class="muted">given ${u.givenOn}</span></li>`)}</ul>` : html`<p class="muted small">Not given to any application yet.</p>`}
    <details><summary class="small">Edit</summary>${refereeForm(ctx, s.referee)}
      <form method="post" action="/references/${s.referee.id}/remove">${csrfField(ctx)}<button>Remove ${s.referee.name}</button></form></details>`,
  )}
  </section>
  ${rows.length < MAX_REFEREES ? html`<section class="panel"><h2>Add a reference</h2>${refereeForm(ctx, undefined)}</section>` : ""}`;
  return layout(ctx, "References", body);
}

/** Search box and the applications a phone call could be about. */
export function callsPage(ctx: PageContext, query: string, rows: CallCandidate[], total: number): string {
  const body = html`<section class="panel">
  <form method="get" action="/call" class="stack">
    <label>Company or job title <input type="search" name="q" value="${query}" autofocus></label>
    <button>Find</button>
  </form>
  ${rows.length
    ? html`<ul class="related">${rows.map((r) => html`<li><a href="/call/${r.jobId}">${r.company}: ${r.title}</a> <span class="muted">${STAGE_LABELS[r.stage]} · ${dayText(r.updatedAt)}</span></li>`)}</ul>
      ${total > rows.length ? html`<p class="muted small">${total - rows.length} more; type more of the name.</p>` : ""}`
    : html`<p class="muted">${query ? html`None of your applications match. <a href="/?${new URLSearchParams({ view: "all", q: query }).toString()}">Search all jobs</a>.` : "You have no applications yet."}</p>`}
  </section>`;
  return layout(ctx, "Employer calling", body, { heading: "Who is calling?" });
}

export interface CallData {
  job: JobRecord;
  application: { stage: Stage; appliedAt: string | null; notes: string } | undefined;
  questions: CallQuestion[];
  advice: PayAdvice;
  statedPay: StatedPay | undefined;
  said: EmployerSaid | undefined;
  freeTimes: string;
  interviews: Interview[];
  people: Connection[];
  history: CompanyHistory;
  stories: Story[];
  /** References who agreed, least recently given first. */
  referees: RefereeState[];
  /** Call notes already on the timeline, oldest first. */
  notes: { at: string; note: string }[];
}

/** One application on one screen, for while the phone is at your ear. */
export function callPage(ctx: PageContext, d: CallData): string {
  const j = d.job;
  const a = d.advice;
  const told = d.statedPay;
  const office = findOfficeDays(j.description);
  const boss = findReportsTo(j.description);
  const success = findSuccess(j.description);
  const upcoming = d.interviews.filter((i) => i.at >= localStamp(new Date()) && i.outcome !== "cancelled");
  const body = html`<article class="job">
  <header>
    <p class="muted">${d.application ? html`<b>${STAGE_LABELS[d.application.stage]}</b>${d.application.appliedAt ? html` · applied ${dayText(d.application.appliedAt)}` : ""}` : "Not in your applications"} · <a href="/job/${j.id}">full job page</a>${j.url ? html` · <a href="${safeUrl(j.url)}" target="_blank" rel="noopener noreferrer">posting</a>` : ""}${j.closedAt ? html` · <b>posting closed</b>` : ""}</p>
  </header>
  <div class="cols">
    <section class="panel">
      <h2>If they ask about pay</h2>
      <p>${told ? html`You told them <b>${rangeText(told.low, told.high)}</b>.` : html`“${a.say}”`}</p>
      ${a.cautions.map((c) => html`<p class="small warn">${c}</p>`)}
      <h2>Ask them</h2>
      <ul>${d.questions.map((q) => html`<li>${q.question}<div class="muted small">${q.why}</div></li>`)}</ul>
      <h2>What they tell you</h2>
      ${d.said ? html`<p class="small"><b>${saidSummary(d.said)}</b>${d.said.contact ? html`<br><span class="muted">${d.said.contact}</span>` : ""}</p>` : ""}
      <details><summary class="small">${d.said ? "Change it" : "Record their answers"}</summary>${saidForm(ctx, j.id, d.said, "call")}</details>
      <h2>Times you can offer</h2>
      ${d.freeTimes ? html`<textarea readonly rows="${d.freeTimes.split("\n").length + 1}" aria-label="Times you can offer">${d.freeTimes}</textarea>` : html`<p class="muted small">No free time found on the next weekdays.</p>`}
      <p class="muted small">From the interviews recorded here only. <a href="/job/${j.id}#availability">Change the days or time zone</a>.</p>
      ${d.application ? html`<h2>Note this call</h2>
      <form method="post" action="/call/${j.id}/note" class="stack">${csrfField(ctx)}
        <label>Who called and what was said <input name="note" maxlength="${CALL_NOTE_LIMIT}" required></label>
        <div><button>Add to timeline</button></div></form>
      ${d.notes.length ? html`<ul class="related">${d.notes.map((n) => html`<li><span class="muted">${clockText(n.at)}</span> ${n.note.slice(CALL_NOTE_PREFIX.length)}</li>`)}</ul>` : ""}` : ""}
    </section>
    <section class="panel">
      <h2>What the posting says</h2>
      <dl class="facts">
        <dt>Pay</dt><dd>${payText(j)}</dd>
        <dt>Where</dt><dd>${j.locationText || "Not stated"} · ${j.remote ? WORKPLACE_NAMES.remote : j.workplace ? WORKPLACE_NAMES[j.workplace] : "Workplace not stated"}${office ? ` · ${officeDaysText(office)} in the office` : ""}</dd>
        <dt>Work authorisation</dt><dd>${visaBadge(j)}${j.visa.evidence.map((e) => html`<div class="muted small">“${e}”</div>`)}</dd>
        <dt>Level</dt><dd>${j.seniority}${j.minYears !== null ? ` · asks ${j.minYears}+ years` : ""}</dd>
        ${boss ? html`<dt>Reports to</dt><dd>${boss.who}</dd>` : ""}
      </dl>
      ${success ? html`<h2>What they will judge you on</h2><ul>${success.goals.map((g) => html`<li>${g}</li>`)}</ul>` : ""}
      ${upcoming.length ? html`<h2>Already booked</h2><ul class="related">${upcoming.map((i) => html`<li>${INTERVIEW_KINDS[i.kind]}: ${interviewWhen(i.at)}${i.withWhom ? ` with ${i.withWhom}` : ""}</li>`)}</ul>` : ""}
      ${d.application?.notes ? html`<h2>Your notes</h2><div class="desc">${d.application.notes}</div>` : ""}
      ${d.people.length ? html`<h2>People you know there</h2><ul class="related">${d.people.map((p) => html`<li>${p.name}${p.title ? html` <span class="muted">${p.title}</span>` : ""}</li>`)}</ul>` : ""}
      ${d.history.rows.length ? html`<h2>Your other applications there</h2><ul class="related">${d.history.rows.map((r) => html`<li><a href="/call/${r.jobId}">${r.title}</a> <span class="muted">${STAGE_LABELS[r.stage]}</span></li>`)}</ul>` : ""}
      ${d.application && d.referees.length ? html`<h2>If they ask for references</h2><ul class="related">${d.referees.map((s) => html`<li>${s.referee.name} <span class="muted">${[s.referee.relation, s.referee.contact].filter(Boolean).join(" · ")}</span>${s.warning ? html`<div class="small warn">${s.warning}</div>` : ""}</li>`)}</ul>` : ""}
      ${d.stories.length ? html`<h2>Stories that fit</h2>${d.stories.map((s) => html`<details><summary class="small">${s.title}</summary><div class="desc">${s.body}</div></details>`)}` : ""}
    </section>
  </div>
</article>`;
  return layout(ctx, `Call: ${j.company}`, body, { heading: `${j.company}: ${j.title}` });
}

export function offersPanel(offers: { offer: OfferRow; pay: PayBenchmark | null | undefined }[], startBy?: string): Raw | string {
  if (!offers.length) return "";
  const today = localDay();
  const best = Math.max(...offers.map((x) => yearly(x.offer)));
  return html`<section class="panel"><h2>Offers <span class="count">${offers.length}</span></h2>
  <div class="scroll"><table class="list compact">
    <tr><th>Job</th><th>Base</th><th>Bonus</th><th>Equity/yr</th><th>One-time</th><th>First year</th><th>Usual year</th><th>Filed wages</th><th>Decide by</th></tr>
    ${offers.map(({ offer: o, pay }) => {
      const checks = offerChecks(o, pay, startBy);
      const left = o.deadline ? daysUntil(o.deadline, today) : null;
      return html`<tr>
        <td><a href="/job/${o.jobId}#offer">${o.title}</a> <span class="muted">· ${o.company}</span>${o.stage && o.stage !== "offer" ? html` ${stageBadge(o.stage)}` : ""}</td>
        <td>${usd(o.base)}</td><td>${o.bonus ? usd(o.bonus) : "–"}</td><td>${o.equityPerYear ? usd(o.equityPerYear) : "–"}</td><td>${o.signOn + o.relocation ? usd(o.signOn + o.relocation) : "–"}</td>
        <td>${usd(firstYear(o))}</td><td>${yearly(o) === best && offers.length > 1 ? html`<b>${usd(yearly(o))}</b>` : usd(yearly(o))}</td>
        <td class="small">${checks.length ? checks.map((c) => html`<div class="${c.tone === "warn" ? "warn" : "muted"}">${c.text}</div>`) : html`<span class="muted">${pay === undefined ? "Load LCA filings on Sources" : "No similar filings"}</span>`}</td>
        <td class="nowrap">${o.deadline ? html`${dayText(o.deadline)}${left !== null && left >= 0 && left <= 7 ? html` <span class="badge accent">${left === 0 ? "today" : `${left} d`}</span>` : ""}` : "–"}</td>
      </tr>`;
    })}
  </table></div>
  <p class="muted small">Usual year is base, bonus and equity; first year adds one-time payments. Filed wages are the employer's certified LCA filings for similar titles.</p></section>`;
}

export const daysLeft = (n: number) => (n === 0 ? "today" : `in ${n} day${n === 1 ? "" : "s"}`);

/** A button that puts a note on the timeline once the user has sent it, or the day it was noted. */
function sentControl(ctx: PageContext, jobId: number, kind: "asked" | "told", at: string | undefined): Raw {
  return at
    ? html`<span class="muted small">Noted ${dayText(at)}</span>`
    : html`<form method="post" action="/job/${jobId}/decision" class="inline">${csrfField(ctx)}<input type="hidden" name="kind" value="${kind}"><button class="small">I sent it</button></form>`;
}

/** An offer waiting for an answer: asking for more time, and telling the others still deciding. */
export function decisionPanel(ctx: PageContext, d: Decision | undefined, contacts: Map<number, string>, senderName?: string): Raw | string {
  if (!d) return "";
  return html`<section class="panel" id="decide"><h2>Before your offer deadline</h2>
  <p>Your nearest decision date is <b>${dayText(d.deadline)}</b> (${daysLeft(d.days)}).</p>
  <table class="list compact">${d.offers.map((x) => html`<tr><td><a href="/job/${x.offer.jobId}#offer">${x.offer.title}</a> <span class="muted">· ${x.offer.company}</span>
    <div class="muted small">Ask for until ${dayText(x.until)}: ${x.reason}.</div>
    <details><summary class="small">Note asking for more time</summary><textarea readonly rows="12" aria-label="Note asking for more time">${extensionDraft(x.offer, x.until, contacts.get(x.offer.jobId), senderName)}</textarea></details></td>
    <td class="muted nowrap">${dayText(x.offer.deadline!)}</td><td class="nowrap">${sentControl(ctx, x.offer.jobId, "asked", x.askedAt)}</td></tr>`)}</table>
  ${d.others.length
    ? html`<p class="small"><b>Still under way</b></p>
  <table class="list compact">${d.others.map((r) => html`<tr><td><a href="/job/${r.history.jobId}">${r.history.title}</a> <span class="muted">· ${r.history.company}</span>
    ${r.next ? html`<div class="small ${r.late ? "warn" : "muted"}">${INTERVIEW_KINDS[r.next.kind]}, ${whenLabel(r.next)}${r.late ? "; a booked round falls after your decision date" : ""}</div>` : html`<div class="muted small">No round booked</div>`}
    <details><summary class="small">Note about your timing</summary><textarea readonly rows="12" aria-label="Note about your timing">${speedUpDraft(r.history, d.deadline, senderName)}</textarea></details></td>
    <td class="muted nowrap">${STAGE_LABELS[r.history.stage]}</td><td class="nowrap">${sentControl(ctx, r.history.jobId, "told", r.toldAt)}</td></tr>`)}</table>`
    : html`<p class="muted small">No other application is at screening or interviewing.</p>`}
  ${d.unanswered ? html`<p class="muted small">${d.unanswered} sent application${d.unanswered === 1 ? " has" : "s have"} had no answer and ${d.unanswered === 1 ? "is" : "are"} unlikely to finish in time.</p>` : ""}
  <p class="muted small">Copy a note, send it yourself, then press "I sent it" to keep it on the timeline. The app never sends anything for you.</p></section>`;
}

/** The applications still live after an acceptance, each with a note to send and a button to record it. */
export function closeoutPanel(ctx: PageContext, c: Closeout | undefined, senderName?: string): Raw | string {
  if (!c) return "";
  return html`<section class="panel" id="closeout"><h2>Close out your other applications <span class="count">${c.others.length}</span></h2>
  <p>You accepted <a href="/job/${c.accepted.jobId}">${c.accepted.title}</a> <span class="muted">· ${c.accepted.company}</span>. These were still open when you did.</p>
  <table class="list compact">${c.others.map((h) => html`<tr><td><a href="/job/${h.jobId}">${h.title}</a> <span class="muted">· ${h.company}</span>
    <details><summary class="small">${h.stage === "offer" ? "Note declining the offer" : "Withdrawal note"}</summary><textarea readonly rows="11" aria-label="${h.stage === "offer" ? "Note declining the offer" : "Withdrawal note"}">${withdrawalDraft(h, senderName)}</textarea></details></td>
    <td class="muted nowrap">${STAGE_LABELS[h.stage]}</td>
    <td class="nowrap"><form method="post" action="/job/${h.jobId}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="stage" value="withdrawn"><input type="hidden" name="note" value="${WITHDRAWN_NOTE}"><input type="hidden" name="back" value="/pipeline#closeout"><button class="small">Mark withdrawn</button></form></td></tr>`)}</table>
  <p class="muted small">Copy each note, send it yourself, then mark it withdrawn. The app never sends anything for you.</p></section>`;
}

/** Where to paste an employer's email; nothing is saved until the reading is confirmed. */
export function mailPanel(ctx: PageContext): Raw {
  return html`<details class="panel" id="mail"><summary>Update from an employer's email</summary>
  <p class="muted small">Paste the message, with its subject and sender if you have them. The app reads it on this computer, suggests which application it is about and what to record, and saves nothing until you confirm. It also warns about signs of a fake job, so you can check a recruiter's message here before you have applied. The message itself is not kept.</p>
  <form method="post" action="/mail/read" class="stack">
    ${csrfField(ctx)}
    <label>Email <textarea name="message" rows="6" required></textarea></label>
    <button>Read</button>
  </form></details>`;
}

const RECORDS: [value: string, label: string, from: MailKind | null][] = [
  ["rejected", "Mark it rejected, with the reason the email gives", "rejection"],
  ["assessment", "Add an online assessment with its due time", "assessment"],
  ["interview", "Add the interview or call", "interview"],
  ["applied", "Mark it applied", "received"],
];

/** `typed` is what was in the form when something was missing from it. */
export function mailPreviewPage(ctx: PageContext, message: string, r: MailReading, m: MailMatches<MailCandidate>, open: UpcomingInterview[], typed?: URLSearchParams): string {
  const filled = (name: string, read: string | number | undefined) => typed?.get(name) ?? String(read ?? "");
  const zone = filled("zone", r.kind === "assessment" ? undefined : r.zone);
  const label = (a: MailCandidate) => `${a.company}: ${a.title} (${STAGE_LABELS[a.stage]})`;
  const suggested = m.named[0];
  const job = (anchor: string) => (suggested ? html`<a href="/job/${suggested.jobId}#${anchor}">${suggested.company}: ${suggested.title}</a>` : "the job's page");
  const warnings = scamWarnings(message);
  const rounds = open.filter((i) => !m.named.length || m.named.some((a) => a.jobId === i.jobId));
  const change = r.change;
  const timed = Boolean(r.round?.date && r.round.time);
  const theirs = rounds.filter((i) => i.jobId === suggested?.jobId);
  // Sure only of a single round, on the day named as off when one is.
  const day = change === "cancelled" ? r.round?.date : undefined;
  const fits = day ? theirs.filter((i) => i.at.startsWith(day)) : theirs;
  const about = fits.length === 1 ? fits[0] : undefined;
  const pick = !change ? r.kind : !about ? (change === "moved" && timed && !theirs.length ? "interview" : "") : change === "cancelled" ? `cancel-${about.id}` : timed ? `move-${about.id}` : "";
  const roundLabel = (i: UpcomingInterview) => `${i.company}, ${INTERVIEW_KINDS[i.kind]}, ${interviewWhen(i.at)}`;
  const interviewNote = (): Raw => {
    if (change === "cancelled") return html`<p>${theirs.length ? "Marking it cancelled keeps what you wrote down about it." : html`No coming interview is recorded for ${suggested ? suggested.company : "them"}, so there is nothing to call off here.`}</p>`;
    const free = html`If they ask when you are free, ${suggested ? html`the job's page lists <a href="/job/${suggested.jobId}${r.zone ? `?zone=${r.zone}` : ""}#availability">times you can offer</a>` : "the job's page lists times you can offer"}.`;
    if (change && !timed) return html`<p>The email gives no single new day and time. Once you agree one, change it on ${job("interviews")}, or mark the old one cancelled below. ${free}</p>`;
    return html`<p>${timed ? "The day and time below were read from the email. Check them" : "The email gives no single day and time, so enter the one you agreed"}${r.zone ? "" : ", and the time zone it uses"}. ${free}</p>
      ${!change && theirs.length ? html`<p>You already have ${theirs.map((i, n) => html`${n ? "; " : ""}<b>${INTERVIEW_KINDS[i.kind]}, ${interviewWhen(i.at)}</b>`)}. If this email changes it, pick Move or Mark cancelled under Record; adding an interview makes another round.</p>` : ""}`;
  };
  const body = html`<section class="panel">
  <p>Read as: <b>${change === "moved" ? "An interview moved to another time" : change ? "An interview called off" : MAIL_KINDS[r.kind]}</b>${r.quote ? html` <span class="muted">“${r.quote}”</span>` : ""}</p>
  ${warnings.length
    ? html`<div class="warn"><p><b>Check before you reply.</b> Confirm the sender on the company's own site before paying, replying or sending documents.</p>
      <ul>${warnings.map((w) => html`<li>${SCAM_SIGNS[w.sign]} <span class="muted">“${w.quote}”</span></li>`)}</ul>
      <p class="muted small">These are signs, not proof: an honest email can raise one.</p></div>`
    : html`<p class="muted small">No signs of a fake job found. That does not prove the email is genuine.</p>`}
  ${r.kind === "interview" ? interviewNote() : ""}
  ${r.kind === "offer" ? html`<p>Record the offer on ${job("offer")}.</p>` : ""}
  ${r.kind === "assessment" ? html`<p class="muted small">${r.due ? html`Due time taken from: “${r.due.quote}”. Check it${r.due.zone ? `; it was converted from ${ZONES[r.due.zone]} time to yours` : ", and the time zone the email uses"}.` : "No due date was found; enter it from the email."}</p>` : ""}
  ${m.named.length || m.others.length
    ? html`<form method="post" action="/mail/apply" class="stack mail">${csrfField(ctx)}
      <textarea name="message" hidden>${"\n" + message}</textarea>
      ${m.named.map((a, i) => html`<label class="check"><input type="radio" name="job" value="${a.jobId}" ${raw(i === 0 ? "checked" : "")}> ${label(a)}</label>`)}
      ${m.named.length ? "" : html`<p class="muted small">The email names none of the employers you are tracking. Pick the application yourself.</p>`}
      ${m.others.length
        ? html`<label>${m.named.length ? "Or another application" : "Application"} <select name="other" ${raw(m.named.length ? "" : "required")}><option value="">${m.named.length ? "None of these" : "Pick one"}</option>${m.others.map((a) => html`<option value="${a.jobId}">${label(a)}</option>`)}</select></label>`
        : ""}
      <label>Record <select name="record" required><option value="">Pick what to record</option>${RECORDS.map(([v, l, from]) => html`<option value="${v}" ${raw((typed ? typed.get("record") === v : pick === from) ? "selected" : "")}>${l}</option>`)}${rounds.flatMap((i) => [[`move-${i.id}`, "Move to the time below"], [`cancel-${i.id}`, "Mark cancelled"]].map(([v, l]) => html`<option value="${v}" ${raw((typed ? typed.get("record") : pick) === v ? "selected" : "")}>${l}: ${roundLabel(i)}</option>`))}</select></label>
      <div class="row when"><label>Date <input type="date" name="date" value="${filled("date", r.due?.date ?? r.round?.date)}"></label><label>Time <input type="time" name="time" value="${filled("time", r.due?.time ?? r.round?.time ?? (r.kind === "assessment" ? "23:59" : ""))}"></label><label>Time zone ${zoneSelect("zone", isZone(zone) ? zone : undefined)}</label></div>
      <div class="row round"><label>Minutes <input type="number" name="minutes" value="${filled("minutes", r.round?.minutes ?? 45)}" min="5" max="600" class="narrow"></label><label>Kind ${kindSelect(filled("kind", r.round?.kind ?? "screen"), false)}</label></div>
      <label class="round">With <input name="with" maxlength="200" placeholder="Names and roles" value="${filled("with", undefined)}"></label>
      <label class="where">Where <input name="location" maxlength="500" placeholder="Video link, phone or address" value="${filled("location", r.round?.location)}"></label>
      <button>Record</button> <a href="/pipeline">Cancel</a>
    </form>`
    : html`<p>There is no application here to update. <a href="/pipeline">Back to Applications</a></p>`}
</section>`;
  return layout(ctx, "From their email", body);
}

/** Where to paste applications tracked elsewhere; nothing is saved until the preview is confirmed. */
export function importPanel(ctx: PageContext): Raw {
  return html`<details class="panel" id="import"><summary>Import applications you tracked elsewhere</summary>
  <p class="muted small">Paste a CSV, or cells copied from a spreadsheet, with company and job title columns. LinkedIn's "Job Applications.csv" from its data export works as it is. The file may also have status, date applied, last update, link, location and notes. Dates are read as YYYY-MM-DD, month/day/year or "5 Mar 2026". You see what would happen before anything is saved, and applications already in your applications are not changed.</p>
  <form method="post" action="/applications/import" class="stack">
    ${csrfField(ctx)}
    <label>CSV <textarea name="csv" rows="6" required placeholder="company,title,status,date applied"></textarea></label>
    <button>Preview</button>
  </form></details>`;
}

const IMPORT_RESULTS: Record<ImportOutcome["result"], string> = {
  new: "New record",
  matched: "Tracks a posting on file",
  tracked: "Already in your applications, unchanged",
};

export function importPreviewPage(ctx: PageContext, csv: string, outcomes: ImportOutcome[], parsed: ParsedApplications): string {
  const adding = outcomes.filter((o) => o.result !== "tracked").length;
  const body = html`<section class="panel">
  <p>${adding} to add, ${outcomes.length - adding} already in your applications, ${parsed.skipped.length} skipped.${parsed.truncated ? ` Only the first ${MAX_APPLICATION_ROWS} rows were read.` : ""}</p>
  ${parsed.skipped.length
    ? html`<h3>Skipped</h3><ul class="small">${parsed.skipped.slice(0, 50).map((x) => html`<li>Row ${x.row}: ${x.reason}</li>`)}</ul>${parsed.skipped.length > 50 ? html`<p class="muted small">and ${parsed.skipped.length - 50} more</p>` : ""}`
    : ""}
  ${outcomes.length
    ? html`<table class="list compact"><tr><th>Company</th><th>Job title</th><th>Stage</th><th>Applied</th><th>What happens</th></tr>
      ${outcomes.slice(0, 200).map((o) => html`<tr><td>${o.row.company}</td><td>${o.row.title}</td><td>${STAGE_LABELS[o.row.stage]}</td><td class="nowrap">${o.row.appliedOn ?? "–"}</td><td class="muted">${IMPORT_RESULTS[o.result]}</td></tr>`)}
    </table>${outcomes.length > 200 ? html`<p class="muted small">and ${outcomes.length - 200} more</p>` : ""}`
    : ""}
  ${adding
    ? html`<form method="post" action="/applications/import">${csrfField(ctx)}<input type="hidden" name="confirm" value="yes"><textarea name="csv" hidden>${"\n" + csv}</textarea><button>Import ${adding}</button> <a href="/pipeline">Cancel</a></form>`
    : html`<p><a href="/pipeline">Back to Applications</a></p>`}
</section>`;
  return layout(ctx, "Import preview", body);
}

function specFields(spec: SearchSpec): Raw {
  const check = (name: string, on: boolean, label: string) => html`<label class="check"><input type="checkbox" name="${name}" ${raw(on ? "checked" : "")}> ${label}</label>`;
  const inUse = [spec.minPay, spec.maxOfficeDays !== null, spec.maxTravel !== null, spec.hideOnCall, spec.sponsorEvidence, spec.closingSoon, spec.permanentOnly, spec.capExempt, spec.sources.length].filter(Boolean).length;
  return html`
  <label>Keywords (any, title or description) <input name="keywords" value="${spec.keywords.join(", ")}" placeholder="machine learning, mlops"></label>
  <label>In plain words, as in the Jobs filter <input name="plain" maxlength="300" value="${spec.plain}" placeholder="remote, over 150k, this week, not senior"></label>
  <label>Country <select name="country"><option value="">Any</option>${COUNTRY_NAMES.map((c) => html`<option ${raw(c === spec.country ? "selected" : "")}>${c}</option>`)}</select></label>
  <label>Title keywords (any) <input name="titleKeywords" value="${spec.titleKeywords.join(", ")}" placeholder="engineer, scientist"></label>
  <label>Exclude from title <input name="exclude" value="${spec.exclude.join(", ")}" placeholder="manager, intern"></label>
  <div class="row">
    <label>Max age (days) <input type="number" min="0" name="maxAgeDays" value="${spec.maxAgeDays ?? ""}"></label>
    <label>Min score <input type="number" min="0" max="100" name="minScore" value="${spec.minScore}"></label>
  </div>
  ${check("remoteOnly", spec.remoteOnly, "Remote only")}
  ${check("hideMismatch", spec.hideMismatch, "Hide hard mismatches (level, years, degree, graduation, language, country, where you live, remote, talent pools and closed applications)")}
  ${check("hideBlocked", spec.hideBlocked, "Hide jobs blocked by work authorisation")}
  <details ${raw(inUse ? "open" : "")}><summary>More filters${inUse ? ` (${inUse} in use)` : ""}</summary><div class="stack">
  <div class="row">
    <label>Min posted pay (USD a year) <input type="number" min="0" step="any" name="minPay" value="${spec.minPay ?? ""}" placeholder="unstated pay still shows"></label>
    <label>Most office days a week <input type="number" min="0" max="5" name="maxOfficeDays" value="${spec.maxOfficeDays ?? ""}" placeholder="any"></label>
    <label>Most travel (% of time) <input type="number" min="0" max="100" name="maxTravel" value="${spec.maxTravel ?? ""}" placeholder="any"></label>
  </div>
  ${check("hideOnCall", spec.hideOnCall, "Hide jobs that state on-call, night, weekend or shift work")}
  ${check("sponsorEvidence", spec.sponsorEvidence, "Only jobs with sponsorship evidence (posting says so, or the employer recently had H-1B approvals or made visa filings for new hires)")}
  ${check("closingSoon", spec.closingSoon, `Only jobs whose stated deadline is within ${CLOSING_SOON_DAYS} days`)}
  ${check("permanentOnly", spec.permanentOnly, "Only permanent paid jobs (hide contract, temporary, part-time, internship, unpaid and commission-only; unstated jobs stay)")}
  ${check("capExempt", spec.capExempt, "Only employers that may be exempt from the H-1B cap (universities, research bodies, or the posting says so)")}
  <fieldset><legend>Sources (none = all)</legend>
    ${[...ATS_KINDS, ...FEED_KINDS].map((src) => html`<label class="check"><input type="checkbox" name="sources" value="${src}" ${raw(spec.sources.includes(src as never) ? "checked" : "")}> ${sourceName(src)}</label>`)}
  </fieldset></div></details>`;
}

/** Title words the user keeps dismissing, each applied only by its own button. */
function suggestionPanel(ctx: PageContext, suggestions: ExclusionSuggestion[], ignored: number): Raw | string {
  if (!suggestions.length && !ignored) return "";
  const action = (term: string, name: string, label: string) =>
    html`<form method="post" action="/searches/suggest" class="inline">${csrfField(ctx)}<input type="hidden" name="term" value="${term}"><input type="hidden" name="action" value="${name}"><button class="small ghost">${label}</button></form>`;
  return html`<section class="panel" id="suggestions">
  <h2>Suggested exclusions</h2>
  <p class="muted small">Title words from roles you dismissed that appear in nothing you saved or applied to. "Lower score" adds an avoid keyword to your profile, which counts against a job with it in the title or, less, in the description. "Exclude" hides matching titles from one saved search.</p>
  ${suggestions.length
    ? html`<table class="list">${suggestions.map(
        (s) => html`<tr><td><strong>${s.term}</strong><br><span class="muted small">${s.dismissed} dismissed roles; ${s.open} untriaged now${s.examples.length ? `, e.g. ${s.examples.join("; ")}` : ""}</span></td>
    <td>${action(s.term, "avoid", "Lower score")} ${action(s.term, "ignore", "Not useful")}
      ${s.searches.length
        ? html`<form method="post" action="/searches/suggest" class="inline">${csrfField(ctx)}<input type="hidden" name="term" value="${s.term}"><input type="hidden" name="action" value="exclude">
          <select name="searchId" aria-label="Saved search">${s.searches.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select> <button class="small ghost">Exclude</button></form>`
        : ""}</td></tr>`,
      )}</table>`
    : html`<p class="muted">Nothing to suggest.</p>`}
  ${ignored ? html`<form method="post" action="/searches/suggest">${csrfField(ctx)}<input type="hidden" name="action" value="reset"><button class="small ghost">Offer ignored words again (${ignored})</button></form>` : ""}
</section>`;
}

export function searchesPage(
  ctx: PageContext,
  searches: { search: SavedSearch; count: number }[],
  editing: SavedSearch | undefined,
  defaults: SearchSpec,
  tuning: { suggestions: ExclusionSuggestion[]; ignored: number } = { suggestions: [], ignored: 0 },
  hidden: string[] = [],
): string {
  const spec = editing?.spec ?? defaults;
  const body = html`
<div class="cols">
  <section class="panel">
    <h2>Saved searches</h2>
    ${searches.length ? "" : html`<p class="muted">None yet. A saved search is a standing filter: new matching jobs show under its tab in Jobs.</p>`}
    <table class="list">${searches.map(
      ({ search, count }) => html`<tr><td><a href="/?search=${search.id}">${search.name}</a>${search.enabled ? "" : html` <span class="badge muted">off</span>`}</td>
        <td>${count} matches</td>
        <td class="nowrap"><a href="/searches?edit=${search.id}">Edit</a>
        <form method="post" action="/searches/${search.id}/delete" class="inline">${csrfField(ctx)}<button class="small ghost">Delete</button></form></td></tr>`,
    )}</table>
  </section>
  <section class="panel">
    <h2>${editing ? `Edit "${editing.name}"` : "New search"}</h2>
    <form method="post" action="/searches/save" class="stack">
      ${csrfField(ctx)}
      ${editing ? html`<input type="hidden" name="id" value="${editing.id}">` : ""}
      <label>Name <input name="name" required maxlength="80" value="${editing?.name ?? ""}"></label>
      ${editing ? html`<label class="check"><input type="checkbox" name="enabled" ${raw(editing.enabled ? "checked" : "")}> Enabled</label>` : html`<input type="hidden" name="enabled" value="on">`}
      ${specFields(spec)}
      <button class="primary">Save search</button>
    </form>
  </section>
</div>
${suggestionPanel(ctx, tuning.suggestions, tuning.ignored)}
${hiddenPanel(ctx, hidden)}`;
  return layout(ctx, "Searches", body);
}

export interface SourcesData {
  /** Said when much of the last check failed. */
  missed?: string | undefined;
  /** Services left alone for now because they asked for it. */
  paused: { service: string; until: string }[];
  config: Config;
  boardRuns: { board: Board; key: string; open: number; last: FetchRun | undefined; problem?: BoardProblem | undefined }[];
  feedRuns: { kind: string; name: string; hours: number; enabled: boolean; last: FetchRun | undefined }[];
  discovered?: (Discovery & { query: string }) | undefined;
  h1b: { years: { year: number; employers: number; initial: number; full: boolean }[]; files: string[]; busy: boolean };
  lca: { years: { year: number; employers: number; quarters: number[] }[]; files: string[]; newer: boolean };
  uk: { at: string; names: number } | undefined;
  ie: { at: string; names: number; period: string } | undefined;
}

function runCell(last: FetchRun | undefined): Raw {
  if (!last) return html`<span class="muted">never</span>`;
  const when = clockText(last.startedAt);
  if (last.ok === false) return html`<span class="badge bad" title="${last.error ?? ""}">failed</span> <span class="muted small">${when}</span>`;
  return html`<span class="muted small nowrap">${when}${last.added ? ` · +${last.added}` : ""}</span>`;
}

/** Boards listed before the rest are folded away. */
const BOARDS_SHOWN = 12;

export function sourcesPage(ctx: PageContext, d: SourcesData): string {
  // A board that failed, has a problem or was just added is never among the folded ones.
  const look = (b: SourcesData["boardRuns"][number]) => !!b.problem || !b.last || b.last.ok === false;
  const ordered = [...d.boardRuns.filter(look), ...d.boardRuns.filter((b) => !look(b))];
  const boards = (rows: SourcesData["boardRuns"]) => html`<div class="scroll"><table class="list compact">
      <thead><tr><th>Company</th><th>Open</th><th>Last fetch</th><th></th></tr></thead>
      ${rows.map(
        (b) => html`<tr><td>${b.board.company ?? b.board.token}<div class="muted small">${b.board.ats}:${b.board.token}</div></td><td>${b.open}</td><td>${runCell(b.last)}${b.problem ? html`<div class="warn small">${problemText(b.problem)} · ${findBoard(b.problem.name)}</div>` : ""}</td>
          <td><form method="post" action="/boards/remove" class="inline">${csrfField(ctx)}
            <input type="hidden" name="key" value="${b.key}"><button class="small ghost" aria-label="Remove ${b.board.company ?? b.board.token}">Remove</button></form></td></tr>`,
      )}
    </table></div>`;
  const body = html`
${d.missed ? html`<p class="warn small">${d.missed}</p>` : ""}
${d.paused.map((p) => html`<p class="warn small">${p.service} asked for fewer requests, so it is left alone until ${clockText(p.until)}. Its jobs are shown as last seen.</p>`)}
<div class="cols">
  <div><section class="panel">
    <h2>Company boards <span class="count">${d.boardRuns.length}</span></h2>
    <p class="muted small">Each board is a company's public ATS job list (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Workable or Personio). A posting that disappears from its board is marked closed.</p>
    ${boards(ordered.slice(0, BOARDS_SHOWN))}
    ${ordered.length > BOARDS_SHOWN ? html`<details><summary>Show the other ${ordered.length - BOARDS_SHOWN}</summary>${boards(ordered.slice(BOARDS_SHOWN))}</details>` : ""}
    <h3>Add a board</h3>
    <form method="post" action="/boards/add" class="row">
      ${csrfField(ctx)}
      <select name="ats" aria-label="Hiring system">${ATS_KINDS.map((a) => html`<option value="${a}">${sourceName(a)}</option>`)}</select>
      <input name="token" aria-label="Board token" required placeholder="board token, e.g. acme" pattern="[A-Za-z0-9._\\-]+">
      <input name="company" aria-label="Company name" placeholder="Company name">
      <button>Add</button>
    </form>
  </section></div>
  <div><section class="panel">
    <h2>Find a company's board</h2>
    <form method="get" action="/sources" class="row">
      <input name="discover" aria-label="Company name" required placeholder="Company name" value="${d.discovered?.query ?? ""}">
      <button>Search ATS boards</button>
    </form>
    ${d.discovered
      ? d.discovered.boards.length
        ? html`<table class="list">${d.discovered.boards.map(
            (r) => html`<tr><td>${r.ats}:${r.token}</td><td>${r.jobCount} jobs</td><td>
              <form method="post" action="/boards/add" class="inline">${csrfField(ctx)}
                <input type="hidden" name="ats" value="${r.ats}"><input type="hidden" name="token" value="${r.token}"><input type="hidden" name="company" value="${d.discovered?.query ?? ""}">
                <button class="small">Watch</button></form></td></tr>`,
          )}</table>`
        : html`<p class="muted">No board found under the usual names on any supported ATS. Check the company's careers page URL for its token.</p>`
      : ""}${d.discovered?.refused.length ? html`<p class="warn small">${refusedText(d.discovered.refused)}</p>` : ""}
  </section>
  <section class="panel" id="feeds">
    <h2>Feeds</h2>
    <p class="muted small">Public lists of jobs from many companies. Those for every profession keep only titles close to yours.</p>
    <table class="list compact"><thead><tr><th>Feed</th><th>Last fetch</th><th></th></tr></thead>${d.feedRuns.map(
      (f) => html`<tr><td>${f.name}<div class="muted small">${f.enabled ? `on, at most every ${f.hours === 1 ? "hour" : `${f.hours} hours`}` : "off"}</div></td><td>${runCell(f.last)}</td><td>
        <form method="post" action="/feeds/switch" class="inline">${csrfField(ctx)}<input type="hidden" name="kind" value="${f.kind}"><button class="small ${f.enabled ? "ghost" : ""}" name="on" value="${f.enabled ? "0" : "1"}" aria-label="Turn ${f.name} ${f.enabled ? "off" : "on"}">Turn ${f.enabled ? "off" : "on"}</button></form></td></tr>`,
    )}</table>
  </section>
  <section class="panel" id="notifications">
    <h2>Notifications</h2>
    <form method="post" action="/notify" class="inline">${csrfField(ctx)}
      <label class="check"><input type="checkbox" name="enabled" ${raw(d.config.notify ? "checked" : "")}> Desktop notification when a refresh finds new jobs scoring ${d.config.alertScore}+</label>
      <label>Daily digest <select name="digestHour"><option value="">Off</option>${Array.from({ length: 24 }, (_, h) => html`<option value="${h}" ${raw(d.config.digestHour === h ? "selected" : "")}>at ${String(h).padStart(2, "0")}:00</option>`)}</select></label>
      <button class="small">Save</button></form>
    <form method="post" action="/notify" class="inline">${csrfField(ctx)}<input type="hidden" name="test" value="1"><button class="small ghost">Send a test</button></form>
    <p class="muted small">Shown by Windows, macOS or Linux while the app is running with scheduled refresh (<code>serve --refresh</code>) or after <code>fetch</code>. Clicking it opens Jobs. The daily digest (what the Today page shows) comes once a day after the chosen hour while <code>serve</code> runs, or from <code>digest --notify</code>. Nothing leaves this computer.</p>
  </section>
  <section class="panel" id="h1b">
    <h2>Employer H-1B data</h2>
    ${d.h1b.years.length
      ? html`<table class="list compact"><thead><tr><th>Fiscal year</th><th>Employers</th><th>New-employment approvals</th></tr></thead>${d.h1b.years.map((y) => html`<tr><td>FY${y.year}</td><td>${y.employers.toLocaleString("en-US")}</td><td>${y.initial.toLocaleString("en-US")}</td></tr>`)}</table>`
      : html`<p class="muted">Not loaded. Sponsorship history fills in the work-authorisation score when a posting says nothing.</p>`}
    <div class="acts"><form method="post" action="/h1b/download" class="inline">${csrfField(ctx)}<button ${raw(d.h1b.busy ? "disabled" : "")}>${d.h1b.years.some((y) => y.full) ? "Check for newer approvals" : "Download from USCIS"}</button></form>
    ${d.h1b.files.length ? html`<form method="post" action="/h1b/import" class="inline">${csrfField(ctx)}<button class="ghost" ${raw(d.h1b.busy ? "disabled" : "")}>Import ${d.h1b.files.length} file${d.h1b.files.length === 1 ? "" : "s"} from data/h1b</button></form>` : ""}</div>
    <p class="muted small">Reads the newest fiscal year and the three before it, about 100 MB each; they are not kept. A CSV saved from the <a href="https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub" target="_blank" rel="noopener noreferrer">H-1B Employer Data Hub</a> works too: put it in data/h1b with the year in its name, then import.</p>
  </section>
  <section class="panel" id="uk">
    <h2>UK licensed sponsors</h2>
    <p class="muted">${d.uk ? `Loaded ${dayText(d.uk.at)}: ${d.uk.names.toLocaleString("en-US")} names.` : "Not loaded. UK jobs then show whether the employer may sponsor workers there."}</p>
    <div class="acts"><form method="post" action="/uk/download" class="inline">${csrfField(ctx)}<button ${raw(d.h1b.busy ? "disabled" : "")}>${d.uk ? "Update" : "Download"} from GOV.UK</button></form></div>
    <p class="muted small">The <a href="${UK_REGISTER_PAGE}" target="_blank" rel="noopener noreferrer">register of licensed sponsors</a> is updated often; the file is about 11 MB. Contains public sector information licensed under the Open Government Licence v3.0.</p>
  </section>
  <section class="panel" id="ie">
    <h2>Irish employment permits</h2>
    <p class="muted">${d.ie ? `Loaded ${dayText(d.ie.at)}: ${d.ie.names.toLocaleString("en-US")} employers, ${d.ie.period}.` : "Not loaded. Jobs in Ireland then show how many permits the employer was issued."}</p>
    <div class="acts"><form method="post" action="/ie/download" class="inline">${csrfField(ctx)}<button ${raw(d.h1b.busy ? "disabled" : "")}>${d.ie ? "Update" : "Download"} from enterprise.gov.ie</button></form></div>
    <p class="muted small">The <a href="${iePermitsPage(new Date().getFullYear())}" target="_blank" rel="noopener noreferrer">permit figures</a> are updated each month; the file is about 0.5 MB. Source: Department of Enterprise, Tourism and Employment, Ireland.</p>
  </section>
  <section class="panel" id="visa-filings">
    <h2>Employer visa filings</h2>
    ${d.lca.years.length
      ? html`<table class="list compact"><thead><tr><th>Fiscal year</th><th>Quarters</th><th>Employers</th></tr></thead>${d.lca.years.map((y) => html`<tr><td>FY${y.year}</td><td>${y.quarters.length === 4 ? "all four" : y.quarters.join(", ")}</td><td>${y.employers.toLocaleString("en-US")}</td></tr>`)}</table>${d.lca.newer ? html`<p class="small">A newer quarter has probably been published.</p>` : ""}`
      : html`<p class="muted">Not loaded. These show which employers are sponsoring now, including companies too young for the H-1B files, and what they pay for similar roles.</p>`}
    <div class="acts"><form method="post" action="/lca/download" class="inline">${csrfField(ctx)}<button ${raw(d.h1b.busy ? "disabled" : "")}>${d.lca.years.length ? "Check for newer filings" : "Download the newest year"}</button></form>
    ${d.lca.files.length ? html`<form method="post" action="/lca/import" class="inline">${csrfField(ctx)}<button class="ghost" ${raw(d.h1b.busy ? "disabled" : "")}>Import ${d.lca.files.length} file${d.lca.files.length === 1 ? "" : "s"} from data/lca</button></form>` : ""}</div>
    <p class="muted small">From the U.S. Labor Department. A year is four files of about 80 MB each and takes a few minutes to download and read; the app is slow to answer meanwhile. If the download fails, save every <b>LCA_Disclosure_Data_FY&lt;year&gt;_Q&lt;quarter&gt;.xlsx</b> of the year from the department's <a href="${LCA_PAGE}" target="_blank" rel="noopener noreferrer">Performance Data</a> page in data/lca, then import.</p>
  </section></div>
</div>`;
  return layout(ctx, "Job sources", body);
}

export const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");

export function segmentTable(title: string, segs: Segment[]): Raw {
  return html`<section class="panel"><h2>${title}</h2>
    ${segs.length
      ? html`<table class="list compact"><thead><tr><th></th><th>Applied</th><th>Heard back</th><th>Interviewed</th></tr></thead>
        ${segs.map((s) => html`<tr><td>${s.label}</td><td>${s.applied}</td><td>${s.responded} <span class="muted">${pct(s.responded, s.applied)}</span></td><td>${s.interviewed} <span class="muted">${pct(s.interviewed, s.applied)}</span></td></tr>`)}</table>`
      : html`<p class="muted">No applications yet.</p>`}
  </section>`;
}

export function gapsPanel(g: SkillGaps): Raw {
  return html`<section class="panel" id="gaps"><h2>Skills postings ask that you lack</h2>
  ${g.gaps.length
    ? html`<p class="muted small">From ${g.read} roles Claude has read, leaving out dismissed ones: skills named by two or more that neither your profile nor your master resume mentions. If you have one, add it to your <a href="/profile">profile</a>.</p>
      <div class="scroll"><table class="list compact"><thead><tr><th>Skill</th><th>Roles</th><th>Must-have</th><th>For example</th></tr></thead>
      ${g.gaps.map((x) => html`<tr><td><strong>${x.skill}</strong></td><td>${x.jobs}</td><td>${x.must || ""}</td><td class="small">${x.examples.map((e, i) => html`${i ? " · " : ""}<a href="/job/${e.jobId}">${e.company}</a>`)}</td></tr>`)}</table></div>`
    : html`<p class="muted">${g.read
        ? g.read === 1 ? "Claude has read only one role so far, and it takes two to compare." : `No skill you lack appears in two or more of the ${g.read} roles read so far.`
        : "Nothing to compare yet. Read requirements on job pages, or run ai-read, to see which skills keep coming up."}</p>`}
  </section>`;
}

export function wordingPanel(w: Wording): Raw | string {
  if (!w.checked) return "";
  return html`<section class="panel" id="wording"><h2>Skills your resume leaves unsaid</h2>
  ${w.gaps.length
    ? html`<p class="muted small">From ${w.checked} open roles you saved, started or match strongly: profile skills that two or more postings name and your master resume does not say in those words. Screening searches often look for the exact term.</p>
      <div class="scroll"><table class="list compact"><thead><tr><th>Posting says</th><th>Your resume says</th><th>Roles</th><th>For example</th></tr></thead>
      ${w.gaps.map((g) => html`<tr><td><strong>${g.term}</strong></td><td>${g.resume ?? html`<span class="muted">nothing</span>`}</td><td>${g.jobs}</td><td class="small">${g.examples.map((e, i) => html`${i ? " · " : ""}<a href="/job/${e.jobId}">${e.company}</a>`)}</td></tr>`)}</table></div>`
    : html`<p class="muted">Your resume states every profile skill that two or more of ${w.checked} open roles name.</p>`}
  </section>`;
}

export function yieldPanel(rows: SourceYield[], alertScore: number) {
  if (!rows.length) return "";
  const quiet = rows.filter((r) => !r.note && !r.matches && !r.saved && !r.dismissed && !r.applied);
  const table = (some: SourceYield[]) => html`<table class="list compact"><tr><th>Source</th><th>Seen</th><th>Only here</th><th>Scored ${alertScore}+</th><th>Saved</th><th>Dismissed</th><th>Applied</th><th>Heard back</th><th>Interviewed</th></tr>
  ${some.map((r) => html`<tr><td class="full">${r.name}${r.note ? html`<div class="muted small">${r.note}</div>` : ""}</td><td>${r.listed}</td><td>${r.onlyHere}</td><td>${r.matches}</td><td>${r.saved}</td><td>${r.dismissed}</td><td>${r.applied}</td><td>${r.responded}</td><td>${r.interviewed}</td></tr>`)}</table>`;
  return html`<section class="panel">
  <p class="muted small">Every job seen from the sources you watch now, closed ones included. "Only here" leaves out roles shown from another source. Change what is watched on <a href="/sources">Sources</a>.</p>
  ${rows.length > quiet.length ? table(rows.filter((r) => !quiet.includes(r))) : ""}
  ${quiet.length ? html`<details><summary>${quiet.length} with nothing scored ${alertScore} or more, saved or applied to yet</summary>${table(quiet)}</details>` : ""}
</section>`;
}

export function endingsPanel(e: Endings): Raw | string {
  if (!e.byStage.some((s) => s.rejected || s.ghosted || s.withdrawn)) return "";
  return html`<section class="panel" id="endings"><h2>Where applications end</h2>
  <table class="list compact"><tr><th></th><th>Rejected</th><th>No response</th><th>Withdrawn</th></tr>
  ${e.byStage.map((s) => html`<tr><td>${s.label}</td><td>${s.rejected}</td><td>${s.ghosted}</td><td>${s.withdrawn}</td></tr>`)}</table>
  ${e.byReason.length
    ? html`<h3>Reasons given for rejections</h3><table class="list compact"><tr><th>Reason</th><th>Rejections</th><th>Before any screen</th></tr>
      ${e.byReason.map((r) => html`<tr><td>${r.label}</td><td>${r.count}</td><td>${r.beforeScreen}</td></tr>`)}</table>`
    : ""}
  ${e.unrecorded.length
    ? html`<p class="muted small">No reason recorded yet: ${e.unrecorded.slice(0, 8).map((u, i) => html`${i ? " · " : ""}<a href="/job/${u.jobId}#ending">${u.company}</a>`)}${e.unrecorded.length > 8 ? ` and ${e.unrecorded.length - 8} more` : ""}.</p>`
    : ""}
  </section>`;
}

export function questionsPanel(rows: AskedQuestion[], stories: Story[]): Raw | string {
  if (!rows.length) return "";
  return html`<section class="panel" id="questions"><h2>Questions you have been asked <span class="count">${rows.length}</span></h2>
  <p class="muted small">Written down on a job's interviews, the most often asked first${rows.length > 30 ? "; the top 30 are shown" : ""}.</p>
  <table class="list compact"><tr><th>Question</th><th>Times</th><th>Rounds</th><th>Last asked</th></tr>
  ${rows.slice(0, 30).map((q) => html`<tr><td class="full">${q.question}<span class="small">${answerWith(q.question, stories)}</span></td><td>${q.times}</td><td class="small">${q.kinds.map((k) => INTERVIEW_KINDS[k]).join(", ")}</td><td class="small"><a href="/job/${q.last.jobId}#interviews">${q.last.company}</a></td></tr>`)}</table>
</section>`;
}

export function reviewPanel(r: Review) {
  const rows: [string, (w: Review["weeks"][number]) => number][] = [["Applied", (w) => w.applied], ["Heard back", (w) => w.heardBack], ["Reached an interview", (w) => w.interviews], ["Offers", (w) => w.offers], ["Rejections", (w) => w.rejections]];
  return html`<section class="panel">
  ${r.reading.length ? html`<p>${r.reading.join(" ")}</p>` : html`<p class="muted small">Nothing recorded in these weeks yet.</p>`}
  <table class="list compact"><tr><th></th>${r.weeks.map((w, i) => html`<th class="nowrap">${i === 0 ? "This week" : `Week of ${dayText(w.week)}`}</th>`)}</tr>
    ${rows.map(([label, get]) => html`<tr><td>${label}</td>${r.weeks.map((w) => html`<td>${get(w)}</td>`)}</tr>`)}</table>
  <p class="muted small">An answer is the first screen, interview, offer or rejection after applying, counted in the week it came. Weeks start on Monday.</p>
</section>`;
}

export interface CompanyData {
  muted?: boolean | undefined;
  name: string;
  view: CompanyView;
  contacts: Connection[];
  interviews: (Interview & { jobId: number; title: string })[];
  sponsor: SponsorRecord;
  /** As on a job, when the company has UK openings. */
  uk?: { found: UkSponsorFound | null | undefined } | undefined;
  ie?: { found: IePermitsFound | null | undefined } | undefined;
  needsSponsorship: boolean;
  /** The company's own job board is one of the watched ones. */
  watched: boolean;
  /** List every open role, not only the best few. */
  allRoles: boolean;
}

/** The open roles a company page starts with. */
const ROLES_SHOWN = 10;

function patternPanel(v: CompanyView): Raw {
  const p = v.pattern;
  return html`<h3>Posting pattern</h3>
  <ul class="related">
    <li>${p.medianDays !== null
      ? html`Roles that closed had been listed a median of <b>${p.medianDays} day${p.medianDays === 1 ? "" : "s"}</b> <span class="muted small">(${p.closed} closed roles)</span>`
      : html`<span class="muted">Too few closed roles to say how long a posting lasts (${p.closed} of ${LIFETIME_SAMPLE} needed).</span>`}</li>
    <li>${p.recent} new role${p.recent === 1 ? "" : "s"} in the last ${RECENT_DAYS} days</li>
    ${p.reposted ? html`<li>${p.reposted} open role${p.reposted === 1 ? " was" : "s were"} listed before and listed again</li>` : ""}
  </ul>
  <p class="muted small">From watched company boards, counting only roles that appeared after a board was first read.</p>`;
}

/** The first cap-exempt sign among the employer's stored roles, else what its name alone says. */
function companyCapLine(name: string, v: CompanyView): Raw | string {
  const jobs = [...v.open, ...v.tracked.map((r) => r.job)];
  const sign = jobs.length
    ? jobs.map((j) => capExempt(j)).find((c) => c !== null)
    : capExempt({ company: name, title: "", description: "", visa: { status: "unknown", evidence: [], everify: false } });
  if (!sign) return "";
  return html`<p class="small"><span class="badge">May be cap-exempt</span> Such an employer can file H-1B at any time of year, without the lottery. ${sign.reason}${sign.quote ? `: “${sign.quote}”` : ""}. Confirm with the employer.</p>`;
}

export function companyPage(ctx: PageContext, d: CompanyData): string {
  const v = d.view;
  const self = `/company?${new URLSearchParams({ name: d.name })}`;
  const roles = sameRoles(v.open);
  const list = onePerRole(v.open, roles);
  const shown = d.allRoles ? list : list.slice(0, ROLES_SHOWN);
  const body = html`
<div class="company-lines">
  <p class="muted">${v.open.length} open role${v.open.length === 1 ? "" : "s"} · ${v.tracked.length} in your applications${v.dismissed ? ` · ${v.dismissed} dismissed` : ""} · <a href="/?${new URLSearchParams({ view: "all", q: `company:"${d.name.replaceAll('"', "")}"` }).toString()}">See them in Jobs</a></p>
  ${companyWords(v.open)}
  ${d.needsSponsorship ? companyCapLine(d.name, v) : ""}
  ${d.watched ? "" : html`<p class="muted small">You don't watch this company's own job board. ${findBoard(d.name)}</p>`}
  ${muteLine(ctx, d.name, d.muted ?? false, self)}
</div>
<div class="cols">
  <section class="panel">
    <h2>Open roles <span class="count">${v.open.length}</span></h2>
    ${v.open.length
      ? html`${shown.map((j) => jobLine(j, false, alsoIn((roles.get(j.id) ?? []).filter((x) => x.id !== j.id), j.locationText)))}
        ${shown.length < list.length ? html`<p><a class="button" href="${self}&amp;roles=all">Show all roles</a></p>` : ""}`
      : html`<p class="muted">No open roles are stored.</p>`}
    ${patternPanel(v)}
  </section>
  <section class="panel">
    <h2>Your history here <span class="count">${v.tracked.length}</span></h2>
    ${companyLimit(v)}
    ${v.notes.map((n) => html`<p class="small warn">${n}</p>`)}
    ${v.tracked.length
      ? html`<ul class="related">${v.tracked.map(
          (r) => html`<li><a href="/job/${r.job.id}">${r.job.title}</a> ${stageBadge(r.job.stage!)} <span class="muted small">${r.appliedAt ? `applied ${dayText(r.appliedAt)}` : ""}${r.job.closedAt ? `${r.appliedAt ? " · " : ""}posting closed` : ""}</span></li>`,
        )}</ul>`
      : html`<p class="muted">Nothing saved or applied to yet.</p>`}
    ${d.interviews.length
      ? html`<h3>Interviews</h3><ul class="related">${d.interviews.map((i) => html`<li>${interviewWhen(i.at)} · ${INTERVIEW_KINDS[i.kind]} · <a href="/job/${i.jobId}#interviews">${i.title}</a>${i.outcome ? html` <span class="badge muted">${INTERVIEW_OUTCOMES[i.outcome]}</span>` : ""}</li>`)}</ul>`
      : ""}
    ${d.contacts.length
      ? html`<h3>People you know here <span class="count">${d.contacts.length}</span></h3>
        <ul class="related">${d.contacts.slice(0, 20).map((c) => html`<li>${c.url ? html`<a href="${safeUrl(c.url)}" target="_blank" rel="noopener noreferrer">${c.name}</a>` : c.name}${c.title ? html` <span class="muted">· ${c.title}</span>` : ""}${c.alumni ? html` <span class="badge">Alumni</span>` : ""}${c.referral ? html` <span class="badge accent">Referral: ${c.referral}</span>` : ""}</li>`)}</ul>
        <p class="muted small">${ctx.people ? "To ask someone, open one of the jobs above." : "Referral notes are on each job's page."}</p>`
      : ""}
    ${sponsorSection(ctx, null, d.sponsor)}
    ${d.uk ? ukSection(d.uk.found) : ""}
    ${d.ie ? ieSection(d.ie.found) : ""}
  </section>
</div>`;
  return layout(ctx, d.name, body);
}

export function errorPage(ctx: PageContext, status: number, message: string | Raw): string {
  return layout(ctx, `Error ${status}`, html`<section class="panel"><h2>${status}</h2><p>${message}</p><p><a href="/today">Back to Today</a></p></section>`);
}
