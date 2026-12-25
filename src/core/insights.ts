// Pipeline analytics: funnel, response rates by segment, time to first response, stale applications.
// Pure functions over application histories so they are easy to test.

import type { Stage, VisaStatus } from "./types.ts";
import { IMPORT_UNDATED_NOTE } from "./applications.ts";
import { addDays, dayOf, localDay, mondayOf } from "./day.ts";

export interface AppHistory {
  jobId: number;
  title: string;
  company: string;
  source: string;
  score: number | null;
  visa: VisaStatus;
  /** New-employment H-1B approvals in the employer's latest matched year, if any data matched. */
  sponsorInitial: number | null;
  stage: Stage;
  appliedAt: string | null;
  updatedAt: string;
  nextActionAt: string | null;
  /** Local time of the latest interview with no outcome recorded. */
  round?: string | null | undefined;
  events: { stage: string; at: string; note?: string | null }[];
  /** When the source published the posting, if it said. */
  listedAt?: string | null | undefined;
  /** The resume version first recorded as sent for this job, if any. */
  resumeVersion?: string | null | undefined;
  /** The day the employer said you would hear by, if recorded. */
  hearBy?: string | null | undefined;
  /** How soon the posting says applicants hear back. */
  replyWithin?: { days: number; label: string } | null | undefined;
  /** Who you are dealing with there, if recorded. */
  contactName?: string | undefined;
}

/** A check-in this many days late was dropped, not planned: the silence speaks for itself again. */
const MISSED_CHECK_IN_DAYS = 7;

/** Stages that mean the employer answered (a human screen, an interview, an offer or a rejection). */
const RESPONSE_STAGES = new Set(["screening", "interviewing", "offer", "accepted", "rejected"]);
const INTERVIEW_STAGES = new Set(["interviewing", "offer", "accepted"]);
const FUNNEL: { key: string; label: string; stages: string[] }[] = [
  { key: "applied", label: "Applied", stages: ["applied", "screening", "interviewing", "offer", "accepted", "rejected", "ghosted"] },
  { key: "response", label: "Heard back", stages: [...RESPONSE_STAGES] },
  { key: "screening", label: "Screened or further", stages: ["screening", "interviewing", "offer", "accepted"] },
  { key: "interviewing", label: "Interviewed", stages: [...INTERVIEW_STAGES] },
  { key: "offer", label: "Offer", stages: ["offer", "accepted"] },
];

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  /** Share of applied, 0–1. */
  rate: number;
}

export interface Segment {
  label: string;
  applied: number;
  responded: number;
  interviewed: number;
}

export interface StageWait {
  from: string;
  to: string;
  median: number;
  cases: number;
}

const WAIT_STEPS: [string, string][] = [["applied", "screening"], ["screening", "interviewing"], ["interviewing", "offer"]];

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};

/** Median days from first reaching one stage to first reaching the next, over applications that did both in order. */
export function stageWaits(apps: AppHistory[]): StageWait[] {
  const out: StageWait[] = [];
  for (const [from, to] of WAIT_STEPS) {
    const waits: number[] = [];
    for (const h of apps) {
      const dated = (stage: string) => h.events.filter((e) => e.stage === stage && e.note !== IMPORT_UNDATED_NOTE).map((e) => e.at).sort()[0];
      const a = from === "applied" ? firstAppliedAt(h) : dated(from);
      const b = dated(to);
      if (a && b && b >= a) waits.push(Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));
    }
    if (waits.length) out.push({ from, to, median: median(waits), cases: waits.length });
  }
  return out;
}

export interface Insights {
  funnel: FunnelStep[];
  bySource: Segment[];
  byScore: Segment[];
  bySponsorship: Segment[];
  /** Empty until a sent record names a resume version. */
  byResumeVersion: Segment[];
  /** By how old the posting was when applied to; empty until an application has a posting date. */
  byTiming: Segment[];
  /** Median whole days from applying to the first response, over applications that got one. */
  medianDaysToResponse: number | null;
  responses: number;
  /** Median whole days between consecutive stages in your own history; a step with no cases is left out. */
  stageWaits: StageWait[];
  /** Applications per ISO week (Monday start), oldest first, for the last `weeks` weeks. */
  weekly: { week: string; count: number }[];
  /** Applied with no stage change for `staleDays`, no interview ahead and no check-in planned, or one missed for over a week. */
  stale: AppHistory[];
}

const reached = (h: AppHistory): Set<string> => new Set([h.stage, ...h.events.map((e) => e.stage)]);

/** Whether the application was actually sent (an applied date or any post-apply stage). */
export function wasApplied(h: AppHistory): boolean {
  const r = reached(h);
  return h.appliedAt !== null || FUNNEL[0]!.stages.some((s) => r.has(s));
}

/** How far one application got. */
export function outcome(h: AppHistory): { applied: boolean; responded: boolean; interviewed: boolean } {
  const applied = wasApplied(h);
  const r = reached(h);
  return { applied, responded: applied && [...r].some((s) => RESPONSE_STAGES.has(s)), interviewed: applied && [...r].some((s) => INTERVIEW_STAGES.has(s)) };
}

function firstAppliedAt(h: AppHistory): string | null {
  return h.appliedAt ?? h.events.find((e) => e.stage === "applied")?.at ?? null;
}

export function scoreBand(score: number | null): string {
  if (score === null) return "unscored";
  if (score >= 85) return "85+";
  if (score >= 70) return "70–84";
  if (score >= 50) return "50–69";
  return "under 50";
}

export function sponsorshipSignal(h: Pick<AppHistory, "visa" | "sponsorInitial">): string {
  if (h.visa === "sponsors") return "posting sponsors";
  if (h.visa !== "unknown") return "posting restricts";
  if (h.sponsorInitial === null) return "no H-1B data";
  return h.sponsorInitial > 0 ? "employer files new H-1Bs" : "no recent new H-1Bs";
}

const TIMING = ["within 2 days", "3–7 days", "8–30 days", "over 30 days", "date unknown"];

/** How long after the posting appeared the application went out. */
export function timingBand(h: Pick<AppHistory, "listedAt" | "appliedAt" | "events">): string {
  const applied = h.appliedAt ?? h.events.find((e) => e.stage === "applied")?.at;
  const days = applied && h.listedAt ? (Date.parse(applied) - Date.parse(h.listedAt)) / 86_400_000 : NaN;
  // A posting dated well after the application is a later listing of it, so it says nothing.
  if (!(days > -1)) return "date unknown";
  const whole = Math.max(0, Math.floor(days));
  return whole <= 2 ? TIMING[0]! : whole <= 7 ? TIMING[1]! : whole <= 30 ? TIMING[2]! : TIMING[3]!;
}

function segments(apps: AppHistory[], key: (h: AppHistory) => string, order?: string[]): Segment[] {
  const map = new Map<string, Segment>();
  for (const h of apps) {
    const label = key(h);
    const seg = map.get(label) ?? { label, applied: 0, responded: 0, interviewed: 0 };
    const r = reached(h);
    seg.applied++;
    if ([...r].some((s) => RESPONSE_STAGES.has(s))) seg.responded++;
    if ([...r].some((s) => INTERVIEW_STAGES.has(s))) seg.interviewed++;
    map.set(label, seg);
  }
  const list = [...map.values()];
  return order ? list.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)) : list.sort((a, b) => b.applied - a.applied);
}

/** Monday of the local week containing `iso`, as YYYY-MM-DD. */
export function weekOf(iso: string): string {
  return mondayOf(dayOf(iso));
}

/** Whether a round is booked for today or later, so there is nothing to chase. */
export const roundAhead = (h: Pick<AppHistory, "round">, today: string): boolean => !!h.round && h.round.slice(0, 10) >= today;

export function computeInsights(all: AppHistory[], opts: { now?: number; staleDays?: number; weeks?: number } = {}): Insights {
  const now = opts.now ?? Date.now();
  const staleDays = opts.staleDays ?? 21;
  const weeks = opts.weeks ?? 8;
  const applied = all.filter(wasApplied);
  const funnel = FUNNEL.map((f) => {
    const count = applied.filter((h) => f.stages.some((s) => reached(h).has(s))).length;
    return { key: f.key, label: f.label, count, rate: applied.length ? count / applied.length : 0 };
  });

  const days: number[] = [];
  for (const h of applied) {
    const start = firstAppliedAt(h);
    const first = h.events.find((e) => RESPONSE_STAGES.has(e.stage) && (!start || e.at >= start));
    // An imported response without its own date says nothing about how long it took.
    if (start && first && first.note !== IMPORT_UNDATED_NOTE) days.push(Math.max(0, Math.round((Date.parse(first.at) - Date.parse(start)) / 86_400_000)));
  }
  days.sort((a, b) => a - b);
  const mid = days.length >> 1;
  const median = days.length ? (days.length % 2 ? days[mid]! : Math.round((days[mid - 1]! + days[mid]!) / 2)) : null;

  const thisWeek = weekOf(new Date(now).toISOString());
  const weekly: { week: string; count: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const w = addDays(thisWeek, -i * 7);
    weekly.push({ week: w, count: 0 });
  }
  for (const h of applied) {
    const at = firstAppliedAt(h);
    const slot = at ? weekly.find((w) => w.week === weekOf(at)) : undefined;
    if (slot) slot.count++;
  }

  const today = localDay(new Date(now));
  const missed = addDays(today, -MISSED_CHECK_IN_DAYS);
  const stale = all
    .filter((h) => h.stage === "applied" && now - Date.parse(h.updatedAt) >= staleDays * 86_400_000 && !(h.nextActionAt && h.nextActionAt > missed) && !roundAhead(h, today))
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

  return {
    funnel,
    bySource: segments(applied, (h) => h.source),
    byScore: segments(applied, (h) => scoreBand(h.score), ["85+", "70–84", "50–69", "under 50", "unscored"]),
    bySponsorship: segments(applied, sponsorshipSignal, ["posting sponsors", "employer files new H-1Bs", "no recent new H-1Bs", "no H-1B data", "posting restricts"]),
    byResumeVersion: applied.some((h) => h.resumeVersion) ? segments(applied, (h) => h.resumeVersion ?? "not recorded") : [],
    byTiming: applied.some((h) => timingBand(h) !== "date unknown") ? segments(applied, timingBand, TIMING) : [],
    medianDaysToResponse: median,
    responses: days.length,
    stageWaits: stageWaits(applied),
    weekly,
    stale,
  };
}
