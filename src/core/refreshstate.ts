// How the last check of the job sources went, so a slow internet connection is said plainly instead
// of leaving old listings looking fresh.

export interface RefreshState {
  /** When the check ended. */
  at: string;
  /** Sources that were asked. */
  sources: number;
  failed: number;
  /** Of those, the ones that failed on the connection rather than on the source's side. */
  network: number;
  /** The last check in which every source answered. */
  fullAt: string | null;
}

/** A few sources failing is their own matter and shown on Job sources; this many is worth a line. */
const MANY = 0.2;

export function nextState(before: RefreshState | undefined, now: { at: string; sources: number; failed: number; network: number }): RefreshState {
  return { ...now, fullAt: now.failed ? (before?.fullAt ?? null) : now.at };
}

export function readState(value: string | undefined): RefreshState | undefined {
  if (!value) return undefined;
  try {
    const v = JSON.parse(value) as RefreshState;
    return typeof v.at === "string" && typeof v.sources === "number" ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Kept while a check of every source runs, and cleared when it ends. */
export interface RefreshRunning {
  at: string;
  pid: number;
}

export function readRunning(value: string | undefined): RefreshRunning | undefined {
  if (!value) return undefined;
  try {
    const v = JSON.parse(value) as RefreshRunning;
    return typeof v.at === "string" && typeof v.pid === "number" ? v : undefined;
  } catch {
    return undefined;
  }
}

/** No check takes this long; a process still using that number is another one. */
const LONGEST_MS = 60 * 60_000;

/** One line when the last check never reached its end. `alive` says whether a process still runs. */
export function cutShortNote(running: RefreshRunning | undefined, alive: (pid: number) => boolean, now = Date.now()): string | undefined {
  if (!running || (now - Date.parse(running.at) < LONGEST_MS && alive(running.pid))) return undefined;
  return "The last check was cut short, most likely because the computer slept or restarted. What it had fetched is kept, and the next check starts with the sources it did not reach.";
}

/** One line when a large part of the sources did not answer. */
export function missedNote(state: RefreshState | undefined): string | undefined {
  if (!state || !state.sources || state.failed / state.sources < MANY) return undefined;
  const why = state.network * 2 > state.failed ? "The internet connection was slow or down at the last check, so" : "At the last check,";
  return `${why} ${state.failed} of ${state.sources} job sources did not answer. Their jobs are shown as last seen, and the next check asks them again.`;
}
