// Which stored postings are the same opening. Precision first: a wrong match hides a real job, so two
// postings of one board are copies only when they say the same thing about the same place, and copies
// from other sources need the same title, brackets included, and a place in common.

import { normalizeText } from "./text.ts";

export interface Posting {
  id: number;
  /** `company|title` part of the dedupe key. */
  role: string;
  listingKey: string | null;
  locationText: string;
  remote: boolean;
  /** Source rank: the higher one is shown. */
  rank: number;
  /** In the pipeline, so its own record stays the one shown. */
  tracked: boolean;
  /** Read only for two postings of one board. */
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

/** For every posting, the copy that stands for it, or null when it is that copy itself. */
export function linkCopies(postings: readonly Posting[]): Map<number, number | null> {
  const out = new Map<number, number | null>();
  const shown = new Map<string, Posting[]>();
  const order = [...postings].sort((a, b) => Number(b.tracked) - Number(a.tracked) || b.rank - a.rank || a.id - b.id);
  for (const p of order) {
    const list = shown.get(p.role) ?? [];
    // Two tracked applications are two records, whatever the postings say.
    const copy = p.tracked ? undefined : list.find((s) => sameOpening(s, p));
    out.set(p.id, copy?.id ?? null);
    if (!copy) shown.set(p.role, [...list, p]);
  }
  return out;
}
