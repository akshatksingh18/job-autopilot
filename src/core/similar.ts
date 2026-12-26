// Other open jobs worth a look from a job's page: like it at other companies, and the best at the same
// one. Titles only, with abbreviations written one way; computed on each view, nothing stored.

import { likelyFit } from "./fitwords.ts";
import { countriesOf } from "./places.ts";
import { onePerRole, otherPlaces } from "./roles.ts";
import { companyKey } from "./search.ts";
import { ageDays } from "./score.ts";
import { OLD_DAYS } from "./stillopen.ts";
import { expandTitle } from "./text.ts";
import type { JobRecord } from "./types.ts";

/** Levels and joining words say nothing about the kind of work. */
const SKIP = new Set("i ii iii iv v a an and of the for in at to with on or junior senior staff principal lead entry mid level associate intern internship new grad graduate remote hybrid onsite".split(" "));
/** Words half the titles share count for less. */
const COMMON = new Set("engineer engineering software developer manager specialist analyst scientist technical member product".split(" "));
const ENOUGH = 0.5;
const PER_COMPANY = 2;

const cache = new Map<string, Set<string>>();

function titleWords(title: string): Set<string> {
  let words = cache.get(title);
  if (!words) {
    if (cache.size > 40_000) cache.clear();
    words = new Set(expandTitle(title.replace(/\([^)]*\)/g, " ")).split(/[^a-z0-9+#]+/).filter((w) => w && !SKIP.has(w)));
    cache.set(title, words);
  }
  return words;
}

const weigh = (w: string) => (COMMON.has(w) ? 0.4 : 1);

/** How much two titles name the same work, 0 to 1. */
export function titleLikeness(a: string, b: string): number {
  const x = titleWords(a);
  const y = titleWords(b);
  let shared = 0;
  let all = 0;
  for (const w of x) {
    all += weigh(w);
    if (y.has(w)) shared += weigh(w);
  }
  for (const w of y) if (!x.has(w)) all += weigh(w);
  return all ? shared / all : 0;
}

export interface OtherJobs {
  similar: JobRecord[];
  sameCompany: JobRecord[];
  /** The same role in other places. */
  places: JobRecord[];
}

export function otherJobs(job: JobRecord, open: readonly JobRecord[], now = Date.now(), limit = 6): OtherJobs {
  const own = companyKey(job.company);
  const at = countriesOf(job.locationText);
  const usable = open.filter((j) => j.id !== job.id && j.dedupeKey !== job.dedupeKey && j.stage !== "dismissed" && !j.score?.blocked);
  const byFit = (a: JobRecord, b: JobRecord) => (b.score?.total ?? 0) - (a.score?.total ?? 0) || a.id - b.id;
  const places = otherPlaces(job, usable);
  const placeIds = new Set(places.map((j) => j.id));
  const near = usable
    .filter((j) => companyKey(j.company) !== own)
    .flatMap((j) => {
      const like = titleLikeness(job.title, j.title);
      if (like < ENOUGH) return [];
      const place = (job.remote && j.remote) || countriesOf(j.locationText).some((c) => at.includes(c));
      return [{ j, fits: likelyFit(j, job.score?.abroad), like: like + (j.seniority === job.seniority ? 0.15 : 0) + (place ? 0.15 : 0) + (ageDays(j, now) <= OLD_DAYS ? 0.2 : 0) }];
    })
    .sort((a, b) => Number(b.fits) - Number(a.fits) || b.like - a.like || byFit(a.j, b.j));
  const perCompany = new Map<string, number>();
  const similar: JobRecord[] = [];
  for (const j of onePerRole(near.slice(0, limit * 20).map((n) => n.j))) {
    const key = companyKey(j.company);
    const n = perCompany.get(key) ?? 0;
    if (n >= PER_COMPANY) continue;
    perCompany.set(key, n + 1);
    if (similar.push(j) >= limit) break;
  }
  const company = own ? usable.filter((j) => companyKey(j.company) === own && !placeIds.has(j.id)).sort(byFit) : [];
  return { similar, places, sameCompany: onePerRole(company).slice(0, limit) };
}
