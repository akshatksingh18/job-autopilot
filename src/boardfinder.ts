// Looks for the job boards of many employers in one go: those worth following and those filing visas for
// the user's titles. Nothing is followed here; the finds wait on the Companies page for the user's tick.

import type { Config } from "./config.ts";
import { boardProof, boardTokens, type BoardProof, type BoardSeeker } from "./core/boardmatch.ts";
import { enrich } from "./core/enrich.ts";
import { filingSnapshot, placesStaff } from "./core/filings.ts";
import { LIKELY_FIT, reaches } from "./core/fitwords.ts";
import { scoreJob } from "./core/score.ts";
import { companyKeys } from "./core/company.ts";
import { splitList } from "./core/text.ts";
import { ATS_KINDS, STAGES, type AtsKind, type Profile, type RawJob, type Stage } from "./core/types.ts";
import { pausedNow } from "./core/pauses.ts";
import { mutedKeys } from "./core/muted.ts";
import { FEED_SOURCES, watchSuggestions, type WatchSuggestion } from "./core/watch.ts";
import type { Store, TopFiler } from "./db/store.ts";
import { discoverBoards, listingKey, probeBoards, type Discovery } from "./sources/ats.ts";
import { employerKey } from "./sources/h1b.ts";
import { mapLimit, type HttpOptions } from "./sources/http.ts";

/** Employers looked up in one go, about two minutes' work. */
export const FIND_LIMIT = 120;
/** An employer looked up this recently is not looked up again. */
export const FIND_AGAIN_DAYS = 60;
/**
 * The services most U.S. employers use. The others turn away a run of requests, and the hourly check
 * needs them for boards already followed; one company can still be looked for on all of them.
 */
export const FIND_KINDS: readonly AtsKind[] = ["greenhouse", "lever", "ashby", "smartrecruiters"];

export interface BoardWanted extends BoardSeeker {
  /** As the filing or the job names it. */
  name: string;
  /** Visa filings to hire someone new for the user's titles, in the newest year; 0 when none are known. */
  hires: number;
}

/** A find that has a board. */
export type FoundBoard = BoardFind & { board: NonNullable<BoardFind["board"]> };

export interface BoardFind {
  key: string;
  name: string;
  hires: number;
  /** The board that was found, or null when there was none. */
  board: { ats: AtsKind; token: string; company: string; jobs: number; fits: number; bestTitle: string; bestScore: number; proof: BoardProof } | null;
}

/** Names that count as followed: each board's company (or token) and the companies its jobs name. */
export const followedNames = (store: Store, config: Pick<Config, "boards">): string[] => [
  ...config.boards.map((b) => b.company ?? b.token),
  ...store.companiesFrom(config.boards.map((b) => listingKey(b))),
];

export const turnedDown = (store: Store): string[] => splitList(store.meta("watch_ignored") ?? "");

/** Employers worth following that are not: applied to, saved, known people, strong matches from a feed. */
export function worthFollowing(store: Store, config: Config): WatchSuggestion[] {
  return watchSuggestions({
    watched: followedNames(store, config),
    tracked: store.listJobs({ includeInactive: true, stages: STAGES.filter((s) => s !== "dismissed") }).map((j) => ({ company: j.company, stage: j.stage as Stage })),
    contacts: store.contactEmployers(),
    feedJobs: store.listJobs({ stages: ["new"] }).filter((j) => FEED_SOURCES.includes(j.source)).map((j) => ({ company: j.company, score: reaches(j, 0) ? (j.score?.total ?? 0) : 0 })),
    aliases: config.employerAliases,
    alertScore: config.alertScore,
    ignored: new Set([...turnedDown(store), ...mutedKeys(config)]),
  });
}

/** Employers filing for the user's titles that no job here comes from. */
export function unfollowedFilers(store: Store, config: Pick<Config, "employerAliases">, profile: Profile, companies: readonly string[]): TopFiler[] {
  const seen = new Set(companies.map((c) => store.filingKey(c, config.employerAliases)));
  const names = companies.map((c) => employerKey(c)).filter((k) => k.length >= 3);
  const known = (k: string) => seen.has(k) || names.some((c) => k === c || k.startsWith(`${c} `));
  return store.topFilers(profile.targetTitles, 1000).filter((f) => !known(f.key));
}

type Wanted = Pick<BoardWanted, "key" | "name" | "hires">;

/**
 * Who to look for next: employers the app suggests following, then those filing most for the user's
 * titles. Employers known only from the contact list are left out: their names stay on this computer.
 */
export function boardsWanted(store: Store, config: Pick<Config, "boards">, suggested: readonly WatchSuggestion[], filers: readonly TopFiler[], now = Date.now()): Wanted[] {
  const done = store.boardsLookedUp(new Date(now - FIND_AGAIN_DAYS * 86_400_000).toISOString());
  for (const b of config.boards) done.add(employerKey(b.company ?? b.token));
  const out = new Map<string, Wanted>();
  const add = (w: Wanted) => {
    if (w.key.length >= 3 && !done.has(w.key) && !out.has(w.key)) out.set(w.key, w);
  };
  for (const s of suggested) if (s.applied || s.saved || s.feedBest !== null) add({ key: s.key, name: s.company, hires: 0 });
  // A staffing firm's own board says nothing about who sponsors the job.
  for (const f of filers) if (!placesStaff(f)) add({ key: f.key, name: f.name, hires: f.hires });
  return [...out.values()];
}

/** Adds what proves a board is theirs: where they file visas, and their jobs already seen elsewhere. */
export function withClues(store: Store, config: Pick<Config, "employerAliases">, wanted: readonly Wanted[]): BoardWanted[] {
  return wanted.map((w) => ({
    ...w,
    states: store.filingHistory(w.name, config.employerAliases)?.states ?? [],
    titles: store.employerJobs(companyKeys(w.name, undefined)).map((r) => r.job.title),
  }));
}

/** Finds the user can still act on: their board is not followed, and each board is offered once. */
export function openFinds(finds: readonly BoardFind[], config: Pick<Config, "boards">): FoundBoard[] {
  const seen = new Set(config.boards.map(listingKey));
  return finds
    .filter((f): f is FoundBoard => f.board !== null)
    .sort((a, b) => b.board.fits - a.board.fits || b.board.bestScore - a.board.bestScore || b.hires - a.hires || a.key.localeCompare(b.key))
    .filter((f) => !seen.has(listingKey(f.board)) && seen.add(listingKey(f.board)));
}

/** Follows the board, and ties its shorter name to the filings when they are not found under it. */
export function followFind(store: Store, config: Config, find: FoundBoard): void {
  const { ats, token, company } = find.board;
  if (config.boards.some((b) => listingKey(b) === listingKey(find.board))) return;
  config.boards.push({ ats, token, company });
  const named = Object.keys(config.employerAliases).some((k) => k.toLowerCase() === company.toLowerCase());
  if (find.hires && !named && store.filingKey(company) !== find.key) config.employerAliases[company] = employerKey(find.name) === find.key ? find.name : find.key;
}

/** How a board's jobs would score here, before any of them is stored. */
export function boardFit(store: Store, config: Pick<Config, "employerAliases">, profile: Profile, name: string, jobs: readonly RawJob[], now = Date.now()): { fits: number; bestTitle: string; bestScore: number } {
  const sponsor = store.h1bLoaded() ? store.sponsorHistory(name, config.employerAliases) : undefined;
  const filings = store.lcaLoaded() ? filingSnapshot(store.filingHistory(name, config.employerAliases)) : undefined;
  let fits = 0;
  let best: { title: string; score: number } | undefined;
  for (const raw of jobs) {
    const e = enrich(raw);
    const job = {
      title: raw.title, company: name, description: raw.descriptionText, locationText: raw.locationText, remote: e.remote, workplace: e.workplace ?? null, country: e.country, seniority: e.seniority,
      minYears: e.minYears ?? null, salary: e.salary ?? null, visa: e.visa, postedAt: raw.postedAt ?? null, firstSeen: new Date(now).toISOString(), repostCount: 0,
    };
    const score = scoreJob(job, profile, now, sponsor, undefined, undefined, filings);
    if (score.blocked || score.abroad) continue;
    if (score.total >= LIKELY_FIT) fits++;
    if (!best || score.total > best.score) best = { title: raw.title, score: score.total };
  }
  return { fits, bestTitle: best?.title ?? "", bestScore: best?.score ?? 0 };
}

/** What to call the company: Greenhouse gives its name, the others only an address. */
export function boardName(w: Pick<BoardWanted, "name" | "hires">, ats: AtsKind, given: string): string {
  if (ats === "greenhouse") return given;
  const plain = w.name.replace(/[,\s]+(?:inc|incorporated|llc|ltd|corp|corporation|co|pbc|l\.?p)\.?$/i, "").trim();
  return w.hires && plain === plain.toUpperCase() ? given : plain;
}

/** Services that asked for a pause that has not ended. */
export function pausedServices(store: Store, now = Date.now()): AtsKind[] {
  const pauses = store.pauses();
  return ATS_KINDS.filter((k) => pausedNow(pauses, k, now));
}

/** One company's boards on every service that is not paused; a new refusal is remembered. */
export async function lookUpCompany(store: Store, name: string, opts: HttpOptions = {}): Promise<Discovery> {
  const paused = pausedServices(store);
  const result = await discoverBoards(name, opts, paused);
  for (const k of result.refused) if (!paused.includes(k)) store.pauseService(k);
  return result;
}

export interface FindRun {
  asked: number;
  found: number;
  /** Services that asked for a pause; left alone for the rest of the run. */
  refused: AtsKind[];
}

/** Looks each employer up on the public job-board services and keeps the answer, found or not. */
export async function findBoards(
  store: Store,
  config: Config,
  profile: Profile,
  wanted: readonly BoardWanted[],
  opts: HttpOptions & { onStep?: (done: number, find: BoardFind) => void } = {},
): Promise<FindRun> {
  const refused = new Set(pausedServices(store).filter((k) => FIND_KINDS.includes(k)));
  const taken = new Set(config.boards.map(listingKey));
  let asked = 0;
  let found = 0;
  await mapLimit([...wanted], 3, async (w) => {
    const kinds = FIND_KINDS.filter((k) => !refused.has(k));
    if (!kinds.length) return;
    const probe = await probeBoards(w.key, boardTokens(w.key), kinds, { userAgent: config.fetch.userAgent, ...opts });
    for (const k of probe.refused) {
      if (!refused.has(k)) store.pauseService(k);
      refused.add(k);
    }
    const boards = probe.boards.flatMap((b) => {
      if (!b.jobs.length || taken.has(listingKey(b))) return [];
      const proof = boardProof(w, b.token, b.jobs);
      if (!proof) return [];
      const fit = boardFit(store, config, profile, w.name, b.jobs);
      // Neither known to be theirs nor of any use: another company's board, most likely.
      if (proof === "name" && !fit.fits) return [];
      return [{ ats: b.ats, token: b.token, company: boardName(w, b.ats, b.jobs[0]!.company), jobs: b.jobs.length, proof, ...fit }];
    });
    boards.sort((a, b) => Number(a.proof === "name") - Number(b.proof === "name") || b.fits - a.fits || b.jobs - a.jobs);
    const board = boards[0] ?? null;
    if (board) {
      taken.add(listingKey(board));
      found++;
    }
    asked++;
    const find: BoardFind = { key: w.key, name: w.name, hires: w.hires, board };
    // An answer with a service missing is not "no board".
    if (board || (kinds.length === FIND_KINDS.length && !probe.refused.length)) store.saveBoardFind(find);
    opts.onStep?.(asked, find);
  });
  return { asked, found, refused: [...refused] };
}
