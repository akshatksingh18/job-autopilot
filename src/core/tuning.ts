// Search tuning: title words the user keeps dismissing and has never kept, offered as exclusions.

import type { JobRecord, Profile, SavedSearch } from "./types.ts";
import { containsAny, containsTerm, normalizeText } from "./text.ts";
import { companyKey, titleKey } from "./search.ts";

/** Distinct dismissed roles a term must appear in before it is suggested. */
export const MIN_DISMISSED = 3;
const MAX_SUGGESTIONS = 6;
const EXAMPLES = 3;

/** Words that say nothing about the role on their own. */
const STOPWORDS = new Set(["and", "or", "of", "the", "for", "in", "with", "a", "an", "to", "at", "on", "i", "ii", "new", "remote", "hybrid", "onsite"]);

export interface ExclusionSuggestion {
  term: string;
  /** Distinct dismissed roles with the term in the title. */
  dismissed: number;
  /** Open, untriaged jobs with the term in the title, which an exclusion would affect. */
  open: number;
  examples: string[];
  /** Enabled saved searches that do not exclude the term yet. */
  searches: { id: number; name: string }[];
}

export interface TuningInput {
  dismissed: Pick<JobRecord, "company" | "title">[];
  /** Saved and applied jobs at any later stage: their words are never suggested. */
  kept: Pick<JobRecord, "title">[];
  open: Pick<JobRecord, "title">[];
  profile: Profile;
  searches: SavedSearch[];
  ignored: string[];
}

const words = (title: string): string[] =>
  normalizeText(title)
    .split(" ")
    .map((w) => w.replace(/\.+$/, ""))
    .filter(Boolean);

const usable = (w: string): boolean => w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w);

export function suggestExclusions(input: TuningInput): ExclusionSuggestion[] {
  const { profile } = input;
  const roles = new Map<string, string>();
  for (const j of input.dismissed) roles.set(`${companyKey(j.company)}|${titleKey(j.title)}`, j.title);
  const titles = [...roles.values()];
  if (titles.length < MIN_DISMISSED) return [];

  // What the user says they want is never offered for exclusion.
  const wanted = [...profile.targetTitles, ...profile.skills.flatMap((s) => [s.name, ...(s.aliases ?? [])]), ...profile.locations];
  const protectedWords = new Set(wanted.flatMap(words));

  const candidates = new Set<string>();
  for (const title of titles) {
    const ws = words(title);
    ws.forEach((w, i) => {
      if (!usable(w)) return;
      if (!protectedWords.has(w)) candidates.add(w);
      const next = ws[i + 1];
      if (next && usable(next) && !wanted.some((t) => containsTerm(t, `${w} ${next}`))) candidates.add(`${w} ${next}`);
    });
  }

  const ignored = new Set(input.ignored);
  const enabled = input.searches.filter((s) => s.enabled);
  const found: { term: string; dismissed: number; searches: ExclusionSuggestion["searches"] }[] = [];
  for (const term of candidates) {
    if (ignored.has(term) || containsAny(term, profile.avoidKeywords)) continue;
    const dismissed = titles.filter((t) => containsTerm(t, term)).length;
    if (dismissed < MIN_DISMISSED || input.kept.some((j) => containsTerm(j.title, term))) continue;
    const searches = enabled.filter((s) => !containsAny(term, s.spec.exclude)).map((s) => ({ id: s.id, name: s.name }));
    if (enabled.length && !searches.length) continue;
    found.push({ term, dismissed, searches });
  }

  // A two-word phrase replaces its words only when they never appear apart; otherwise the broader
  // single word covers it.
  const singles = new Map(found.filter((f) => !f.term.includes(" ")).map((f) => [f.term, f.dismissed]));
  const absorbed = new Set<string>();
  const phrases = found.filter((f) => {
    if (!f.term.includes(" ")) return false;
    const parts = f.term.split(" ");
    if (parts.every((p) => singles.get(p) === f.dismissed)) {
      // A longer run of words yields overlapping phrases; the first one covers it.
      if (parts.some((p) => absorbed.has(p))) return false;
      for (const p of parts) absorbed.add(p);
      return true;
    }
    return !parts.some((p) => singles.has(p));
  });

  return [...found.filter((f) => !f.term.includes(" ") && !absorbed.has(f.term)), ...phrases]
    .sort((a, b) => b.dismissed - a.dismissed || a.term.localeCompare(b.term))
    .slice(0, MAX_SUGGESTIONS)
    .map((f) => {
      const hits = input.open.filter((j) => containsTerm(j.title, f.term));
      return { ...f, open: hits.length, examples: [...new Set(hits.map((j) => j.title))].slice(0, EXAMPLES) };
    });
}
