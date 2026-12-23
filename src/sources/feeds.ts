// Aggregated feeds with free public APIs or RSS. Each one's terms are honoured (sources.md): at most
// the stated or cached refresh rate, the provider named beside its jobs, and its own links kept.

import type { FeedKind, ListingResult, RawJob } from "../core/types.ts";
import { inferCountry } from "../core/places.ts";
import { decodeEntities, htmlToText } from "../core/text.ts";
import { fetchJson, fetchText, type HttpOptions } from "./http.ts";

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
  /** Remotive category slug, e.g. "software-dev" or "data"; Jobicy industries, separated by commas. */
  category?: string | undefined;
  /** Search words; Himalayas takes several, separated by commas (one request each, five at most), and so does Jobicy (one request for all). */
  search?: string | undefined;
  /** Himalayas levels, e.g. "Entry-level,Mid-level"; Jobicy ones, e.g. "entry-level,midweight". */
  seniority?: string | undefined;
  /** Arbeitnow or Jobicy pages to read (100 jobs each). */
  pages?: number | undefined;
  /** Jobicy places, e.g. "usa,canada". */
  geo?: string | undefined;
}

/** What a feed starts with when it is switched on in the app and has no settings yet. */
export function feedDefaults(kind: FeedKind, countries: readonly string[]): Omit<FeedConfig, "enabled"> {
  if (kind === "remotive") return { category: "software-dev" };
  if (kind === "jobicy") return { category: JOBICY_INDUSTRIES, ...(countries.length === 1 && countries[0] === "US" ? { geo: "usa" } : {}) };
  return {};
}

const JOBICY_INDUSTRIES = "engineering,data-science";

/** Minimum hours between calls, from each provider's published terms or how long it caches its feed. */
export const FEED_MIN_INTERVAL_HOURS: Record<FeedKind, number> = {
  remotive: 6,
  arbeitnow: 1,
  hn: 1,
  weworkremotely: 1,
  moaijobs: 12,
  himalayas: 4,
  jobfound: 1,
  jobicy: 3,
};

/** Feeds that carry every profession, so refresh keeps only titles near the profile's targets. */
export const GENERAL_FEEDS: ReadonlySet<FeedKind> = new Set<FeedKind>(["weworkremotely", "moaijobs", "himalayas", "jobfound", "jobicy"]);

/** Piecework that trains AI models, often listed as "Software Engineer (AI Training)", and firms that offer little else; not an engineering job. */
export const isGig = (title: string, company = ""): boolean =>
  /^(?:alignerr|dataannotation(?:\.tech)?|outlier(?: ai)?|remotasks)$/i.test(company.trim()) || /\bai (?:model )?train(?:ing|er|ers)\b|\bai tutor\b|\bannotat(?:or|ors|ion)\b|\bdata label/i.test(title);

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

const ROLE_WORDS =
  /\b(?:engineer(?:s|ing)?|developers?|programmers?|coders?|sysadmins?|administrators?|executives?|scientists?|researchers?|architects?|designers?|(?:product|project|program|engineering|account|office|general|community|growth|marketing|sales|operations|success|delivery) managers?|managers?|(?:tech|team|engineering|design|product|growth|marketing) leads?|leads?|analysts?|specialists?|consultants?|testers?|recruiters?|writers?|sre|devops|mlops|swe|sdet|backend|back[- ]end|frontend|front[- ]end|full[- ]?stack|founding|interns?|head of|directors?|cto|vp|eng(?:['’]?s)?|reps?|co-?founders?|chief of staff)\b/i;
const ROLES_IN_GENERAL = /\b(?:multiple|various|several|many|all|open)\b[^|]{0,30}\b(?:roles?|positions?|openings?)\b/i;
const WORK_MODE = /\b(?:remote(?:ly)?|on-?site|hybrid|in[- ]?(?:office|person)|anywhere|worldwide)\b/i;
const PLACE_WORDS = /,\s*[A-Z]{2}\b|\b(?:SF|NYC|LA|DC|USA?|UK|EU|EMEA|EST|PST|CET|Bay Area|Europe|LATAM)\b/;
const LINK = /https?:\/\/\S+|\bwww\.\S+|^\(?[\w-]+(?:\.[\w-]+)*\.(?:com|ai|io|dev|co|org|net|app|xyz|tech|so|gg|us|eu)(?:\/\S*)?\)?$/i;
const PAY = /[$€£]\s?\d|\b\d{2,3}\s?k\b/i;

/** One to three words: a company, not a description. */
const NAME = /^[^\s,]+(?:\s[^\s,]+){0,2}$/;
const NOT_A_NAME = /\b(?:hiring|full[- ]?time|part[- ]?time|contract|roles?|positions?|visa)\b/i;
/** "U.S. citizens" and "US visa" are about papers, not a place. */
const PAPERS = /^\W*(?:(?:US|U\.S\.?|EU|UK)\s+)?(?:citizen|visa|work authori[sz]ation|clearance)/i;

const isPlace = (part: string): boolean => !PAPERS.test(part) && (WORK_MODE.test(part) || PLACE_WORDS.test(part) || inferCountry(part) !== "unknown");

/** Splits the conventional "Company | Role | Location | ..." header of a hiring comment. */
export function parseHnHeader(firstLine: string): { company: string; title: string; location: string } {
  const parts = firstLine
    .split(/\s+\|\s+|\s+\|\s*|\s*\|\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  // A long part is a sentence that ran on from the header.
  const rest = parts.slice(1).map((p) => p.replace(LINK, "").trim()).filter((p) => p && p.length <= 200);
  // Some write "Role | Company | ...".
  const swapped = ROLE_WORDS.test(parts[0] ?? "") && !rest.some((p) => ROLE_WORDS.test(p)) && NAME.test(rest[0] ?? "") && !isPlace(rest[0]!) && !NOT_A_NAME.test(rest[0]!);
  if (swapped) [parts[0], rest[0]] = [rest[0]!, parts[0]!];
  const company = (parts[0] ?? "").split("|")[0]!.replace(/\s*\(.*?\)\s*$/, "").replace(/[\s:,–-]*https?:\/\/\S+/g, "").replace(/^\*+|\*+$/g, "").trim().slice(0, 80);
  const roles = rest.filter((p) => ROLE_WORDS.test(p) && !/^(?:full|part)[- ]?time\b/i.test(p));
  const title = roles.find((p) => !isPlace(p) && !PAY.test(p)) ?? roles.find((p) => !isPlace(p)) ?? roles[0] ?? (rest.some((p) => ROLES_IN_GENERAL.test(p)) ? "Multiple roles" : "");
  const location = rest.filter((p) => p !== title && !roles.includes(p) && p.length <= 120 && !PAY.test(p) && isPlace(p)).join("; ");
  return { company, title: title.slice(0, 140), location };
}

const BULLET = /^\s*(?:[-•*–—]|>+|\d+[.)])\s*/;

/** The roles a comment lists under a header that names none: bullets first, then "hiring a ...". */
export function rolesInBody(lines: string[]): string {
  const named: string[] = [];
  for (const line of lines) {
    if (!BULLET.test(line)) continue;
    const role = line.replace(BULLET, "").split(/\s+[-–—|]+>?\s+|\s*[(:|]|\.\s|\s*https?:|,\s(?=[a-z])/)[0]!.trim();
    if (role.length > 4 && role.length <= 70 && /^[A-Z]/.test(role) && /[a-z]/.test(role) && ROLE_WORDS.test(role) && !/[.!?]$/.test(role) && !named.includes(role)) named.push(role);
  }
  if (named.length) return named.slice(0, 4).join(", ") + (named.length > 4 ? ` and ${named.length - 4} more` : "");
  const m = /\b(?:hiring|looking for|seeking)\s+(?:an?\s+)((?:[A-Z][\w/+-]*\s+){0,4}[A-Z][\w/+-]*)/.exec(lines.join(" "));
  return m && ROLE_WORDS.test(m[1]!) ? m[1]! : "";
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
    // Some post here by mistake to look for work themselves.
    if (!head.company || /^seeking (?:work|freelanc)/i.test(head.company)) continue;
    out.push({
      source: "hn",
      externalId: str(c.id),
      company: head.company,
      title: head.title || rolesInBody(text.split("\n").slice(1)) || "See posting",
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

// ---------- RSS and Atom feeds ----------

/** The items of an RSS or Atom document; just enough XML for these feeds. */
function feedItems(xml: string, tag: "item" | "entry"): string[] {
  const items = xml.match(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, "g")) ?? [];
  // An empty document means the feed broke, not that every job closed.
  if (!items.length) throw new Error("the feed has no jobs");
  return items;
}

/** The text of an element's first occurrence, CDATA or escaped. */
export function tagText(item: string, name: string): string {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(item);
  const body = m?.[1] ?? "";
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(body);
  return (cdata ? cdata[1]! : decodeEntities(body)).trim();
}

const day = (v: string): string | undefined => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

/** We Work Remotely titles read "Company: Role"; `region` and `country` say where one may live. */
export function parseWeWorkRemotely(xml: string): RawJob[] {
  return feedItems(xml, "item").flatMap((it) => {
    const m = /^(.+?):\s+(.+)$/.exec(tagText(it, "title"));
    const url = tagText(it, "link");
    if (!m || !url) return [];
    const region = tagText(it, "region");
    const countries = tagText(it, "country").replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "").split(/,\s*(?:and\s+)?|\s+and\s+/).map((c) => c.trim()).filter(Boolean);
    const place = /anywhere/i.test(region) ? "Anywhere in the world" : countries.join("; ") || region;
    return [{
      source: "weworkremotely",
      externalId: tagText(it, "guid") || url,
      company: m[1]!.trim(),
      title: m[2]!.trim(),
      url,
      locationText: place ? `Remote (${place})` : "Remote",
      workplace: "remote",
      employmentType: tagText(it, "type") || undefined,
      descriptionText: htmlToText(tagText(it, "description")),
      postedAt: day(tagText(it, "pubDate")),
    } satisfies RawJob];
  });
}

/** MoAIJobs titles read "Role at Company"; the feed holds every job of the last 30 days. */
export function parseMoAIJobs(xml: string): RawJob[] {
  return feedItems(xml, "item").flatMap((it) => {
    const company = tagText(it, "job:company");
    const full = tagText(it, "title");
    const url = tagText(it, "link");
    if (!company || !url) return [];
    return [{
      source: "moaijobs",
      externalId: tagText(it, "guid") || url,
      company,
      title: full.endsWith(` at ${company}`) ? full.slice(0, -company.length - 4).trim() : full,
      url,
      locationText: tagText(it, "job:location"),
      descriptionText: htmlToText(tagText(it, "description")),
      postedAt: day(tagText(it, "pubDate")),
    } satisfies RawJob];
  });
}

export function parseJobfound(xml: string): RawJob[] {
  return feedItems(xml, "entry").flatMap((it) => {
    const link = (rel: string) => decodeEntities(new RegExp(`<link(?=[^>]*rel="${rel}")[^>]*href="([^"]+)"`).exec(it)?.[1] ?? "");
    const labels = [...it.matchAll(/<category term="([^"]*)" label="([^"]*)"/g)].map((m) => [decodeEntities(m[1]!), decodeEntities(m[2]!)] as const);
    const url = link("alternate");
    const company = tagText(/<author>[\s\S]*?<\/author>/.exec(it)?.[0] ?? "", "name");
    if (!url || !company) return [];
    const pay = labels.find(([t]) => t === "salary")?.[1] ?? "";
    const text = htmlToText(tagText(it, "content") || tagText(it, "summary"));
    return [{
      source: "jobfound",
      externalId: tagText(it, "id") || url,
      company,
      title: tagText(it, "title"),
      url,
      applyUrl: link("related") || undefined,
      locationText: labels.filter(([t]) => t.startsWith("location:")).map(([t]) => t.slice(9)).join("; "),
      employmentType: labels.find(([, l]) => l.startsWith("Job Type: "))?.[1].slice(10),
      descriptionText: pay && !/competitive/i.test(pay) ? `${pay}\n\n${text}` : text,
      postedAt: day(tagText(it, "published")),
    } satisfies RawJob];
  });
}

// ---------- Himalayas ----------

export function parseHimalayas(json: unknown): RawJob[] {
  return arr(obj(json).jobs).flatMap((j0) => {
    const j = obj(j0);
    const url = str(j.applicationLink);
    if (!url || (typeof j.expiryDate === "number" && j.expiryDate * 1000 < Date.now())) return [];
    const places = arr(j.locationRestrictions).map(str).filter(Boolean);
    const min = typeof j.minSalary === "number" ? j.minSalary : undefined;
    const max = typeof j.maxSalary === "number" ? j.maxSalary : undefined;
    const interval = ({ annual: "year", monthly: "month", hourly: "hour" } as const)[str(j.salaryPeriod)];
    return [{
      source: "himalayas",
      externalId: str(j.guid) || url,
      company: str(j.companyName).trim(),
      title: str(j.title).trim(),
      url,
      locationText: `Remote (${places.join("; ") || "Anywhere in the world"})`,
      workplace: "remote",
      employmentType: str(j.employmentType) || undefined,
      descriptionText: htmlToText(str(j.description)),
      postedAt: iso(j.pubDate),
      salary: (min || max) && interval && str(j.currency) ? { min, max, currency: str(j.currency), interval, origin: "structured" } : undefined,
    } satisfies RawJob];
  });
}

async function fetchHimalayas(cfg: FeedConfig, opts: HttpOptions): Promise<ListingResult> {
  const searches = (cfg.search ?? "machine learning engineer").split(",").map((q) => q.trim()).filter(Boolean).slice(0, 5);
  const byId = new Map<string, RawJob>();
  for (const search of searches) {
    const q = new URLSearchParams({ q: search, sort: "recent", ai_training: "hide" });
    if (cfg.seniority) q.set("seniority", cfg.seniority);
    for (const j of parseHimalayas(await fetchJson(`https://himalayas.app/jobs/api/search?${q}`, opts))) byId.set(j.externalId, j);
  }
  return { listingKey: "himalayas", complete: false, expireDays: 30, jobs: [...byId.values()] };
}

// ---------- Jobicy ----------

/** Its API lists the last seven days, newest first, a page at a time. */
const JOBICY_PAGES = 4;

export function parseJobicy(json: unknown): RawJob[] {
  return arr(obj(json).jobs).flatMap((j0) => {
    const j = obj(j0);
    const url = str(j.url);
    const company = decodeEntities(str(j.companyName)).trim();
    if (!url || !company || Date.parse(str(j.expiryDate)) < Date.now()) return [];
    const places = str(j.jobGeo).split(",").map((p) => p.trim()).filter((p) => p && !/^any(?:where)?$/i.test(p));
    const amount = (v: unknown) => Number(str(v)) || undefined;
    const min = amount(j.salaryMin);
    const max = amount(j.salaryMax);
    const interval = ({ yearly: "year", monthly: "month", hourly: "hour" } as const)[str(j.salaryPeriod)];
    return [{
      source: "jobicy",
      externalId: str(j.id) || url,
      company,
      title: decodeEntities(str(j.jobTitle)).trim(),
      url,
      locationText: `Remote (${places.join("; ") || "Anywhere in the world"})`,
      workplace: "remote",
      employmentType: arr(j.jobType).map(str).join(", ") || undefined,
      descriptionText: htmlToText(str(j.jobDescription)),
      postedAt: iso(j.pubDate),
      salary: (min || max) && interval && str(j.salaryCurrency) ? { min, max, currency: str(j.salaryCurrency), interval, origin: "structured" } : undefined,
    } satisfies RawJob];
  });
}

async function fetchJobicy(cfg: FeedConfig, opts: HttpOptions): Promise<ListingResult> {
  const jobs: RawJob[] = [];
  const pages = Math.max(1, Math.min(cfg.pages ?? JOBICY_PAGES, JOBICY_PAGES));
  let cursor = "";
  for (let p = 1; p <= pages; p++) {
    const q = new URLSearchParams({ count: "100", industry: cfg.category ?? JOBICY_INDUSTRIES });
    if (cfg.geo) q.set("geo", cfg.geo);
    if (cfg.search) q.set("tag", cfg.search);
    if (cfg.seniority) q.set("level", cfg.seniority);
    if (cursor) q.set("cursor", cursor);
    const json = obj(await fetchJson(`https://jobicy.com/api/jobs?${q}`, opts));
    if (!Array.isArray(json.jobs)) throw new Error("Jobicy sent no list of jobs");
    jobs.push(...parseJobicy(json));
    cursor = json.hasMore === true ? str(json.nextCursor) : "";
    if (!cursor) break;
  }
  return { listingKey: "jobicy", complete: false, expireDays: 30, jobs };
}

export async function fetchFeed(kind: FeedKind, cfg: FeedConfig, opts: HttpOptions = {}): Promise<ListingResult> {
  switch (kind) {
    case "remotive":
      return fetchRemotive(cfg, opts);
    case "arbeitnow":
      return fetchArbeitnow(cfg, opts);
    case "hn":
      return fetchHn(opts);
    case "weworkremotely":
      return { listingKey: kind, complete: false, expireDays: 30, jobs: parseWeWorkRemotely(await fetchText("https://weworkremotely.com/remote-jobs.rss", opts)) };
    case "moaijobs":
      return { listingKey: kind, complete: true, jobs: parseMoAIJobs(await fetchText("https://www.moaijobs.com/ai-jobs.rss", opts)) };
    case "jobfound":
      return { listingKey: kind, complete: false, expireDays: 30, jobs: parseJobfound(await fetchText("https://jobfound.org/feeds/jobs", opts)) };
    case "himalayas":
      return fetchHimalayas(cfg, opts);
    case "jobicy":
      return fetchJobicy(cfg, opts);
  }
}
