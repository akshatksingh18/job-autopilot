// Aggregated feeds with free public APIs. Each one's terms are honoured: Remotive asks for at most
// a few calls a day and a link back; HN data comes from the official Algolia mirror.

import type { FeedKind, ListingResult, RawJob } from "../core/types.ts";
import { htmlToText } from "../core/text.ts";
import { fetchJson, type HttpOptions } from "./http.ts";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const iso = (v: unknown): string | undefined => {
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === "string" && v) {
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}Z`);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  return undefined;
};

export interface FeedConfig {
  enabled: boolean;
  /** Remotive category slug, e.g. "software-dev" or "data". */
  category?: string | undefined;
  search?: string | undefined;
  /** Arbeitnow pages to read (100 jobs each). */
  pages?: number | undefined;
}

/** Minimum hours between calls, from each provider's published terms. */
export const FEED_MIN_INTERVAL_HOURS: Record<FeedKind, number> = {
  remotive: 6,
  arbeitnow: 1,
  hn: 1,
};

// ---------- Remotive ----------

export function parseRemotive(json: unknown): RawJob[] {
  return arr(obj(json).jobs).map((j0) => {
    const j = obj(j0);
    const salary = str(j.salary);
    const desc = htmlToText(str(j.description));
    return {
      source: "remotive",
      externalId: str(j.id),
      company: str(j.company_name).trim(),
      title: str(j.title).trim(),
      url: str(j.url),
      locationText: str(j.candidate_required_location) || "Remote",
      workplace: "remote",
      department: str(j.category) || undefined,
      employmentType: str(j.job_type) || undefined,
      descriptionText: salary ? `Salary: ${salary}\n\n${desc}` : desc,
      postedAt: iso(j.publication_date),
      tags: arr(j.tags).map(str).filter(Boolean),
    } satisfies RawJob;
  });
}

async function fetchRemotive(cfg: FeedConfig, opts: HttpOptions): Promise<ListingResult> {
  const q = new URLSearchParams();
  if (cfg.category) q.set("category", cfg.category);
  if (cfg.search) q.set("search", cfg.search);
  const json = await fetchJson(`https://remotive.com/api/remote-jobs?${q}`, opts);
  return { listingKey: `remotive:${cfg.category ?? ""}:${cfg.search ?? ""}`, complete: true, jobs: parseRemotive(json) };
}

// ---------- Arbeitnow ----------

export function parseArbeitnow(json: unknown): RawJob[] {
  return arr(obj(json).data).map((j0) => {
    const j = obj(j0);
    return {
      source: "arbeitnow",
      externalId: str(j.slug),
      company: str(j.company_name).trim(),
      title: str(j.title).trim(),
      url: str(j.url),
      locationText: str(j.location),
      workplace: j.remote === true ? "remote" : undefined,
      employmentType: arr(j.job_types).map(str).join(", ") || undefined,
      descriptionText: htmlToText(str(j.description)),
      postedAt: iso(j.created_at),
      tags: arr(j.tags).map(str).filter(Boolean),
    } satisfies RawJob;
  });
}

async function fetchArbeitnow(cfg: FeedConfig, opts: HttpOptions): Promise<ListingResult> {
  const jobs: RawJob[] = [];
  const pages = Math.max(1, Math.min(cfg.pages ?? 2, 10));
  for (let p = 1; p <= pages; p++) {
    const json = await fetchJson(`https://www.arbeitnow.com/api/job-board-api?page=${p}`, opts);
    const batch = parseArbeitnow(json);
    jobs.push(...batch);
    if (!obj(obj(json).links).next) break;
  }
  // Only the first pages are read, so the listing is partial and nothing is closed from it.
  return { listingKey: "arbeitnow", complete: false, jobs };
}

// ---------- Hacker News "Who is hiring?" ----------

const ROLE_WORDS = /\b(engineer|developer|scientist|researcher|architect|designer|manager|lead|analyst|sre|devops|mlops|ml|ai|data|backend|frontend|full[- ]?stack|founding|intern|head of|director|cto|vp)\b/i;
const PLACE_WORDS = /\b(remote|onsite|on-site|hybrid|in[- ]office|relocation|anywhere)\b|,\s*[A-Z]{2}\b|\b(?:SF|NYC|USA|US|UK|EU)\b/;

/** Splits the conventional "Company | Role | Location | ..." header of a hiring comment. */
export function parseHnHeader(firstLine: string): { company: string; title: string; location: string } {
  const parts = firstLine
    .split(/\s+\|\s+|\s+\|\s*|\s*\|\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const company = (parts[0] ?? "").replace(/\s*\(.*?\)\s*$/, "").slice(0, 80);
  const rest = parts.slice(1);
  const title = rest.find((p) => ROLE_WORDS.test(p) && !PLACE_WORDS.test(p)) ?? rest.find((p) => ROLE_WORDS.test(p)) ?? "";
  const location = rest.filter((p) => p !== title && PLACE_WORDS.test(p)).join("; ");
  return { company, title: title.slice(0, 140), location };
}

export function parseHnThread(json: unknown): RawJob[] {
  const out: RawJob[] = [];
  for (const c0 of arr(obj(json).children)) {
    const c = obj(c0);
    const html = str(c.text);
    if (!html) continue;
    const text = htmlToText(html);
    const firstLine = text.split("\n")[0] ?? "";
    if (!firstLine.includes("|")) continue;
    const head = parseHnHeader(firstLine);
    if (!head.company) continue;
    out.push({
      source: "hn",
      externalId: str(c.id),
      company: head.company,
      title: head.title || "See posting",
      url: `https://news.ycombinator.com/item?id=${str(c.id)}`,
      locationText: head.location,
      descriptionText: text,
      postedAt: iso(c.created_at),
    });
  }
  return out;
}

async function fetchHn(opts: HttpOptions): Promise<ListingResult> {
  const search = obj(
    await fetchJson("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10", opts),
  );
  const story = arr(search.hits)
    .map(obj)
    .find((h) => /who is hiring/i.test(str(h.title)));
  if (!story) return { listingKey: "hn", complete: false, jobs: [] };
  const thread = await fetchJson(`https://hn.algolia.com/api/v1/items/${encodeURIComponent(str(story.objectID))}`, {
    ...opts,
    timeoutMs: Math.max(opts.timeoutMs ?? 0, 45_000),
  });
  return { listingKey: `hn:${str(story.objectID)}`, complete: false, jobs: parseHnThread(thread) };
}

export async function fetchFeed(kind: FeedKind, cfg: FeedConfig, opts: HttpOptions = {}): Promise<ListingResult> {
  switch (kind) {
    case "remotive":
      return fetchRemotive(cfg, opts);
    case "arbeitnow":
      return fetchArbeitnow(cfg, opts);
    case "hn":
      return fetchHn(opts);
  }
}
