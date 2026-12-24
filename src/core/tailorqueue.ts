// The saved jobs whose resumes are being tailored one after another in the background. The list is
// kept in the database, so one that was interrupted carries on when the app starts again.

export type TailorState = "waiting" | "running" | "done" | "failed";

export interface TailorEntry {
  id: number;
  state: TailorState;
  /** Why it failed. */
  why?: string | undefined;
}

/** The most waiting at once: each one is a request to Claude and counts toward the plan's limits. */
export const MOST_TAILORED = 10;

const STATES: readonly string[] = ["waiting", "running", "done", "failed"];

export function readQueue(text: string | undefined): TailorEntry[] {
  try {
    const v: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(v) ? v.filter((e): e is TailorEntry => Number.isInteger(e?.id) && STATES.includes(e?.state)).map((e) => ({ id: e.id, state: e.state, ...(typeof e.why === "string" ? { why: e.why } : {}) })) : [];
  } catch {
    return [];
  }
}

export const inLine = (e: TailorEntry): boolean => e.state === "waiting" || e.state === "running";
export const going = (q: TailorEntry[]): boolean => q.some(inLine);

/** Adds jobs to the end, within the limit. A finished run is cleared when a new one starts. */
export function addToQueue(q: TailorEntry[], ids: number[]): TailorEntry[] {
  const kept = going(q) ? q.filter((e) => !ids.includes(e.id) || inLine(e)) : [];
  const open = kept.filter(inLine).length;
  const fresh = [...new Set(ids)].filter((id) => !kept.some((e) => e.id === id)).slice(0, Math.max(0, MOST_TAILORED - open));
  return [...kept, ...fresh.map((id): TailorEntry => ({ id, state: "waiting" }))];
}

export const setState = (q: TailorEntry[], id: number, state: TailorState, why?: string): TailorEntry[] => q.map((e) => (e.id === id ? { id, state, ...(why ? { why } : {}) } : e));

/** Drops what has not started. */
export const stopWaiting = (q: TailorEntry[]): TailorEntry[] => q.filter((e) => e.state !== "waiting");

/** After a restart: the one that was running goes back in line. */
export const afterRestart = (q: TailorEntry[]): TailorEntry[] => q.map((e) => (e.state === "running" ? { id: e.id, state: "waiting" } : e));
