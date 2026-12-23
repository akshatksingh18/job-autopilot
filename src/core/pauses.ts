// A job service that answers "too many requests" is left alone for a while, and for longer each time it
// says so again. Asking every hour regardless is what keeps such a block in place.

export interface Pause {
  /** Not asked again before this (ISO time). Kept after it passes, until the service answers. */
  until: string;
  /** Length of the current step, doubled each time the service refuses again. */
  hours: number;
}

/** By service: "workable", "greenhouse", or a feed's own name. */
export type Pauses = Record<string, Pause>;

const LONGEST_HOURS = 24;
/** A service may ask for longer than a day, but not switch itself off for good. */
const LONGEST_ASKED_MS = 7 * 86_400_000;
const HOUR = 3_600_000;
/** Ends a little early, so that an hourly check on the hour is not just too soon. */
const EARLY_MS = 10 * 60_000;

/** "workable:acme" and "workable:globex" are one service. */
export function serviceOf(listingKey: string): string {
  return listingKey.split(":")[0]!;
}

export function readPauses(value: string | undefined): Pauses {
  if (!value) return {};
  try {
    const all = JSON.parse(value) as Pauses;
    return Object.fromEntries(Object.entries(all).filter(([, p]) => Number.isFinite(Date.parse(p?.until)) && p.hours > 0));
  } catch {
    return {};
  }
}

/** The pause still running for a service, if any. */
export function pausedNow(pauses: Pauses, service: string, now = Date.now()): Pause | undefined {
  const p = pauses[service];
  return p && Date.parse(p.until) > now ? p : undefined;
}

/** The pause after a refusal; `askedMs` is how long the service itself said to wait. */
export function nextPause(before: Pause | undefined, askedMs = 0, now = Date.now()): Pause {
  // Refusals that arrive together are one refusal.
  const running = before && Date.parse(before.until) > now;
  const hours = !before ? 1 : running ? before.hours : Math.min(LONGEST_HOURS, before.hours * 2);
  const own = running ? Date.parse(before.until) : now + hours * HOUR - EARLY_MS;
  return { until: new Date(Math.max(own, now + Math.min(askedMs, LONGEST_ASKED_MS))).toISOString(), hours };
}
