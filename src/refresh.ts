// One refresh cycle: fetch every watched board and enabled feed, store, close, rescore. A board that has
// not changed says so instead of sending its list again, and sources the connection failed get a second turn.

import { reaches } from "./core/fitwords.ts";
import { withoutMuted } from "./core/muted.ts";
import type { Config } from "./config.ts";
import type { FeedKind, JobRecord, ListingResult, Profile, RawJob } from "./core/types.ts";
import { FEED_KINDS } from "./core/types.ts";
import type { Store, UpsertStats } from "./db/store.ts";
import { BOARD_READING, fetchBoard, listingKey, type BoardContext } from "./sources/ats.ts";
import { containsTerm } from "./core/text.ts";
import { inferCountry } from "./core/places.ts";
import { onePerRole } from "./core/roles.ts";
import { FEED_MIN_INTERVAL_HOURS, GENERAL_FEEDS, fetchFeed, isGig } from "./sources/feeds.ts";
import { HttpError, mapLimit, NetworkError } from "./sources/http.ts";
import { pausedNow, serviceOf } from "./core/pauses.ts";
import { nextState, readState } from "./core/refreshstate.ts";

export interface RefreshOutcome {
  key: string;
  ok: boolean;
  skipped?: string | undefined;
  stats?: UpsertStats | undefined;
  error?: string | undefined;
  /** It failed on the connection, not on the source's side. */
  network?: boolean | undefined;
}

export interface RefreshSummary {
  outcomes: RefreshOutcome[];
  added: number;
  closed: number;
  failed: number;
  /** Of the failed ones, those the connection failed. */
  network: number;
  rescored: number;
  /** New jobs at or above the alert score, each role once. */
  newMatches: JobRecord[];
}

export interface RefreshOptions {
  /** Only listings whose key starts with one of these, e.g. ["greenhouse:", "hn"]. */
  only?: string[] | undefined;
  /** Ignore per-feed minimum intervals, and read unchanged boards in full. */
  force?: boolean | undefined;
  /** Start no more downloads after this long. */
  maxMs?: number | undefined;
  log?: ((line: string) => void) | undefined;
  /** The master resume, for requirement-read skill coverage when re-scoring. */
  resume?: string | undefined;
}

function wanted(key: string, only: string[] | undefined): boolean {
  return !only?.length || only.some((p) => key.startsWith(p));
}

export function seedSearches(store: Store, config: Config): number {
  const existing = new Set(store.listSearches().map((s) => s.name));
  let added = 0;
  for (const s of config.searches) {
    if (existing.has(s.name)) continue;
    store.saveSearch({ name: s.name, enabled: true, spec: s.spec });
    added++;
  }
  return added;
}

const TITLE_STOP = new Set(["and", "the", "for", "with", "of", "senior", "junior", "lead", "staff"]);

/** Whether a title shares a word with one of the profile's target titles (always true without targets). */
export function titleFilter(profile: Profile): (title: string) => boolean {
  const words = [...new Set(profile.targetTitles.flatMap((t) => t.toLowerCase().split(/[^a-z0-9+#]+/)).filter((w) => (w.length >= 3 || w === "ai" || w === "ml") && !TITLE_STOP.has(w)))];
  return (title) => !words.length || words.some((w) => containsTerm(title, w));
}

/**
 * Detail calls cost one request per job, so paged sources fetch descriptions only for jobs whose
 * title shares a word with a target title and whose location is not clearly outside the profile.
 */
export function detailFilter(profile: Profile): (job: RawJob) => boolean {
  const words = [...new Set(profile.targetTitles.flatMap((t) => t.toLowerCase().split(/[^a-z0-9+#]+/)).filter((w) => w.length >= 3 && !TITLE_STOP.has(w)))];
  const usOnly = profile.countries.length > 0 && profile.countries.every((c) => c === "US");
  return (job) => {
    if (words.length && !words.some((w) => containsTerm(job.title, w))) return false;
    if (usOnly && job.workplace !== "remote" && inferCountry(job.locationText) === "other") return false;
    return true;
  };
}

/** Even a board that says nothing changed is read in full this often. */
const FULL_READ_HOURS = 24;
/** On a slow connection, leave the rest for the next refresh: an hourly job must finish and re-score. */
const MAX_FETCH_MS = 20 * 60_000;
/** Sources at a time in the second turn: a slow connection does better with fewer. */
const SECOND_TURN = 2;

export const REFRESH_STATE = "refresh_state";
/** Holds when a check of every source began, until it ends. */
export const REFRESH_RUNNING = "refresh_running";

/** The tag kept for a board, while its stored list is recent and was read the way it would be now. */
function keptTag(store: Store, key: string, reading: string): string | undefined {
  const [tag, at, how] = (store.meta(`etag:${key}`) ?? "").split("\n");
  return tag && how === reading && Date.now() - Date.parse(at ?? "") < FULL_READ_HOURS * 3_600_000 ? tag : undefined;
}

export async function refresh(store: Store, config: Config, profile: Profile, opts: RefreshOptions = {}): Promise<RefreshSummary> {
  const log = opts.log ?? (() => {});
  const http = { timeoutMs: config.fetch.timeoutMs, userAgent: config.fetch.userAgent };
  const tasks: { key: string; reading?: string; run: () => Promise<ListingResult> }[] = [];

  const wantDetail = detailFilter(profile);
  const onTarget = titleFilter(profile);
  for (const board of config.boards) {
    const key = listingKey(board);
    if (!wanted(key, opts.only)) continue;
    const reading = `${BOARD_READING} ${board.company ?? ""}`;
    const ctx: BoardContext = { known: store.describedIds(key), wantDetail, etag: opts.force ? undefined : keptTag(store, key, reading) };
    tasks.push({ key, reading, run: () => fetchBoard(board, http, ctx) });
  }
  const outcomes: RefreshOutcome[] = [];
  for (const kind of FEED_KINDS) {
    const cfg = config.feeds[kind as FeedKind];
    if (!cfg?.enabled || !wanted(kind, opts.only)) continue;
    const last = store.lastRun(kind, true);
    const minMs = FEED_MIN_INTERVAL_HOURS[kind] * 3_600_000;
    if (!opts.force && last && Date.now() - Date.parse(last.startedAt) < minMs) {
      outcomes.push({ key: kind, ok: true, skipped: `fetched ${last.startedAt}; provider asks for ${FEED_MIN_INTERVAL_HOURS[kind]}h between calls` });
      continue;
    }
    tasks.push({
      key: kind,
      run: async () => {
        const listing = await fetchFeed(kind, cfg, http);
        // Feeds that carry every profession keep only titles near the targets.
        return GENERAL_FEEDS.has(kind) ? { ...listing, jobs: listing.jobs.filter((j) => onTarget(j.title) && !isGig(j.title, j.company)) } : listing;
      },
    });
  }

  // Whatever has gone longest without an answer first, so a refresh cut short never misses the same ones twice.
  const answered = new Map(tasks.map((t) => [t.key, store.lastRun(t.key, true)?.startedAt ?? ""]));
  tasks.sort((a, b) => (answered.get(a.key)! < answered.get(b.key)! ? -1 : answered.get(a.key)! > answered.get(b.key)! ? 1 : 0));
  const whole = !opts.only?.length && tasks.length > 0;
  if (whole) store.setMeta(REFRESH_RUNNING, JSON.stringify({ at: new Date().toISOString(), pid: process.pid }));
  const until = Date.now() + (opts.maxMs ?? MAX_FETCH_MS);

  const runs = new Map<string, number>();
  const refusedNow = new Set<string>();
  const ask = async (t: (typeof tasks)[number]): Promise<RefreshOutcome> => {
    if (Date.now() >= until) return { key: t.key, ok: false, error: "Left for the next refresh: the connection is slow", network: true };
    const service = serviceOf(t.key);
    const pause = pausedNow(store.pauses(), service);
    // Not a failed check: it says nothing about the board, and the ones left out are asked first next time.
    if (pause) return { key: t.key, ok: true, skipped: `${service} asked for a pause, until ${pause.until}` };
    // A second turn is the same run in the log.
    const runId = runs.get(t.key) ?? store.startRun(t.key);
    runs.set(t.key, runId);
    try {
      const listing = await t.run();
      const stats = listing.unchanged ? store.listingUnchanged(listing.listingKey) : store.upsertListing(listing);
      if (!listing.unchanged && t.reading !== undefined) store.setMeta(`etag:${t.key}`, listing.etag ? [listing.etag, new Date().toISOString(), t.reading].join("\n") : "");
      store.finishRun(runId, { ok: true, stats });
      if (!refusedNow.has(service)) store.endPause(service);
      log(listing.unchanged ? `${t.key}: ${stats.seen} open, nothing changed` : `${t.key}: ${stats.seen} open, +${stats.added} new, ${stats.closed} closed`);
      return { key: t.key, ok: true, stats };
    } catch (err) {
      const error = (err as Error).message;
      store.finishRun(runId, { ok: false, error });
      if (err instanceof HttpError && err.status === 429) {
        refusedNow.add(service);
        store.pauseService(service, err.retryAfterMs);
      }
      log(`${t.key}: failed (${error})`);
      return { key: t.key, ok: false, error, network: err instanceof NetworkError };
    }
  };
  let results = await mapLimit(tasks, config.fetch.concurrency, ask);
  const again = new Set(results.filter((r) => r.network).map((r) => r.key));
  // With no answer from anyone the connection is down, and asking again only takes longer.
  if (again.size && results.some((r) => r.ok && !r.skipped) && Date.now() < until) {
    log(`Asking ${again.size} source${again.size === 1 ? "" : "s"} once more after a slow connection.`);
    const second = new Map((await mapLimit(tasks.filter((t) => again.has(t.key)), SECOND_TURN, ask)).map((r) => [r.key, r]));
    results = results.map((r) => second.get(r.key) ?? r);
  }
  const failed = results.filter((r) => !r.ok).length;
  const network = results.filter((r) => r.network).length;
  if (whole) {
    store.setMeta(REFRESH_STATE, JSON.stringify(nextState(readState(store.meta(REFRESH_STATE)), { at: new Date().toISOString(), sources: results.length, failed, network })));
  }
  outcomes.push(...results);
  // Triage since the last refresh can change which copy is the one to show.
  store.linkDuplicates();
  // Jobs without a score include those of a check that was cut short, which nobody was told about.
  const added = new Set([...store.unscoredIds(), ...results.flatMap((r) => r.stats?.addedIds ?? [])]);
  const rescored = await store.rescoreInTurns(profile, { employerAliases: config.employerAliases, resume: opts.resume });
  if (whole) store.setMeta(REFRESH_RUNNING, "");
  const newMatches = added.size
    ? onePerRole(withoutMuted(store.listJobs({ stages: ["new"] }), config).filter((j) => added.has(j.id) && reaches(j, config.alertScore)))
    : [];
  return {
    newMatches,
    outcomes,
    added: results.reduce((a, r) => a + (r.stats?.added ?? 0), 0),
    closed: results.reduce((a, r) => a + (r.stats?.closed ?? 0), 0),
    failed,
    network,
    rescored,
  };
}
