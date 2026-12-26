// Which stored postings are the same opening. Precision first: a wrong match hides a real job, so two
// postings of one board are copies only when they say the same thing about the same place, and copies
// from other sources need a place in common and the same title, brackets included, or else nearly the same text.

import { companyKey } from "./search.ts";
import { normalizeText } from "./text.ts";

export interface Posting {
  id: number;
  /** `company|title` part of the dedupe key. */
  role: string;
  source: string;
  listingKey: string | null;
  locationText: string;
  remote: boolean;
  /** Source rank: the higher one is shown. */
  rank: number;
  /** In the pipeline, so its own record stays the one shown. */
  tracked: boolean;
  /** Read only for two postings of one board, or two titles of one company from different sources. */
  text: () => string;
}

const PLACE_NAMES: [RegExp, string][] = [
  [/\b(?:nyc|new york city)\b/g, "new york"],
  [/\bsf\b/g, "san francisco"],
  [/\b(?:u\.s\.a?\.?|usa?)(?= |$)/g, "united states"],
  [/\b(?:u\.k\.?|uk)(?= |$)/g, "united kingdom"],
];
const NOT_A_PLACE = /\b(?:remote|hybrid|on ?site|in office|office|anywhere|worldwide|global|in the world|only|based|first|friendly|preferred|flexible|multiple locations|in)\b/g;

const placeText = (s: string): string => PLACE_NAMES.reduce((t, [from, to]) => t.replace(from, to), normalizeText(s));

/** The places a location names, first words only: "New York, NY; Remote - US" is new york and united states. */
export function placesIn(locationText: string): string[] {
  const parts = locationText.split(/[;|/+&()]| or | and |\s[-–—]\s/i).map((p) => placeText(p.split(",")[0]!).replace(NOT_A_PLACE, " ").replace(/\s+/g, " ").trim());
  return [...new Set(parts.filter((p) => /[a-z]{2}/.test(p)))];
}

const names = (text: string, place: string) => ` ${text} `.includes(` ${place} `);

/** Whether two postings can be for the same place; one that names none fits any, plain "Remote" only a remote one. */
export function sharePlace(a: Pick<Posting, "locationText" | "remote">, b: Pick<Posting, "locationText" | "remote">): boolean {
  const [pa, pb] = [placesIn(a.locationText), placesIn(b.locationText)];
  if (pa.length && pb.length) {
    const [ta, tb] = [placeText(a.locationText), placeText(b.locationText)];
    return pa.some((p) => names(tb, p)) || pb.some((p) => names(ta, p));
  }
  if (!a.locationText.trim() || !b.locationText.trim()) return true;
  const remote = (p: Pick<Posting, "locationText" | "remote">) => p.remote || /\bremote\b|\banywhere\b/i.test(p.locationText);
  return remote(a) && remote(b);
}

export function sameOpening(a: Posting, b: Posting): boolean {
  if (a.role !== b.role) return false;
  if (a.listingKey !== null && a.listingKey === b.listingKey) return placeText(a.locationText) === placeText(b.locationText) && a.text() === b.text();
  return sharePlace(a, b);
}

/** Runs of eight words, which two texts share only when one was copied from the other. */
function runs(text: string): Set<string> {
  const words = normalizeText(text).split(/[^a-z0-9+#]+/).filter(Boolean);
  return new Set(words.slice(7).map((_, i) => words.slice(i, i + 8).join(" ")));
}

const COPIED = 0.8;
/** Shorter texts are too often the same boilerplate. */
const ENOUGH_RUNS = 40;

/** Whether another text is nearly the same as this one; only one that repeats a whole line of it is compared in full. */
function copyReader(text: string): (other: string) => boolean {
  const own = runs(text);
  if (own.size < ENOUGH_RUNS) return () => false;
  const lines = text.split("\n").map((l) => l.trim().slice(0, 120)).filter((l) => l.length >= 60);
  const probes = lines.filter((_, i) => i % Math.ceil(lines.length / 6) === 0);
  return (other) => {
    if (!probes.some((p) => other.includes(p))) return false;
    const theirs = runs(other);
    const shared = [...own].filter((r) => theirs.has(r)).length;
    return theirs.size >= ENOUGH_RUNS && shared >= COPIED * Math.min(own.size, theirs.size);
  };
}

const levelWords = (role: string): string => (role.match(/\b(?:intern|junior|jr|mid|senior|sr|staff|principal|lead|manager|director|head|i{1,3}|iv|v|[1-5])\b/g) ?? []).sort().join(" ");

/** One job of one company that two sources give different titles: the same level and place, and nearly the same text. */
function sameUnderAnotherTitle(p: Posting, others: readonly Posting[]): Posting | undefined {
  const near = others.filter((o) => o.source !== p.source && levelWords(o.role) === levelWords(p.role) && sharePlace(o, p));
  if (!near.length) return undefined;
  const text = p.text();
  const copied = copyReader(text);
  return near.find((o) => {
    const other = o.text();
    // An excerpt can be no more than the company's introduction, which all its jobs share.
    return Math.min(text.length, other.length) * 2 >= Math.max(text.length, other.length) && copied(other);
  });
}

/**
 * Postings with nearly the same text under another company name (two staffing agencies hiring for one
 * client, or an employer with two names), or from another source under another title for the same place.
 */
export function copiedElsewhere<T extends { id: number; source: string; company: string; locationText: string; remote: boolean; description: string }>(job: T, pool: readonly T[]): T[] {
  const copied = copyReader(job.description);
  const key = companyKey(job.company);
  return pool.filter((other) => {
    if (other.id === job.id || (companyKey(other.company) === key && (other.source === job.source || !sharePlace(job, other)))) return false;
    return copied(other.description);
  });
}

/** For every posting, the copy that stands for it, or null when it is that copy itself. */
export function linkCopies(postings: readonly Posting[]): Map<number, number | null> {
  const out = new Map<number, number | null>();
  const shown = new Map<string, Posting[]>();
  const order = [...postings].sort((a, b) => Number(b.tracked) - Number(a.tracked) || b.rank - a.rank || a.id - b.id);
  for (const p of order) {
    const company = p.role.split("|")[0]!;
    const list = shown.get(company) ?? shown.set(company, []).get(company)!;
    // Two tracked applications are two records, whatever the postings say.
    const copy = p.tracked ? undefined : list.find((s) => sameOpening(s, p)) ?? sameUnderAnotherTitle(p, list);
    out.set(p.id, copy?.id ?? null);
    if (!copy) list.push(p);
  }
  return out;
}
