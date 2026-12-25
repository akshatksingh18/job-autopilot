// The daily digest: what needs attention today, from data the app already has. Pure functions;
// the server and CLI pass in the store's lists.

import { closeout, type Closeout } from "./closeout.ts";
import { decision } from "./decision.ts";
import type { AppHistory } from "./insights.ts";
import { computeInsights, stageWaits } from "./insights.ts";
import type { JobRecord } from "./types.ts";
import type { FollowUp } from "./export.ts";
import type { Notice } from "../notify.ts";
import { localStamp, INTERVIEW_KINDS, whenLabel, weekProgress, type UpcomingInterview } from "./interviews.ts";
import { nudges, type Nudge } from "./cadence.ts";
import { daysUntil, type OfferRow } from "./offers.ts";
import { deadlineLabel, jobDeadline } from "./deadline.ts";
import { problemText, type BoardProblem } from "./boardhealth.ts";
import { waitingToApply, type Waiting } from "./queue.ts";
import { dayOf, localDay } from "./day.ts";
import type { ChangedPosting } from "./snapshot.ts";
import { startLines, startPlan, type StartPlan } from "./startby.ts";
import { newJob, newJobLines, type NewJob } from "./newjob.ts";
import { reaches } from "./fitwords.ts";
import { alsoIn, onePerRole, sameRoles } from "./roles.ts";

/** Unsaved matches this close to their stated deadline are listed whatever the window. */
const CLOSING_DAYS = 7;

export interface Closing {
  job: JobRecord;
  date: string;
  days: number;
}

export interface Digest {
  since: string;
  /** Open, untriaged jobs first seen since `since`, scoring at least the alert score, best first, each role once. */
  newMatches: JobRecord[];
  /** Where else a new match is posted, by job id: "also in Austin, TX". */
  newAlsoIn: Map<number, string>;
  /** Untriaged matches whose stated deadline is within a week, soonest first, apart from `newMatches`. */
  closing: Closing[];
  /** Saved or started jobs left unapplied, best first. */
  toApply: Waiting[];
  /** Follow-ups dated today or earlier, apart from jobs already under `toApply`. */
  followUpsDue: FollowUp[];
  /** Quiet applications that merit a nudge (applied 7+ days, screening 7+, interviewing 5+), longest first. */
  quiet: Nudge[];
  /** Applied jobs with no news for `staleDays` and no follow-up ahead. */
  stale: AppHistory[];
  /** Saved or in-progress jobs whose posting closed since `since`. */
  closedTracked: JobRecord[];
  /** Interviews from the start of today to a week ahead, soonest first. */
  interviewsSoon: UpcomingInterview[];
  /** Ids of interviews booked over another one. */
  overlapping: Set<number>;
  /** Applications since Monday against the weekly goal (0 = none). */
  week: { applied: number; goal: number; since: string };
  /** Open offers (stage Offer) whose decision deadline is from today to a week ahead, soonest first. */
  offerDeadlines: OfferRow[];
  /** Other applications at screening or interviewing while an offer waits for an answer. */
  racing: number;
  /** Interviews in the past two weeks with no outcome recorded, oldest first. */
  awaitingOutcome: UpcomingInterview[];
  /** Watched boards that keep failing or have listed nothing for weeks. */
  boards: BoardProblem[];
  /** Applications whose posting was edited or listed again since it was last looked at. */
  changed: ChangedPosting[];
  /** Live applications left to withdraw after accepting an offer; they are not chased elsewhere. */
  closeout: Closeout | undefined;
  /** Where things stand against the latest day you can start, when the profile has one. */
  start: StartPlan | undefined;
  /** Steps before starting an accepted job, counted from the offer's start date. */
  newJob: NewJob | undefined;
}

export interface DigestInput {
  /** Open, non-duplicate jobs (any stage). */
  open: JobRecord[];
  /** Saved and applying jobs including closed ones. */
  tracked: JobRecord[];
  followUps: FollowUp[];
  histories: AppHistory[];
  alertScore: number;
  staleDays: number;
  /** Interviews from the start of today to a week ahead (the store filters by local time). */
  interviews: UpcomingInterview[];
  /** Overlaps among all recorded interviews, by interview id. */
  clashes?: Map<number, unknown> | undefined;
  weeklyGoal: number;
  offers: OfferRow[];
  /** Past interviews with no outcome (the store filters by local time). */
  awaiting: UpcomingInterview[];
  boards?: BoardProblem[] | undefined;
  changed?: ChangedPosting[] | undefined;
  /** How many contacts the user has at a company. */
  peopleAt?: ((company: string) => number) | undefined;
  /** Today's local date, YYYY-MM-DD. */
  today: string;
  /** The latest day you can start work. */
  startBy?: string | undefined;
}

/** Where a digest starts: the last one, capped to the past week, or the past day when there was none. */
export function digestSince(last: string | undefined, now = Date.now()): string {
  const day = now - 86_400_000;
  const week = now - 7 * 86_400_000;
  const t = last ? Date.parse(last) : NaN;
  return new Date(Number.isFinite(t) ? Math.min(Math.max(t, week), now) : day).toISOString();
}

/** Applications without news: worth a check-in, or silent so long that no answer is likely. Not those to withdraw. */
export function withoutNews(histories: AppHistory[], staleDays: number, now = Date.now()): { quiet: Nudge[]; stale: AppHistory[] } {
  const leaving = new Set(closeout(histories, now)?.others.map((h) => h.jobId));
  return {
    quiet: nudges(histories, { now, staleDays, waits: stageWaits(histories) }).filter((n) => !leaving.has(n.history.jobId)),
    stale: computeInsights(histories, { now, staleDays }).stale.filter((h) => !leaving.has(h.jobId)),
  };
}

export function buildDigest(input: DigestInput, since: string, now = Date.now()): Digest {
  const today = localDay(new Date(now));
  const toApply = waitingToApply(input.tracked, input.histories, { now, today, peopleAt: input.peopleAt });
  const queued = new Set(toApply.map((w) => w.job.id));
  const leftover = closeout(input.histories, now);
  const leaving = new Set(leftover?.others.map((h) => h.jobId));
  const silence = withoutNews(input.histories, input.staleDays, now);
  const silent = new Set(silence.stale.map((h) => h.jobId));
  const matches = input.open.filter((j) => !j.stage && j.score && reaches(j, input.alertScore));
  const added = matches.filter((j) => j.firstSeen >= since).sort((a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0));
  // A role you already keep or applied to in one city is not news in another.
  const roles = sameRoles([...added, ...input.open.filter((j) => j.stage && j.stage !== "dismissed")]);
  const newMatches = onePerRole(added.filter((j) => !roles.get(j.id)?.some((r) => r.stage)), roles);
  const newAlsoIn = new Map(newMatches.flatMap((j) => (roles.has(j.id) ? [[j.id, alsoIn(roles.get(j.id)!.filter((r) => r.id !== j.id), j.locationText)] as const] : [])));
  const fresh = new Set(added.map((j) => j.id));
  const closing = matches
    .flatMap((job) => {
      const deadline = fresh.has(job.id) ? undefined : jobDeadline(job);
      const days = deadline ? daysUntil(deadline.date, input.today) : -1;
      return deadline && days >= 0 && days <= CLOSING_DAYS ? [{ job, date: deadline.date, days }] : [];
    })
    .sort((a, b) => a.days - b.days || (b.job.score?.total ?? 0) - (a.job.score?.total ?? 0));
  return {
    since,
    toApply,
    newMatches,
    newAlsoIn,
    closing,
    followUpsDue: input.followUps.filter((f) => f.date <= today && !queued.has(f.jobId) && !leaving.has(f.jobId) && !silent.has(f.jobId)),
    ...silence,
    closeout: leftover,
    start: startPlan(input.startBy, input.today, input.histories, input.offers),
    newJob: newJob(input.offers, input.today),
    closedTracked: input.tracked.filter((j) => j.closedAt !== null && j.closedAt >= since && j.duplicateOf === null),
    // A finished assessment is no longer ahead, even before its due time.
    interviewsSoon: input.interviews.filter((i) => !(i.kind === "assessment" && i.outcome)),
    overlapping: new Set(input.clashes?.keys()),
    week: weekProgress(input.histories, input.weeklyGoal, new Date(now)),
    offerDeadlines: input.offers
      .filter((o) => o.stage === "offer" && o.deadline !== null && !leaving.has(o.jobId) && daysUntil(o.deadline, input.today) <= 7)
      .sort((a, b) => (a.deadline! < b.deadline! ? -1 : a.deadline! > b.deadline! ? 1 : 0)),
    racing: decision(input.offers, input.histories, input.interviews, input.today, now)?.others.length ?? 0,
    awaitingOutcome: input.awaiting,
    boards: input.boards ?? [],
    changed: input.changed ?? [],
  };
}

export const racingText = (n: number) => `${n} other process${n === 1 ? " is" : "es are"} still under way.`;

export const digestEmpty = (d: Digest) =>
  !d.newMatches.length && !d.followUpsDue.length && !d.quiet.length && !d.stale.length && !d.closedTracked.length && !d.interviewsSoon.length &&
  !d.offerDeadlines.length && !d.awaitingOutcome.length && !d.boards.length && !d.toApply.length && !d.changed.length && !d.closing.length && !d.closeout;

/** A desktop notification for the digest; undefined when there is nothing to say. */
export function digestNotice(d: Digest, url?: string): Notice | undefined {
  if (digestEmpty(d)) return undefined;
  const parts = [
    d.closeout ? `${d.closeout.others.length} application${d.closeout.others.length === 1 ? "" : "s"} to withdraw` : "",
    d.offerDeadlines.length ? `${d.offerDeadlines.length} offer deadline${d.offerDeadlines.length === 1 ? "" : "s"}` : "",
    d.interviewsSoon.length ? `${d.interviewsSoon.length} interview${d.interviewsSoon.length === 1 ? "" : "s"} this week` : "",
    d.newMatches.length ? `${d.newMatches.length} new match${d.newMatches.length === 1 ? "" : "es"}` : "",
    d.closing.length ? `${d.closing.length} match${d.closing.length === 1 ? "" : "es"} closing soon` : "",
    d.followUpsDue.length ? `${d.followUpsDue.length} follow-up${d.followUpsDue.length === 1 ? "" : "s"} due` : "",
    d.toApply.length ? `${d.toApply.length} saved job${d.toApply.length === 1 ? "" : "s"} to apply to` : "",
    d.closedTracked.length ? `${d.closedTracked.length} saved job${d.closedTracked.length === 1 ? "" : "s"} closed` : "",
    d.changed.length ? `${d.changed.length} posting${d.changed.length === 1 ? "" : "s"} changed` : "",
    d.quiet.length ? `${d.quiet.length} quiet application${d.quiet.length === 1 ? "" : "s"}` : "",
    d.stale.length ? `${d.stale.length} likely ghosted` : "",
    d.awaitingOutcome.length ? `${d.awaitingOutcome.length} interview outcome${d.awaitingOutcome.length === 1 ? "" : "s"} to record` : "",
    d.boards.length ? `${d.boards.length} board${d.boards.length === 1 ? "" : "s"} to check` : "",
  ].filter(Boolean);
  const lines = [
    ...d.offerDeadlines.slice(0, 1).map((o) => `Offer deadline ${o.deadline}: ${o.company}`),
    ...d.interviewsSoon.slice(0, 2).map((i) => `${whenLabel(i)}: ${INTERVIEW_KINDS[i.kind]}, ${i.company}${d.overlapping.has(i.id) ? " (overlaps another)" : ""}`),
    ...d.changed.slice(0, 1).map((c) => `Posting changed: ${c.title} — ${c.company}`),
    ...d.closing.slice(0, 1).map((c) => `${deadlineLabel(c.days)}: ${c.job.title} — ${c.job.company}`),
    ...d.followUpsDue.slice(0, 2).map((f) => `Follow up: ${f.title} — ${f.company}`),
    ...d.newMatches.slice(0, 2).map((j) => `${j.score?.total ?? "–"} · ${j.title} — ${j.company}`),
    ...d.toApply.slice(0, 1).map((w) => `Apply: ${w.job.title} — ${w.job.company}`),
    ...d.closedTracked.slice(0, 1).map((j) => `Closed: ${j.title} — ${j.company}`),
  ];
  return { title: `Today: ${parts.join(", ")}`, body: lines.slice(0, 4).join("\n"), url };
}

/** Plain-text digest for the terminal. */
export function digestText(d: Digest): string {
  const start = d.start ? startLines(d.start, localDay()) : [];
  const starting = d.newJob ? ["", "Starting your new job:", ...newJobLines(d.newJob).map((l) => `  ${l}`)] : [];
  if (digestEmpty(d)) return [`Nothing needs you since ${localStamp(new Date(d.since)).replace("T", " ")}.${d.week.goal ? ` This week: ${d.week.applied} of ${d.week.goal} applications.` : ""}`, ...start, ...starting].join("\n");
  const out: string[] = [];
  const section = (title: string, rows: string[]) => rows.length && out.push(`${title} (${rows.length})`, ...rows.slice(0, 15).map((r) => `  ${r}`), "");
  section("To withdraw after accepting an offer", (d.closeout?.others ?? []).map((h) => `${h.title} — ${h.company}  #${h.jobId}`));
  section("Offer deadlines", d.offerDeadlines.map((o) => `${o.deadline}  ${o.title} — ${o.company}  #${o.jobId}`));
  if (d.offerDeadlines.length && d.racing) out.splice(-1, 0, `  ${racingText(d.racing)}`);
  section("Interviews this week", d.interviewsSoon.map((i) => `${whenLabel(i)}  ${INTERVIEW_KINDS[i.kind]}: ${i.title} — ${i.company}  #${i.jobId}${d.overlapping.has(i.id) ? "  (overlaps another)" : ""}`));
  section("Changed since you applied", d.changed.map((c) => `${c.title} — ${c.company}  #${c.jobId}: ${c.summary}`));
  section("Follow-ups due", d.followUpsDue.map((f) => `${f.date}  ${f.title} — ${f.company}  #${f.jobId}`));
  section("New matches", d.newMatches.map((j) => `${String(j.score?.total ?? "-").padStart(3)}  ${j.title} — ${j.company}${d.newAlsoIn.has(j.id) ? ` (${d.newAlsoIn.get(j.id)})` : ""}  #${j.id}`));
  section("Closing soon, not saved", d.closing.map((c) => `${c.date}  ${c.job.title} — ${c.job.company}  #${c.job.id}`));
  section("Saved, not applied yet", d.toApply.map((w) => `${w.days}d waiting  ${w.job.title} — ${w.job.company}  #${w.job.id}`));
  section("Quiet applications", d.quiet.map((n) => `${n.quietDays}d quiet  ${n.history.title} — ${n.history.company}  #${n.history.jobId}`));
  section("Saved jobs that closed", d.closedTracked.map((j) => `${j.title} — ${j.company}  #${j.id}`));
  section("Likely ghosted", d.stale.map((h) => `since ${dayOf(h.updatedAt)}  ${h.title} — ${h.company}  #${h.jobId}`));
  section("Interview outcomes to record", d.awaitingOutcome.map((i) => `${whenLabel(i)}  ${INTERVIEW_KINDS[i.kind]}: ${i.title} — ${i.company}  #${i.jobId}`));
  section("Boards to check", d.boards.map((b) => `${b.name} (${b.key}): ${problemText(b)}`));
  if (d.week.goal) out.push(`This week: ${d.week.applied} of ${d.week.goal} applications.`);
  out.push(...start);
  out.push(...starting);
  return out.join("\n").trimEnd();
}

/** True when the daily digest is due: notifications on, the hour reached, and none shown today. */
export function digestDue(opts: { hour: number | null; notify: boolean; lastDay: string | undefined; now: Date }): boolean {
  if (!opts.notify || opts.hour === null) return false;
  return opts.now.getHours() >= opts.hour && opts.lastDay !== localDay(opts.now);
}
