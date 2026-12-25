// One role posted once per city: which open postings are the same job in other places, so lists show it
// once and name the rest. Worked out on each view; every posting stays a job of its own.

import { companyKey, titleKey } from "./search.ts";
import { expandTitle } from "./text.ts";
import type { JobRecord } from "./types.ts";

/** How much of the two texts must match line for line: with the same title, and when only its brackets differ. */
const SAME_TITLE = 0.6;
const OTHER_BRACKETS = 0.9;
/** Shorter lines are headings and single words, which most postings of one company share. */
const LINE = 25;

const keys = new Map<string, string>();

function roleKey(job: JobRecord): string {
  const name = `${job.company}\n${job.title}`;
  let key = keys.get(name);
  if (key === undefined) {
    if (keys.size > 40_000) keys.clear();
    const company = companyKey(job.company);
    const title = titleKey(job.title);
    key = company && title ? `${company}|${title}` : "";
    keys.set(name, key);
  }
  return key;
}

/** Kept with the record it was read from: one page compares the same jobs several times. */
const linesOf = new WeakMap<JobRecord, Set<string>>();
function lines(job: JobRecord): Set<string> {
  let set = linesOf.get(job);
  if (!set) linesOf.set(job, (set = new Set(job.description.split("\n").map((l) => l.trim()).filter((l) => l.length > LINE))));
  return set;
}

function likeness(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const l of a) if (b.has(l)) shared++;
  const all = a.size + b.size - shared;
  return all ? shared / all : 0;
}

/** Jobs that are the same role, by job id; a job on its own is not listed. */
export function sameRoles(jobs: readonly JobRecord[]): Map<number, JobRecord[]> {
  const byKey = new Map<string, JobRecord[]>();
  for (const j of jobs) {
    const key = roleKey(j);
    if (!key) continue;
    const list = byKey.get(key);
    if (list) list.push(j);
    else byKey.set(key, [j]);
  }
  const out = new Map<number, JobRecord[]>();
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const roles: { title: string; text: Set<string>; visa: string; jobs: JobRecord[] }[] = [];
    for (const j of list) {
      const title = expandTitle(j.title);
      const text = lines(j);
      // A posting that says something else about visas is worth its own line.
      const role = roles.find((r) => r.visa === j.visa.status && likeness(r.text, text) >= (r.title === title ? SAME_TITLE : OTHER_BRACKETS));
      if (role) role.jobs.push(j);
      else roles.push({ title, text, visa: j.visa.status, jobs: [j] });
    }
    for (const r of roles) if (r.jobs.length > 1) for (const j of r.jobs) out.set(j.id, r.jobs);
  }
  return out;
}

/** The other open postings of a job's role, best first. */
export function otherPlaces(job: JobRecord, open: readonly JobRecord[]): JobRecord[] {
  const key = roleKey(job);
  if (!key) return [];
  const same = open.filter((j) => j.id !== job.id && roleKey(j) === key);
  return (sameRoles([job, ...same]).get(job.id) ?? []).filter((j) => j.id !== job.id).sort((a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0) || a.id - b.id);
}

/** The first posting of each role, in the order given. */
export function onePerRole(jobs: readonly JobRecord[], roles = sameRoles(jobs)): JobRecord[] {
  const shown = new Set<JobRecord[]>();
  return jobs.filter((j) => {
    const role = roles.get(j.id);
    if (!role) return true;
    if (shown.has(role)) return false;
    shown.add(role);
    return true;
  });
}

/** "also in Austin, TX and 2 more places"; empty for a role posted once. `here` is the shown posting's own place. */
export function alsoIn(others: readonly JobRecord[], here = ""): string {
  const parts = (text: string) => text.split(";").map((p) => p.trim()).filter(Boolean);
  const own = new Set(parts(here));
  const places = [...new Set(others.flatMap((j) => parts(j.locationText)))].filter((p) => !own.has(p));
  if (!others.length) return "";
  if (!places.length) return `${others.length + 1} postings`;
  const first = places[0]!.length > 40 ? `${places[0]!.slice(0, 40).replace(/[\s,;]+\S*$/, "")}…` : places[0]!;
  const more = places.length - 1;
  return `also in ${first}${more ? ` and ${more} more place${more === 1 ? "" : "s"}` : ""}`;
}
