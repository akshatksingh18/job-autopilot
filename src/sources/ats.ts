// Public, unauthenticated job-board APIs of applicant tracking systems. Each company exposes its
// complete open-job list, so a missing job means the posting closed.
//   Greenhouse: https://developers.greenhouse.io/job-board.html
//   Lever:      https://github.com/lever/postings-api
//   Ashby:      https://developers.ashbyhq.com/docs/public-job-posting-api
//   SmartRecruiters: https://developers.smartrecruiters.com/docs/posting-api (paged list; descriptions
//                    come from one detail call per posting, so only likely matches are fetched)
//   Recruitee:  https://docs.recruitee.com/reference/offers (careers-site API, {company}.recruitee.com)
//   Personio:   https://developer.personio.de/v1.0/reference/get_xml (XML, {company}.jobs.personio.de/xml;
//               only for companies that switched the feed on)
//   Workable:   https://apply.workable.com/api/v1/widget/accounts/{account}?details=true (careers widget)

import type { AtsKind, ListingResult, RawJob, Salary, Workplace } from "../core/types.ts";
import { ATS_KINDS, FEED_NAMES } from "../core/types.ts";
import { inferWorkplace } from "../core/enrich.ts";
import { inferCountry } from "../core/places.ts";
import { htmlToText } from "../core/text.ts";
import { tagText } from "./feeds.ts";
import { fetchJson, fetchTextIfChanged, HttpError, mapLimit, type HttpOptions } from "./http.ts";

export interface Board {
  ats: AtsKind;
  token: string;
  company?: string | undefined;
}

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const iso = (v: unknown): string | undefined => {
  if (typeof v === "number") return new Date(v).toISOString();
  if (typeof v === "string" && v) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  return undefined;
};
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function prettyToken(token: string): string {
  return token.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------- Greenhouse ----------

/** "Hybrid", "In-Office" or "Distributed; Hybrid": how the work is done, with no place in it. */
const NO_PLACE = /^\W*(?:(?:hybrid|distributed|remote|flexible|in[- ]?office|on[- ]?site)\W*)+$/i;

/** The places a Greenhouse job gives outside its location field: a custom "location" field, else its offices. */
function greenhousePlaces(j: Record<string, unknown>): string {
  const real = (names: string[]) => [...new Set(names.filter((n) => n && !NO_PLACE.test(n)))];
  const field = arr(j.metadata).map(obj).filter((m) => /\blocations?\b/i.test(str(m.name))).map((m) => real(arr(m.value).map(str))).find((names) => names.length);
  return (field ?? real(arr(j.offices).map((o) => str(obj(o).name)))).join("; ");
}

export function parseGreenhouse(json: unknown, board: Board): RawJob[] {
  return arr(obj(json).jobs).map((j0) => {
    const j = obj(j0);
    const named = str(obj(j.location).name);
    const places = !named || NO_PLACE.test(named) ? greenhousePlaces(j) : "";
    return {
      source: "greenhouse",
      externalId: str(j.id),
      company: board.company || str(j.company_name) || prettyToken(board.token),
      title: str(j.title).trim(),
      url: str(j.absolute_url),
      locationText: places || named,
      // The location field said how the work is done, so that is kept when a place takes its spot.
      ...(places && named ? { workplace: inferWorkplace({ locationText: named, title: "" }).workplace } : {}),
      department: arr(j.departments).map((d) => str(obj(d).name)).filter(Boolean).join(", ") || undefined,
      descriptionText: htmlToText(str(j.content)),
      postedAt: iso(j.first_published) ?? iso(j.updated_at),
    } satisfies RawJob;
  });
}

// ---------- Lever ----------

function leverSalary(v: unknown): Salary | undefined {
  const s = obj(v);
  const interval = str(s.interval);
  // Pay switched on but left empty is sent as 0, and a yearly "140" means 140,000.
  const sum = (n: number | undefined) => (n && n < 1000 && interval.includes("year") ? n * 1000 : n || undefined);
  const min = sum(num(s.min));
  const max = sum(num(s.max));
  if (min === undefined && max === undefined) return undefined;
  return {
    min,
    max,
    currency: str(s.currency) || undefined,
    interval: interval.includes("hour") ? "hour" : interval.includes("month") ? "month" : "year",
    origin: "structured",
  };
}

function leverWorkplace(v: unknown): Workplace | undefined {
  const w = str(v).toLowerCase();
  if (w === "remote") return "remote";
  if (w === "hybrid") return "hybrid";
  if (w === "on-site" || w === "onsite") return "onsite";
  return undefined;
}

export function parseLever(json: unknown, board: Board): RawJob[] {
  return arr(json).map((j0) => {
    const j = obj(j0);
    const cat = obj(j.categories);
    const lists = arr(j.lists)
      .map((l) => `${str(obj(l).text)}\n${htmlToText(str(obj(l).content))}`)
      .join("\n\n");
    const desc = [str(j.descriptionPlain) || htmlToText(str(j.description)), lists, str(j.additionalPlain)]
      .filter(Boolean)
      .join("\n\n")
      .trim();
    const all = arr(cat.allLocations).map(str).filter(Boolean);
    return {
      source: "lever",
      externalId: str(j.id),
      company: board.company || prettyToken(board.token),
      title: str(j.text).trim(),
      url: str(j.hostedUrl),
      applyUrl: str(j.applyUrl) || undefined,
      locationText: all.length > 1 ? all.join("; ") : str(cat.location),
      workplace: leverWorkplace(j.workplaceType),
      department: str(cat.team) || str(cat.department) || undefined,
      employmentType: str(cat.commitment) || undefined,
      descriptionText: desc,
      postedAt: iso(j.createdAt),
      salary: leverSalary(j.salaryRange),
    } satisfies RawJob;
  });
}

// ---------- Ashby ----------

/** Ashby's summary covers one currency; a US opening takes its US dollar tiers when the summary is in another. */
function ashbySalary(v: unknown, locationText: string): Salary | undefined {
  const isSalary = (x: Record<string, unknown>) => str(x.compensationType).toLowerCase() === "salary";
  const comps = arr(obj(v).summaryComponents).map(obj);
  let c = comps.find(isSalary) ?? comps[0];
  if (!c) return undefined;
  if (str(c.currencyCode) !== "USD" && inferCountry(locationText) === "US") {
    const tiers = arr(obj(v).compensationTiers).flatMap((t) => arr(obj(t).components).map(obj)).filter((x) => isSalary(x) && str(x.currencyCode) === "USD");
    const usd = tiers.filter((x) => str(x.interval) === str(tiers[0]!.interval));
    const values = usd.flatMap((x) => [num(x.minValue), num(x.maxValue)]).filter((n) => n !== undefined);
    if (values.length) c = { ...usd[0], minValue: Math.min(...values), maxValue: Math.max(...values) };
  }
  // A range that starts at 0 states only its top.
  const min = num(c.minValue) || undefined;
  const max = num(c.maxValue) || undefined;
  if (min === undefined && max === undefined) return undefined;
  const interval = str(c.interval).toLowerCase();
  return {
    min,
    max,
    currency: str(c.currencyCode) || undefined,
    interval: interval.includes("hour") ? "hour" : interval.includes("month") ? "month" : "year",
    origin: "structured",
  };
}

export function parseAshby(json: unknown, board: Board): RawJob[] {
  return arr(obj(json).jobs)
    .map(obj)
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const secondary = arr(j.secondaryLocations).map((s) => str(obj(s).location)).filter(Boolean);
      // Ashby marks hybrid jobs isRemote too, so that flag counts only when no type is given.
      const wp = str(j.workplaceType).toLowerCase().replace(/[^a-z]/g, "");
      const workplace: Workplace | undefined =
        wp === "remote" || wp === "hybrid" || wp === "onsite" ? wp : j.isRemote === true ? "remote" : undefined;
      const locationText = [str(j.location), ...secondary].filter(Boolean).join("; ");
      return {
        source: "ashby",
        externalId: str(j.id),
        company: board.company || prettyToken(board.token),
        title: str(j.title).trim(),
        url: str(j.jobUrl),
        applyUrl: str(j.applyUrl) || undefined,
        locationText,
        workplace,
        department: str(j.department) || str(j.team) || undefined,
        employmentType: str(j.employmentType) || undefined,
        descriptionText: str(j.descriptionPlain) || htmlToText(str(j.descriptionHtml)),
        postedAt: iso(j.publishedAt),
        salary: ashbySalary(j.compensation, locationText),
      } satisfies RawJob;
    });
}

// ---------- SmartRecruiters ----------

const SR_API = "https://api.smartrecruiters.com/v1/companies";

function srWorkplace(loc: Obj): Workplace | undefined {
  if (loc.remote === true) return "remote";
  if (loc.hybrid === true) return "hybrid";
  return undefined;
}

/** One SmartRecruiters list page; descriptions are filled in later from detail calls. */
export function parseSmartRecruitersList(json: unknown, board: Board): RawJob[] {
  return arr(obj(json).content).map((j0) => {
    const j = obj(j0);
    const loc = obj(j.location);
    const company = obj(j.company);
    const ident = str(company.identifier) || board.token;
    const id = str(j.id);
    return {
      source: "smartrecruiters",
      externalId: id,
      company: board.company || str(company.name) || prettyToken(board.token),
      title: str(j.name).trim(),
      url: `https://jobs.smartrecruiters.com/${encodeURIComponent(ident)}/${encodeURIComponent(id)}`,
      locationText: str(loc.fullLocation).replace(/,\s*,/g, ",") || [str(loc.city), str(loc.region), str(loc.country).toUpperCase()].filter(Boolean).join(", "),
      workplace: srWorkplace(loc),
      department: str(obj(j.department).label) || str(obj(j.function).label) || undefined,
      employmentType: str(obj(j.typeOfEmployment).label) || undefined,
      descriptionText: "",
      postedAt: iso(j.releasedDate),
      tags: [str(obj(j.experienceLevel).label)].filter((t) => t && t !== "Not Applicable"),
    } satisfies RawJob;
  });
}

/** Detail call: the job ad sections as text, plus the canonical posting and apply links. */
export function parseSmartRecruitersDetail(json: unknown): { text: string; url?: string | undefined; applyUrl?: string | undefined } {
  const d = obj(json);
  const sections = obj(obj(d.jobAd).sections);
  const order = ["jobDescription", "qualifications", "additionalInformation", "companyDescription"];
  const text = order
    .map((k) => obj(sections[k]))
    .filter((sec) => str(sec.text))
    .map((sec) => `${str(sec.title)}\n${htmlToText(str(sec.text))}`.trim())
    .join("\n\n");
  return { text, url: str(d.postingUrl) || undefined, applyUrl: str(d.applyUrl) || undefined };
}

// ---------- Recruitee ----------

function recruiteeSalary(v: unknown): Salary | undefined {
  const s = obj(v);
  const min = Number(s.min) || undefined;
  const max = Number(s.max) || undefined;
  if (min === undefined && max === undefined) return undefined;
  const period = str(s.period).toLowerCase();
  return {
    min,
    max,
    currency: str(s.currency) || undefined,
    interval: period.includes("hour") ? "hour" : period.includes("month") ? "month" : "year",
    origin: "structured",
  };
}

export function parseRecruitee(json: unknown, board: Board): RawJob[] {
  return arr(obj(json).offers)
    .map(obj)
    .filter((j) => !j.status || j.status === "published")
    .map((j) => {
      const workplace: Workplace | undefined = j.remote === true ? "remote" : j.hybrid === true ? "hybrid" : j.on_site === true ? "onsite" : undefined;
      const desc = [htmlToText(str(j.description)), htmlToText(str(j.requirements))].filter(Boolean).join("\n\n");
      return {
        source: "recruitee",
        externalId: str(j.id),
        company: board.company || str(j.company_name) || prettyToken(board.token),
        title: str(j.title).trim(),
        url: str(j.careers_url),
        applyUrl: str(j.careers_apply_url) || undefined,
        locationText: str(j.location) || [str(j.city), str(j.country)].filter(Boolean).join(", "),
        workplace,
        department: str(j.department) || undefined,
        employmentType: str(j.employment_type_code).replace(/_/g, " ") || undefined,
        descriptionText: desc,
        postedAt: iso(str(j.published_at).replace(" UTC", "Z").replace(" ", "T")) ?? iso(j.created_at),
        salary: recruiteeSalary(j.salary),
      } satisfies RawJob;
    });
}

// ---------- Workable ----------

export function parseWorkable(json: unknown, board: Board): RawJob[] {
  const root = obj(json);
  return arr(root.jobs).map((j0) => {
    const j = obj(j0);
    const locs = arr(j.locations)
      .map(obj)
      .filter((l) => l.hidden !== true)
      .map((l) => [str(l.city), str(l.region), str(l.country)].filter(Boolean).join(", "))
      .filter(Boolean);
    const single = [str(j.city), str(j.state), str(j.country)].filter(Boolean).join(", ");
    return {
      source: "workable",
      externalId: str(j.shortcode),
      company: board.company || str(root.name) || prettyToken(board.token),
      title: str(j.title).trim(),
      url: str(j.url) || str(j.shortlink),
      applyUrl: str(j.application_url) || undefined,
      locationText: locs.length ? locs.join("; ") : single,
      workplace: j.telecommuting === true ? "remote" : undefined,
      department: str(j.department) || str(j.function) || undefined,
      employmentType: str(j.employment_type) || undefined,
      descriptionText: htmlToText(str(j.description)),
      postedAt: iso(j.published_on) ?? iso(j.created_at),
    } satisfies RawJob;
  });
}

// ---------- Personio ----------

export function parsePersonio(xml: string, board: Board): RawJob[] {
  // A company without the feed answers with a web page; a feed with no positions means none are open.
  if (!/<workzag-jobs[\s>/]/.test(xml)) throw new Error("not a Personio job feed");
  return (xml.match(/<position>[\s\S]*?<\/position>/g) ?? []).map((p) => {
    const sections = (p.match(/<jobDescription>[\s\S]*?<\/jobDescription>/g) ?? [])
      .map((d) => `${tagText(d, "name")}\n${htmlToText(tagText(d, "value"))}`.trim())
      .filter(Boolean);
    // The sections have names of their own, and further offices repeat the office tag.
    const extra = /<additionalOffices>[\s\S]*?<\/additionalOffices>/.exec(p)?.[0] ?? "";
    const own = p.replace(extra, "").replace(/<jobDescriptions>[\s\S]*<\/jobDescriptions>/, "");
    const offices = [tagText(own, "office"), ...(extra.match(/<office>[\s\S]*?<\/office>/g) ?? []).map((o) => tagText(o, "office"))];
    const id = tagText(own, "id");
    return {
      source: "personio",
      externalId: id,
      company: board.company || tagText(own, "subcompany") || prettyToken(board.token),
      title: tagText(own, "name"),
      url: /^\d+$/.test(id) ? `https://${board.token}.jobs.personio.de/job/${id}` : "",
      locationText: [...new Set(offices.filter(Boolean))].join("; "),
      department: tagText(own, "department") || undefined,
      employmentType: [tagText(own, "employmentType"), tagText(own, "schedule")].filter(Boolean).join(", ").replace(/_/g, " ") || undefined,
      descriptionText: sections.join("\n\n") || htmlToText(tagText(own, "jobDescriptionCombined")),
      postedAt: iso(tagText(own, "createdAt")),
      tags: [tagText(own, "seniority"), tagText(own, "occupation")].filter(Boolean).map((t) => t.replace(/[-_]/g, " ")),
    } satisfies RawJob;
  });
}

// ---------- Fetching ----------

const TOKEN_RE: Record<AtsKind, RegExp> = {
  greenhouse: /^[A-Za-z0-9._-]{1,80}$/,
  lever: /^[A-Za-z0-9._-]{1,80}$/,
  ashby: /^[A-Za-z0-9._-]{1,80}$/,
  smartrecruiters: /^[A-Za-z0-9._-]{1,80}$/,
  // The token becomes a subdomain, so only DNS-label characters are allowed.
  recruitee: /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
  workable: /^[A-Za-z0-9._-]{1,80}$/,
  personio: /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
};

export function validToken(ats: AtsKind, token: string): boolean {
  return TOKEN_RE[ats].test(token);
}

export function boardUrl(board: Board): string {
  if (!validToken(board.ats, board.token)) throw new Error(`invalid ${board.ats} board token "${board.token}"`);
  const t = encodeURIComponent(board.token);
  switch (board.ats) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${t}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${t}?includeCompensation=true`;
    case "smartrecruiters":
      return `${SR_API}/${t}/postings`;
    case "recruitee":
      return `https://${t}.recruitee.com/api/offers/`;
    case "workable":
      return `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true`;
    case "personio":
      return `https://${t}.jobs.personio.de/xml?language=en`;
  }
}

/** The public careers page a person would visit, for links in the UI. */
export function boardPageUrl(board: Board): string {
  const t = encodeURIComponent(board.token);
  switch (board.ats) {
    case "greenhouse":
      return `https://job-boards.greenhouse.io/${t}`;
    case "lever":
      return `https://jobs.lever.co/${t}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${t}`;
    case "smartrecruiters":
      return `https://careers.smartrecruiters.com/${t}`;
    case "recruitee":
      return `https://${t}.recruitee.com/`;
    case "workable":
      return `https://apply.workable.com/${t}/`;
    case "personio":
      return `https://${t}.jobs.personio.de/`;
  }
}

export function listingKey(board: Pick<Board, "ats" | "token">): string {
  return `${board.ats}:${board.token.toLowerCase()}`;
}

const PARSERS: Record<Exclude<AtsKind, "smartrecruiters" | "personio">, (json: unknown, board: Board) => RawJob[]> = {
  greenhouse: parseGreenhouse,
  lever: parseLever,
  ashby: parseAshby,
  recruitee: parseRecruitee,
  workable: parseWorkable,
};

/** What the caller knows, so paged sources can skip work: detail calls only for new, likely matches. */
export interface BoardContext {
  /** External ids already stored with a description. */
  known?: Set<string> | undefined;
  /** Whether a job (without description yet) is worth a detail call. */
  wantDetail?: ((job: RawJob) => boolean) | undefined;
  /** Most detail calls per fetch (default 40). */
  detailLimit?: number | undefined;
  /** Most list pages of 100 (default 20). */
  maxPages?: number | undefined;
  /** The tag of the version already stored: the board may answer that nothing changed. */
  etag?: string | undefined;
}

/** Raise this when a parser starts reading a board differently, so that unchanged boards are read again. */
export const BOARD_READING = 2;

async function fetchSmartRecruiters(board: Board, opts: HttpOptions, ctx: BoardContext): Promise<ListingResult> {
  const base = boardUrl(board);
  const maxPages = ctx.maxPages ?? 20;
  const jobs: RawJob[] = [];
  let total = 0;
  let pages = 0;
  for (let offset = 0; pages < maxPages; offset += 100, pages++) {
    const page = await fetchJson(`${base}?limit=100&offset=${offset}`, opts);
    total = Number(obj(page).totalFound) || 0;
    const batch = parseSmartRecruitersList(page, board);
    jobs.push(...batch);
    if (batch.length < 100 || jobs.length >= total) break;
  }
  const want = ctx.wantDetail ?? (() => true);
  const todo = jobs.filter((j) => !ctx.known?.has(j.externalId) && want(j)).slice(0, ctx.detailLimit ?? 40);
  await mapLimit(todo, 4, async (j) => {
    try {
      const d = parseSmartRecruitersDetail(await fetchJson(`${base}/${encodeURIComponent(j.externalId)}`, opts));
      j.descriptionText = d.text;
      if (d.url) j.url = d.url;
      if (d.applyUrl) j.applyUrl = d.applyUrl;
    } catch {
      // The job stays listed without a description; a later fetch retries it.
    }
  });
  // Only a fully read list may close jobs that are missing from it.
  return { listingKey: listingKey(board), complete: jobs.length >= total, jobs: jobs.filter((j) => j.externalId && j.title) };
}

function json(text: string, url: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(0, url, `Invalid JSON from ${new URL(url).host}`);
  }
}

export async function fetchBoard(board: Board, opts: HttpOptions = {}, ctx: BoardContext = {}): Promise<ListingResult> {
  if (board.ats === "smartrecruiters") return fetchSmartRecruiters(board, opts, ctx);
  const url = boardUrl(board);
  const { text, etag } = await fetchTextIfChanged(url, opts, ctx.etag);
  if (text === undefined) return { listingKey: listingKey(board), complete: true, jobs: [], etag: ctx.etag, unchanged: true };
  const found = board.ats === "personio" ? parsePersonio(text, board) : PARSERS[board.ats](json(text, url), board);
  const jobs = found.filter((j) => j.externalId && j.title && j.url);
  return { listingKey: listingKey(board), complete: true, jobs, etag };
}

/** Candidate board tokens for a company name: "Scale AI" -> scaleai, scale-ai, scale. */
export function slugCandidates(name: string): string[] {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|labs)\b\.?/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out = new Set<string>();
  if (words.length) {
    out.add(words.join(""));
    out.add(words.join("-"));
    out.add(words[0] as string);
    if (words.length > 1) out.add(words.slice(0, 2).join(""));
  }
  return [...out].filter((s) => s.length >= 2);
}

export interface DiscoveredBoard extends Board {
  jobCount: number;
}

export const ATS_NAMES: Record<AtsKind, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
  workable: "Workable",
  personio: "Personio",
};

/** What a job's source is called: a company's job board service, a feed, or an import. */
export const sourceName = (source: string): string => ({ ...ATS_NAMES, ...FEED_NAMES, import: "Imported list" } as Record<string, string>)[source] ?? source;

export interface BoardProbe {
  /** Boards that answered under one of the names, most jobs first, each with its postings. */
  boards: (Board & { jobs: RawJob[] })[];
  /** Services that turned the request away for asking too often: "no board" is not known there. */
  refused: AtsKind[];
}

/** Asks each service for a board under each name. One that asks for a pause is not asked again. */
export async function probeBoards(name: string, tokens: readonly string[], kinds: readonly AtsKind[], opts: HttpOptions = {}): Promise<BoardProbe> {
  const boards: BoardProbe["boards"] = [];
  const refused = new Set<AtsKind>();
  const probes = tokens.flatMap((token) => kinds.filter((ats) => validToken(ats, token)).map((ats) => ({ ats, token })));
  await mapLimit(probes, 8, async (b) => {
    if (refused.has(b.ats)) return;
    try {
      const res = await fetchBoard(b, { ...opts, retries: 0, timeoutMs: 10_000 }, { maxPages: 1, detailLimit: 0 });
      // Lever and SmartRecruiters answer unknown tokens with an empty list, so they count only with jobs.
      if ((b.ats !== "lever" && b.ats !== "smartrecruiters") || res.jobs.length) boards.push({ ...b, company: name, jobs: res.jobs });
    } catch (err) {
      // 404s, timeouts and malformed answers all mean "no board under this token".
      if (err instanceof HttpError && err.status === 429) refused.add(b.ats);
    }
  });
  return { boards: boards.sort((a, b) => b.jobs.length - a.jobs.length), refused: [...refused] };
}

export interface Discovery {
  boards: DiscoveredBoard[];
  refused: AtsKind[];
}

/** Probes every supported ATS for boards that match a company name, but for those `paused`. */
export async function discoverBoards(name: string, opts: HttpOptions = {}, paused: readonly AtsKind[] = []): Promise<Discovery> {
  const { boards, refused } = await probeBoards(name, slugCandidates(name), ATS_KINDS.filter((k) => !paused.includes(k)), opts);
  return { boards: boards.map(({ jobs, ...b }) => ({ ...b, jobCount: jobs.length })), refused: [...paused, ...refused] };
}

/** "Workable asked for a pause, so its boards were not checked." Empty when every service answered. */
export function refusedText(kinds: readonly AtsKind[]): string {
  if (!kinds.length) return "";
  const names = kinds.map((k) => ATS_NAMES[k]);
  return `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} asked for a pause, so ${names.length > 1 ? "their" : "its"} boards were not all checked. Try again later.`;
}
