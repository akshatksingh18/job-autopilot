// Going through new jobs one at a time, in short rounds. A round is a list of job ids; what became of
// each is read from the job itself, so undoing a choice brings its job back into the round.

import { addDays } from "./day.ts";
import type { JobRecord } from "./types.ts";

/** Jobs in one round: few enough to finish in a sitting. */
export const ROUND_SIZE = 10;

/** How long "Later" puts a job off. */
export const DECIDE_DAYS = 3;

export interface Round {
  day: string;
  ids: number[];
}

export interface RoundState {
  of: number;
  saved: JobRecord[];
  passed: JobRecord[];
  later: JobRecord[];
  /** Undecided, in the order to take them. */
  left: JobRecord[];
}

/** The next jobs to decide on, best first, without the ones put off for now. */
export const newRound = (waiting: readonly JobRecord[], putOff: (id: number) => boolean, day: string): Round => ({
  day,
  ids: waiting.filter((j) => !putOff(j.id)).slice(0, ROUND_SIZE).map((j) => j.id),
});

/** What can be taken first, then the best fit as scored now. */
const byFitNow = (a: JobRecord, b: JobRecord): number =>
  Number(a.score?.blocked ?? false) - Number(b.score?.blocked ?? false) || (b.score?.total ?? -1) - (a.score?.total ?? -1);

/** Where a round stands. A posting that closed meanwhile without a choice is dropped from it. */
export function roundState(round: Round, get: (id: number) => JobRecord | undefined, putOff: (id: number) => boolean): RoundState {
  const jobs = round.ids.flatMap((id) => get(id) ?? []).filter((j) => j.stage || !j.closedAt);
  return {
    of: jobs.length,
    saved: jobs.filter((j) => j.stage && j.stage !== "dismissed"),
    passed: jobs.filter((j) => j.stage === "dismissed"),
    later: jobs.filter((j) => !j.stage && putOff(j.id)),
    left: jobs.filter((j) => !j.stage && !putOff(j.id)).sort(byFitNow),
  };
}

function parse(text: string | null | undefined): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}

/** The stored round, or undefined when there is none that can be read. */
export function readRound(text: string | null | undefined): Round | undefined {
  const r = parse(text) as Partial<Round> | null;
  return r && typeof r.day === "string" && Array.isArray(r.ids) ? { day: r.day, ids: r.ids.filter((id) => Number.isInteger(id)) } : undefined;
}

/** Jobs put off, by id, with the day each comes back; those that are back are left out. */
export function readPutOff(text: string | null | undefined, today: string): Record<string, string> {
  const r = parse(text);
  if (!r || typeof r !== "object") return {};
  return Object.fromEntries(Object.entries(r).filter((x): x is [string, string] => typeof x[1] === "string" && x[1] > today));
}

export const putOffOn = (now: Record<string, string>, jobId: number, today: string): Record<string, string> => ({ ...now, [jobId]: addDays(today, DECIDE_DAYS) });
