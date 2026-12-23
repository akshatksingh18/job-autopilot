// Whether a job board found under a guessed name belongs to the employer that was looked for. Precision
// first: "archer" is a board, but not Archer Aviation's, so a guess needs something besides its name.

import { slugCandidates } from "../sources/ats.ts";
import { employerKey } from "../sources/h1b.ts";
import { usState } from "../sources/lca.ts";
import { fullTitleKey } from "./search.ts";
import { normalizeText } from "./text.ts";
import type { RawJob } from "./types.ts";

/** What is known about the employer before its board is looked for. */
export interface BoardSeeker {
  /** Its name in lower case without Inc. and the like: "agility robotics". */
  key: string;
  /** States it files visas for. */
  states: readonly string[];
  /** Titles of jobs already seen from it elsewhere. */
  titles: readonly string[];
}

/** "name": only the name fits, so the user has a look first. */
export type BoardProof = "company" | "text" | "title" | "place" | "token" | "name";

export const PROOF_TEXT: Record<BoardProof, string> = {
  company: "the board carries the full name",
  text: "its postings give the full name",
  title: "it lists a job already seen from them",
  place: "it hires in a state they file visas for",
  token: "its address is the full name",
  name: "only the name fits, so look first",
};

/** Names to try: the whole one, and its first word, which needs proof from the postings. */
export function boardTokens(key: string): string[] {
  const words = key.split(" ");
  return [...new Set([words.join(""), words.join("-"), ...slugCandidates(key).slice(0, 1), words[0]!])].filter((t) => t.length >= 2);
}

/** Why the board is the employer's, or undefined when nothing but a part of the name says so. */
export function boardProof(who: BoardSeeker, token: string, jobs: readonly RawJob[]): BoardProof | undefined {
  const joined = who.key.replaceAll(" ", "");
  const whole = token.toLowerCase().replace(/[^a-z0-9]/g, "") === joined;
  const oneWord = !who.key.includes(" ");
  // One word can be anybody's name ("genesis"), so then the name itself proves nothing.
  if (!oneWord) {
    if (jobs.some((j) => employerKey(j.company) === who.key)) return "company";
    if (jobs.some((j) => ` ${normalizeText(j.descriptionText)} `.includes(` ${who.key} `))) return "text";
  }
  const seen = new Set(who.titles.map((t) => fullTitleKey(t)));
  if (seen.size && jobs.some((j) => seen.has(fullTitleKey(j.title)))) return "title";
  if (whole && !oneWord) return "token";
  if (!whole) return undefined;
  if (jobs.some((j) => j.locationText.split(";").some((p) => who.states.includes(usState(p) ?? "")))) return "place";
  return "name";
}
