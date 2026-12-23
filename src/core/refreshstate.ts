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

/** One line when a large part of the sources did not answer. */
export function missedNote(state: RefreshState | undefined): string | undefined {
  if (!state || !state.sources || state.failed / state.sources < MANY) return undefined;
  const why = state.network * 2 > state.failed ? "The internet connection was slow or down at the last check, so" : "At the last check,";
  return `${why} ${state.failed} of ${state.sources} job sources did not answer. Their jobs are shown as last seen, and the next check asks them again.`;
}
