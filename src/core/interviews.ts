// Interview rounds per job and the weekly application goal. Pure functions; times are the user's
// local wall-clock time ("YYYY-MM-DDTHH:MM"), as typed into the form and shown in calendars.
import type { AppHistory } from "./insights.ts";
import type { Stage } from "./types.ts";
import { convertStamp, isZone, localZone, ZONES } from "./zones.ts";

export const INTERVIEW_KINDS = {
  assessment: "Online assessment",
  screen: "Recruiter screen",
  hiring_manager: "Hiring manager",
  technical: "Technical",
  onsite: "Onsite or loop",
  final: "Final",
  other: "Other",
} as const;
export type InterviewKind = keyof typeof INTERVIEW_KINDS;

export const INTERVIEW_OUTCOMES = { done: "Done, waiting to hear", passed: "Passed", rejected: "Not moving on", cancelled: "Cancelled" } as const;
export type InterviewOutcome = keyof typeof INTERVIEW_OUTCOMES;

export interface InterviewInput {
  /** Local time, YYYY-MM-DDTHH:MM. */
  at: string;
  minutes: number;
  kind: InterviewKind;
  withWhom: string;
  location: string;
  notes: string;
  /** The zone the time was given in, when it is not the computer's; `at` is already converted. */
  zone?: string;
}

export interface Interview extends InterviewInput {
  id: number;
  jobId: number;
  outcome: InterviewOutcome | null;
  /** Questions the interviewers asked, written down afterwards. */
  asked: string[];
}

export interface UpcomingInterview extends Interview {
  title: string;
  company: string;
}

/** A validated interview from form fields, or an error message. */
export function parseInterview(f: { get(name: string): string | null }): InterviewInput | string {
  const date = f.get("date") ?? "";
  const time = f.get("time") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return "Pick a date for the interview.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "Pick a time for the interview.";
  const kind = f.get("kind") ?? "";
  if (!(kind in INTERVIEW_KINDS)) return "Pick the kind of interview.";
  const minutes = Number(f.get("minutes") || 45);
  const given = f.get("zone");
  const zone = isZone(given) && given !== localZone() ? given : undefined;
  return {
    at: zone ? convertStamp(`${date}T${time}`, zone, undefined) : `${date}T${time}`,
    ...(zone ? { zone } : {}),
    minutes: Number.isFinite(minutes) ? Math.max(5, Math.min(600, Math.round(minutes))) : 45,
    kind: kind as InterviewKind,
    withWhom: (f.get("with") ?? "").trim().slice(0, 200),
    location: (f.get("location") ?? "").trim().slice(0, 500),
    notes: (f.get("notes") ?? "").trim().slice(0, 5000),
  };
}

const EARLY: (Stage | undefined)[] = [undefined, "saved", "applying", "applied"];

/**
 * The stage a newly scheduled interview moves the job to, or undefined to leave it: a recruiter
 * screen or an online assessment means Screening, anything else Interviewing; never backwards, never
 * past an outcome.
 */
export function stageAfterScheduling(kind: InterviewKind, current: Stage | undefined): Stage | undefined {
  if (kind === "screen" || kind === "assessment") return EARLY.includes(current) ? "screening" : undefined;
  return EARLY.includes(current) || current === "screening" ? "interviewing" : undefined;
}

export function localStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Whether it has ended by this local time; an assessment ends when it is due. */
export const isOver = (i: Pick<Interview, "at" | "minutes" | "kind">, now: string): boolean =>
  Date.parse(`${i.at}:00Z`) + (i.kind === "assessment" ? 0 : i.minutes * 60_000) <= Date.parse(`${now}:00Z`);

/** Monday 00:00 local time of the week containing `now`. */
export function weekStart(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Applications first marked applied since Monday, against the weekly goal (0 = no goal). */
export function weekProgress(histories: AppHistory[], goal: number, now: Date): { applied: number; goal: number; since: string } {
  const since = weekStart(now).toISOString();
  return { applied: histories.filter((h) => h.appliedAt !== null && h.appliedAt >= since).length, goal, since };
}

/** An assessment's time is when it is due, not when it starts. */
export const whenLabel = (i: Pick<Interview, "at" | "kind">): string => `${i.kind === "assessment" ? "due " : ""}${interviewWhen(i.at)}`;

/** The time as the employer gave it, when that was in another zone; otherwise empty. */
export function theirTime(i: Pick<InterviewInput, "at" | "zone">): string {
  return isZone(i.zone) ? `${interviewWhen(convertStamp(i.at, undefined, i.zone))} ${ZONES[i.zone]} time` : "";
}

/** "Tue, Jan 6, 2:30 PM", with the year when it is not this one. */
export function interviewWhen(at: string, now = new Date()): string {
  const year = at.startsWith(`${now.getFullYear()}-`) ? {} : { year: "numeric" as const };
  return new Date(`${at}:00Z`).toLocaleString("en-US", { ...year, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}
