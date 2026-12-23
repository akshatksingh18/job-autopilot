// Watched boards that have stopped being useful: every recent fetch failed, or the board has listed
// no open job for weeks. Pure functions over the fetch log's current streaks.

import { dayOf } from "./day.ts";

/** The unbroken run of results at the end of one listing's fetch log. */
export interface RunStreak {
  /** Failed fetches since the last successful one. */
  failures: number;
  failingSince: string | null;
  /** The newest failure's message. */
  error: string | null;
  /** Successful fetches that listed nothing, since the last one that listed a job. */
  emptyRuns: number;
  emptySince: string | null;
}

export interface BoardProblem {
  key: string;
  /** Company name, or the board token when none was given. */
  name: string;
  kind: "failing" | "empty";
  /** When the streak started (ISO time). */
  since: string;
  runs: number;
  /** The last error for a failing board, else null. */
  error: string | null;
}

export const FAILING_RUNS = 3;
/** So that an outage during frequent refreshes does not flag a board. */
export const FAILING_HOURS = 24;
export const EMPTY_RUNS = 3;
export const EMPTY_DAYS = 14;

export function boardProblem(key: string, name: string, streak: RunStreak, now = Date.now()): BoardProblem | undefined {
  const age = (since: string) => now - Date.parse(since);
  // A service that turns away too many requests says nothing about the board.
  if (streak.error?.startsWith("HTTP 429 ")) return undefined;
  if (streak.failures >= FAILING_RUNS && streak.failingSince && age(streak.failingSince) >= FAILING_HOURS * 3_600_000) {
    return { key, name, kind: "failing", since: streak.failingSince, runs: streak.failures, error: streak.error };
  }
  // A board that is failing now says nothing new about being empty.
  if (!streak.failures && streak.emptyRuns >= EMPTY_RUNS && streak.emptySince && age(streak.emptySince) >= EMPTY_DAYS * 86_400_000) {
    return { key, name, kind: "empty", since: streak.emptySince, runs: streak.emptyRuns, error: null };
  }
  return undefined;
}

export function problemText(p: BoardProblem): string {
  const since = dayOf(p.since);
  return p.kind === "failing" ? `failed ${p.runs} fetches in a row since ${since}` : `no open jobs on ${p.runs} fetches since ${since}`;
}
