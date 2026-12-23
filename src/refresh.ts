// One refresh cycle: fetch every watched board and enabled feed, store, close, rescore.

import { withoutMuted } from "./core/muted.ts";
import type { Config } from "./config.ts";
import type { FeedKind, JobRecord, ListingResult, Profile, RawJob } from "./core/types.ts";
import { FEED_KINDS } from "./core/types.ts";
import type { Store, UpsertStats } from "./db/store.ts";
import { fetchBoard, listingKey, type BoardContext } from "./sources/ats.ts";
import { containsTerm } from "./core/text.ts";
import { inferCountry } from "./core/places.ts";
import { onePerRole } from "./core/roles.ts";
import { FEED_MIN_INTERVAL_HOURS, GENERAL_FEEDS, fetchFeed, isGig } from "./sources/feeds.ts";
import { mapLimit } from "./sources/http.ts";

export interface RefreshOutcome {
  key: string;
  ok: boolean;
  skipped?: string | undefined;
  stats?: UpsertStats | undefined;
  error?: string | undefined;
}

export interface RefreshSummary {
  outcomes: RefreshOutcome[];
  added: number;
  closed: number;
  failed: number;
  rescored: number;
  /** Jobs added in this refresh that scored at least `config.alertScore`, best first. */
  /** New jobs at or above the alert score, each role once. */
  newMatches: JobRecord[];
}

export interface RefreshOptions {
  /** Only listings whose key starts with one of these, e.g. ["greenhouse:", "hn"]. */
  only?: string[] | undefined;
  /** Ignore per-feed minimum intervals. */
  force?: boolean | undefined;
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

export async function refresh(store: Store, config: Config, profile: Profile, opts: RefreshOptions = {}): Promise<RefreshSummary> {
  const log = opts.log ?? (() => {});
  const http = { timeoutMs: config.fetch.timeoutMs, userAgent: config.fetch.userAgent };
  const tasks: { key: string; run: () => Promise<ListingResult> }[] = [];

  const wantDetail = detailFilter(profile);
  const onTarget = titleFilter(profile);
  for (const board of config.boards) {
    const key = listingKey(board);
    const ctx: BoardContext = { known: store.describedIds(key), wantDetail };
    if (wanted(key, opts.only)) tasks.push({ key, run: () => fetchBoard(board, http, ctx) });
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

  const results = await mapLimit(tasks, config.fetch.concurrency, async (t): Promise<RefreshOutcome> => {
    const runId = store.startRun(t.key);
    try {
      const listing = await t.run();
      const stats = store.upsertListing(listing);
      store.finishRun(runId, { ok: true, stats });
      log(`${t.key}: ${stats.seen} open, +${stats.added} new, ${stats.closed} closed`);
      return { key: t.key, ok: true, stats };
    } catch (err) {
      const error = (err as Error).message;
      store.finishRun(runId, { ok: false, error });
      log(`${t.key}: failed (${error})`);
      return { key: t.key, ok: false, error };
    }
  });
  outcomes.push(...results);
  // Triage since the last refresh can change which copy is the one to show.
  store.linkDuplicates();
  const rescored = store.rescoreAll(profile, { employerAliases: config.employerAliases, resume: opts.resume });
  const added = new Set(results.flatMap((r) => r.stats?.addedIds ?? []));
  const newMatches = added.size
    ? onePerRole(withoutMuted(store.listJobs({ stages: ["new"] }), config).filter((j) => added.has(j.id) && !j.score?.blocked && (j.score?.total ?? 0) >= config.alertScore))
    : [];
  return {
    newMatches,
    outcomes,
    added: results.reduce((a, r) => a + (r.stats?.added ?? 0), 0),
    closed: results.reduce((a, r) => a + (r.stats?.closed ?? 0), 0),
    failed: results.filter((r) => !r.ok).length,
    rescored,
  };
}
