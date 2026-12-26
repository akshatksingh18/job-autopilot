// The Find box: jobs, companies, people and pages by name, best match first. A page or a part of one is
// also found by the everyday words for what is on it.

import type { JobRecord, Stage } from "./types.ts";

export interface Hit {
  kind: "Page" | "Company" | "Person" | "Job";
  label: string;
  note: string;
  href: string;
}

export interface PageLink {
  label: string;
  href: string;
  /** Other words people look for it by. */
  also?: string;
}

export interface FindSources {
  /** Called only when something was typed. */
  jobs: () => JobRecord[];
  pages: PageLink[];
  people: { name: string; company: string; title: string | null }[];
  stageLabel: (stage: Stage) => string;
}

const MOST = 60;
const MOST_COMPANIES = 5;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** 0 when the text starts with the query, 1 when a word in it does, 2 when it only contains it. */
function closeness(text: string, query: string): number | undefined {
  const at = plain(text).indexOf(query);
  if (at < 0) return undefined;
  return at === 0 ? 0 : /[\s(/&.,-]/.test(plain(text)[at - 1] ?? "") ? 1 : 2;
}

const SMALL = new Set("a an and at change do edit find for how i in is my of on or see set show the to what where with your".split(" "));
const wordsOf = (s: string) => plain(s).split(/[^a-z0-9+#]+/).filter(Boolean);

/** The words of a search that say something: "hide a company" is about "hide" and "company". */
export const askedWords = (query: string) => query.split(/\s+/).filter((w) => w && !SMALL.has(plain(w)));

/** "company" and "companies", "skill" and "skills" are the same to a search. */
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:ies|y|s)$/, "") : w);

/** Every word that matters starts a word of the text: "hide a company" is Hidden companies, "ml engineer globex" a job there. */
function everyWord(text: string, query: string): boolean {
  const asked = askedWords(query).flatMap(wordsOf);
  const has = wordsOf(text);
  return asked.length > 0 && asked.every((w) => has.some((h) => h.startsWith(stem(w))));
}

export function findAnything(text: string, from: FindSources): Hit[] {
  const query = plain(text.trim());
  if (!query) return [];
  const out: (Hit & { rank: number })[] = [];
  const add = (hit: Hit, near: number | undefined, base: number) => near !== undefined && out.push({ ...hit, rank: near * 10 + base });
  for (const p of from.pages) add({ kind: "Page", label: p.label, note: "Page", href: p.href }, closeness(p.label, query) ?? (everyWord(`${p.label} ${p.also ?? ""}`, query) ? 1 : undefined), 0);
  const jobs = from.jobs();
  const companies = new Map<string, number>();
  for (const j of jobs) if (!j.closedAt && j.duplicateOf === null) companies.set(j.company, (companies.get(j.company) ?? 0) + 1);
  [...companies]
    .flatMap(([name, n]) => (closeness(name, query) === undefined ? [] : [{ name, n }]))
    .slice(0, MOST_COMPANIES)
    .forEach(({ name, n }) => add({ kind: "Company", label: name, note: `${n} open job${n === 1 ? "" : "s"}`, href: `/company?${new URLSearchParams({ name })}` }, closeness(name, query), 1));
  for (const p of from.people)
    add({ kind: "Person", label: p.name, note: [p.title, p.company].filter(Boolean).join(", "), href: `/company?${new URLSearchParams({ name: p.company })}` }, closeness(p.name, query), 2);
  for (const j of jobs) {
    if (j.duplicateOf !== null) continue;
    const near = closeness(j.title, query) ?? (closeness(j.company, query) !== undefined || everyWord(`${j.title} ${j.company}`, query) ? 2 : undefined);
    add({ kind: "Job", label: j.title, note: [j.company, j.stage ? from.stageLabel(j.stage) : j.closedAt ? "closed" : ""].filter(Boolean).join(", "), href: `/job/${j.id}` }, near, j.stage && j.stage !== "dismissed" ? 2 : 3);
  }
  return out
    .map((h, i) => ({ h, i }))
    .sort((a, b) => a.h.rank - b.h.rank || a.i - b.i)
    .slice(0, MOST)
    .map(({ h: { rank: _rank, ...hit } }) => hit);
}
