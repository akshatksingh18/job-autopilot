// Employers worth watching: ones the user has applied to, saved, knows people at or has a strong feed
// match from, whose own job board is not watched. Pure functions; the store supplies the rows.

import { employerKey } from "../sources/h1b.ts";
import type { Stage } from "./types.ts";

export const FEED_SOURCES: readonly string[] = ["remotive", "arbeitnow", "hn"];
export const WATCH_LIMIT = 25;

/** Contact lists and feeds name some "employers" that have no job board to find. */
const PLACEHOLDER = /^(self ?employed|freelance(r)?|stealth( mode)?( startup)?|startup|independent( contractor| consultant)?|confidential|unemployed|retired|student|none|n a)$/;

export interface WatchInput {
  /** Company names of watched boards (the board token when none was given) and of their jobs. */
  watched: string[];
  tracked: { company: string; stage: Stage }[];
  contacts: { company: string; count: number }[];
  /** Open, untriaged jobs that came from a feed. */
  feedJobs: { company: string; score: number }[];
  aliases?: Record<string, string> | undefined;
  alertScore: number;
  /** Employer keys the user turned down. */
  ignored?: ReadonlySet<string>;
}

export interface WatchSuggestion {
  key: string;
  company: string;
  applied: number;
  saved: number;
  contacts: number;
  /** Best score of a feed match at or above the alert score. */
  feedBest: number | null;
}

const compact = (key: string) => key.replaceAll(" ", "");

function keysOf(company: string, aliases?: Record<string, string>): string[] {
  const hit = Object.entries(aliases ?? {}).find(([name]) => name.toLowerCase() === company.toLowerCase());
  return [...new Set([employerKey(company), ...(hit ? [employerKey(hit[1])] : [])])].filter((k) => k.length >= 2);
}

/** Whether a company's own board is already watched, allowing for shorter or unspaced names. */
export function watchChecker(watched: string[], aliases?: Record<string, string>): (company: string) => boolean {
  const names = [...new Set(watched.flatMap((n) => keysOf(n, aliases)))];
  const exact = new Set(names.map(compact));
  const within = (long: string, short: string) => short.length >= 3 && long.startsWith(`${short} `);
  return (company) => keysOf(company, aliases).some((k) => exact.has(compact(k)) || names.some((w) => within(k, w) || within(w, k)));
}

export function watchSuggestions(input: WatchInput): WatchSuggestion[] {
  const watched = watchChecker(input.watched, input.aliases);
  const found = new Map<string, WatchSuggestion>();
  const entry = (company: string): WatchSuggestion | undefined => {
    const key = employerKey(company);
    if (key.length < 2 || PLACEHOLDER.test(key) || input.ignored?.has(key) || watched(company)) return undefined;
    let e = found.get(key);
    if (!e) found.set(key, (e = { key, company, applied: 0, saved: 0, contacts: 0, feedBest: null }));
    return e;
  };
  for (const t of input.tracked) {
    if (t.stage === "dismissed") continue;
    const e = entry(t.company);
    if (e) e[t.stage === "saved" ? "saved" : "applied"]++;
  }
  for (const j of input.feedJobs) {
    if (j.score < input.alertScore) continue;
    const e = entry(j.company);
    if (e) e.feedBest = Math.max(e.feedBest ?? 0, j.score);
  }
  for (const c of input.contacts) {
    const e = entry(c.company);
    if (e) e.contacts += c.count;
  }
  // Own applications first, then a strong open match, saved jobs and people known there.
  const weight = (s: WatchSuggestion) => s.applied * 6 + (s.feedBest === null ? 0 : 4 + s.feedBest / 100) + s.saved * 3 + Math.min(s.contacts, 5) * 2;
  return [...found.values()].sort((a, b) => weight(b) - weight(a) || a.company.localeCompare(b.company));
}

export function watchReason(s: WatchSuggestion): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    s.applied ? count(s.applied, "application", "applications") : "",
    s.saved ? count(s.saved, "saved job", "saved jobs") : "",
    s.feedBest === null ? "" : `feed match scoring ${s.feedBest}`,
    s.contacts ? count(s.contacts, "person you know", "people you know") : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
