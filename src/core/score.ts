// Explainable 0-100 fit score. Every point comes from a named part with a human-readable reason.

import { agoText } from "./day.ts";
import { filingText } from "./filings.ts";
import type { FilingSnapshot, JobRecord, Level, PayBenchmark, Profile, RequirementRead, ScorePart, ScoreResult, SponsorHistory, SponsorSnapshot } from "./types.ts";
import { annualMid, titleLevels } from "./enrich.ts";
import { containsTerm, expandTitle, normalizeText } from "./text.ts";
import { DEGREE_NAMES, DEGREE_RANK, degreeLevel, findDegree } from "./requirements.ts";
import { PAY_WARNING_NAMES, payWarnings } from "./jobtype.ts";
import { pieceworkSign } from "./piecework.ts";
import { residencyShortfall } from "./residency.ts";
import { openingStatus, OPENING_NAMES } from "./opening.ts";
import { hiringLevels } from "./reviewing.ts";
import { findGraduationWindow, findLanguages, languageLabel, missingLanguages, outsideWindow, windowLabel } from "./eligibility.ts";

const STOPWORDS = new Set(["and", "or", "the", "of", "for", "a", "an", "to", "in", "with", "&", "-"]);
/** Title words that say nothing about the kind of work: "Docs Engineer" shares only these with "Backend Engineer". */
const GENERIC_TITLE_WORDS = new Set(["engineer", "engineering", "developer", "development", "software", "senior", "sr", "junior", "jr", "lead", "staff", "principal", "associate", "i", "ii", "iii", "iv"]);
/** Words naming a field rather than a job: "AI Policy Analyst" shares only these with "AI Engineer". */
const AREA_WORDS = new Set(["artificial", "intelligence", "machine", "learning", "data"]);
/** Words saying the job builds or researches things. */
const BUILDER_WORDS = ["engineer", "engineering", "developer", "programmer", "software", "scientist", "researcher", "architect", "technical staff"];
/** A role of its own, as in "Member of Technical Staff (Site Reliability Engineer)". */
const ROLE_NOUN = /\b(?:engineer|scientist|researcher|architect|programmer|designer|manager)\b/;
const namesBuilder = (title: string): boolean => BUILDER_WORDS.some((w) => containsTerm(title, w));
/** Other functions, and engineering of another kind; a title naming one earns few title points unless a target names it. */
const OTHER_FUNCTIONS = [
  "sales", "account executive", "account manager", "marketing", "recruiter", "recruiting", "talent", "designer", "counsel", "attorney",
  "writer", "docs", "documentation", "accountant", "accounting", "customer success", "business development", "product manager",
  "program manager", "project manager", "communications", "data entry", "typist", "instructor", "gtm engineer",
  "security engineer", "sdet", "engineer in test", "test engineer", "test development engineer", "qa engineer", "support engineer",
  "support engineering", "frontend engineer", "mobile engineer", "firmware engineer", "hardware engineer", "network engineer",
];
/** Rough career rank; managers and directors sit beside staff and principal ICs. */
const LEVEL_RANK: Partial<Record<Level, number>> = { intern: 0, entry: 1, mid: 2, senior: 3, staff: 4, manager: 4, principal: 5, director: 5 };
const rank = (l: Level): number => LEVEL_RANK[l] ?? -1;

type Scorable = Pick<
  JobRecord,
  "title" | "company" | "description" | "locationText" | "remote" | "workplace" | "country" | "seniority" | "minYears" | "salary" | "visa" | "postedAt" | "firstSeen" | "repostCount"
>;

function tokens(s: string): string[] {
  return normalizeText(s)
    .split(" ")
    .filter((t) => t && !STOPWORDS.has(t));
}

function titlePart(job: Scorable, profile: Profile): ScorePart {
  const max = 25;
  const title = expandTitle(job.title);
  const titleTokens = new Set(tokens(title));
  let best = 0;
  let bestDetail = "No target title words";
  for (const target of profile.targetTitles) {
    if (!target.trim()) continue;
    const wanted = expandTitle(target);
    if (containsTerm(title, wanted)) {
      best = max;
      bestDetail = `Title contains "${target}"`;
      break;
    }
    const all = tokens(wanted);
    // Partial credit comes from the words that name the work, not from "engineer" or "senior".
    const tt = all.filter((t) => !GENERIC_TITLE_WORDS.has(t));
    const words = tt.length ? tt : all;
    if (!words.length) continue;
    const hit = words.filter((t) => titleTokens.has(t)).length;
    let pts = Math.round((hit / words.length) * (max - 5));
    let detail = `Partly matches "${target}"`;
    // A shared field alone is weak when the target is a building role and this title is not one.
    if (pts && words.every((w) => AREA_WORDS.has(w)) && namesBuilder(wanted) && !namesBuilder(title)) {
      pts = Math.round(pts / 2);
      detail = `Same field as "${target}", but not an engineering or research title`;
    }
    // "Member of technical staff" is how some employers title their engineers; one naming the role beside it is read by that.
    if (pts < max - 5 && containsTerm(title, "member of technical staff") && !ROLE_NOUN.test(title) && /\b(?:engineer|developer)\b/.test(wanted)) {
      pts = max - 5;
      detail = `"Member of technical staff" is often the title for "${target}" work`;
    }
    if (pts > best) {
      best = pts;
      bestDetail = detail;
    }
  }
  if (best > 5) {
    const paidTasks = profile.targetTitles.some((t) => pieceworkSign({ title: t, company: "", description: "" })) ? undefined : pieceworkSign(job);
    if (paidTasks) return { key: "title", label: "Title", points: 5, max, detail: `The work is rating or writing samples to train AI, not engineering: “${paidTasks}”` };
  }
  if (best < max) {
    const other = OTHER_FUNCTIONS.find((f) => containsTerm(title, f) && !profile.targetTitles.some((t) => containsTerm(expandTitle(t), f)));
    if (other && best > 5) return { key: "title", label: "Title", points: 5, max, detail: `Title names a different kind of work (${other})` };
  }
  return { key: "title", label: "Title", points: best, max, detail: bestDetail };
}

/** Skills scored from a requirement read: must-haves weigh 75%, nice-to-haves 25%. */
function readSkillsPart(read: RequirementRead): ScorePart {
  const max = 35;
  const share = (xs: RequirementRead["must"]) => (xs.length ? xs.filter((x) => x.covered).length / xs.length : undefined);
  const m = share(read.must);
  const n = share(read.nice);
  const frac = m === undefined ? (n ?? 0) : n === undefined ? m : 0.75 * m + 0.25 * n;
  const gaps = read.must.filter((x) => !x.covered).map((x) => x.item);
  const count = (xs: RequirementRead["must"]) => `${xs.filter((x) => x.covered).length}/${xs.length}`;
  const detail = `Claude read: ${count(read.must)} must-have skills${read.nice.length ? `, ${count(read.nice)} nice-to-have` : ""}${gaps.length ? `; not in your skills: ${gaps.slice(0, 5).join(", ")}` : ""}`;
  return { key: "skills", label: "Skills", points: Math.round(frac * max), max, detail };
}

function skillsPart(job: Scorable, profile: Profile): ScorePart {
  const max = 35;
  const hay = `${job.title}\n${job.description}`;
  let total = 0;
  let got = 0;
  const found: string[] = [];
  for (const s of profile.skills) {
    const w = s.weight ?? 1;
    total += w;
    const terms = [s.name, ...(s.aliases ?? [])];
    if (terms.some((t) => containsTerm(hay, t))) {
      got += w;
      found.push(s.name);
    }
  }
  // A posting names a handful of tools, so a long skill list reaches full points at half its weight.
  const full = total <= 6 ? total : Math.max(6, total / 2);
  const points = total ? Math.round(Math.min(1, got / full) * max) : 0;
  const detail = total
    ? found.length ? `Names ${found.length} of your ${profile.skills.length} skills: ${found.slice(0, 8).join(", ")}${found.length > 8 ? ` and ${found.length - 8} more` : ""}` : "Names none of your skills"
    : "No skills in profile";
  return { key: "skills", label: "Skills", points, max, detail };
}

/** The title names a level outside the targets, but the posting hires at several, and yours may be one. */
function otherLevels(job: Scorable, profile: Profile): boolean {
  if (!profile.seniority.length || job.seniority === "unknown" || job.seniority === "intern" || profile.seniority.includes(job.seniority)) return false;
  if (titleLevels(job.title).some((l) => profile.seniority.includes(l))) return true;
  const h = hiringLevels(job.description);
  return !!h && (!h.levels.length || h.levels.some((l) => profile.seniority.includes(l)));
}

function seniorityPart(job: Scorable, profile: Profile, flags: string[]): ScorePart {
  const max = 10;
  let points: number;
  let detail: string;
  const level = `${job.seniority[0]!.toUpperCase()}${job.seniority.slice(1)} level`;
  if (!profile.seniority.length) {
    points = max;
    detail = "Any level accepted";
  } else if (profile.seniority.includes(job.seniority)) {
    points = max;
    detail = `${level}, one of yours`;
  } else if (job.seniority === "unknown") {
    points = 6;
    detail = "Level not stated in title";
  } else if (otherLevels(job, profile)) {
    points = 7;
    detail = `The title says ${job.seniority}, but they hire at several levels`;
  } else {
    const i = rank(job.seniority);
    const near = profile.seniority.some((l) => {
      const j = rank(l);
      return i >= 0 && j >= 0 && Math.abs(i - j) === 1;
    });
    points = near ? 4 : 0;
    detail = `${level}, ${near ? "next to" : "outside"} yours`;
  }
  if (job.minYears !== null && profile.yearsExperience !== undefined && job.minYears > profile.yearsExperience + 1) {
    const gap = job.minYears - profile.yearsExperience;
    points = Math.max(0, points - Math.min(5, gap * 2));
    detail += `; asks ${job.minYears}+ years`;
    flags.push(`Asks ${job.minYears}+ years`);
  }
  return { key: "seniority", label: "Level", points, max, detail };
}

/** Somewhere the user did not name. A place that can't be read counts as home. */
export const isAbroad = (job: Pick<Scorable, "country">, profile: Profile): boolean => job.country === "other" && profile.countries.length > 0 && !profile.countries.includes("other");

function locationPart(job: Scorable, profile: Profile): ScorePart {
  const max = 10;
  const wantsCountry = (c: string) => profile.countries.length === 0 || profile.countries.includes(c);
  if (job.remote) {
    if (profile.remote === "no") return { key: "location", label: "Location", points: 2, max, detail: "Remote, but you prefer onsite" };
    if (isAbroad(job, profile)) {
      return { key: "location", label: "Location", points: 4, max, detail: `Remote, region looks outside your countries (${job.locationText})` };
    }
    return { key: "location", label: "Location", points: max, max, detail: /\bremote\b/i.test(job.locationText) ? job.locationText : `Remote${job.locationText ? ` (${job.locationText})` : ""}` };
  }
  if (profile.remote === "only") return { key: "location", label: "Location", points: 0, max, detail: `${job.workplace ?? "Onsite"}: you want remote only` };
  const city = profile.locations.find((l) => l.trim() && job.locationText.toLowerCase().includes(l.toLowerCase()));
  if (city) return { key: "location", label: "Location", points: max, max, detail: `In ${city}` };
  if (job.country !== "unknown" && wantsCountry(job.country)) {
    return { key: "location", label: "Location", points: 5, max, detail: `${job.locationText}: right country, not a preferred city` };
  }
  if (job.country === "unknown") return { key: "location", label: "Location", points: 3, max, detail: `Location unclear (${job.locationText || "blank"})` };
  return { key: "location", label: "Location", points: 4, max, detail: `${job.locationText}: outside your countries` };
}

export function ageDays(job: Pick<JobRecord, "postedAt" | "firstSeen">, now = Date.now()): number {
  const t = Date.parse(job.postedAt ?? job.firstSeen);
  return Number.isFinite(t) ? Math.max(0, (now - t) / 86_400_000) : 999;
}

/** Past this a posting comes down at half the usual weekly rate, so it is often no longer being filled. */
const STANDING_DAYS = 180;

function freshnessPart(job: Scorable, now: number): ScorePart {
  const max = 10;
  const d = ageDays(job, now);
  if (job.postedAt && d > STANDING_DAYS) return { key: "freshness", label: "Freshness", points: -6, max, detail: `Posted ${agoText(d)}; one up this long is often no longer being filled` };
  const points = d <= 1 ? 10 : d <= 3 ? 8 : d <= 7 ? 6 : d <= 14 ? 3 : d <= 30 ? 1 : 0;
  return { key: "freshness", label: "Freshness", points, max, detail: `Posted ${agoText(d)}${job.postedAt ? "" : " (first seen)"}` };
}

const k = (n: number) => `$${Math.round(n / 1000)}k`;

function salaryPart(job: Scorable, profile: Profile, flags: string[], pay?: PayBenchmark): ScorePart {
  const max = 5;
  const mid = annualMid(job.salary);
  const filed = pay && pay.n >= 3 ? pay : undefined;
  if (filed && filed.verdict === "below") flags.push("Pay below this employer's LCA filings");
  if (mid === undefined || !job.salary) {
    if (!filed) return { key: "salary", label: "Salary", points: 2, max, detail: "Not stated" };
    const detail = `Not stated; ${filed.n} similar certified LCAs pay a median of ${k(filed.p50)} (middle half ${k(filed.p25)}-${k(filed.p75)})`;
    if (!profile.minSalary) return { key: "salary", label: "Salary", points: 3, max, detail };
    if (filed.p50 >= profile.minSalary) return { key: "salary", label: "Salary", points: 4, max, detail: `${detail}, meets your minimum` };
    if (filed.p75 >= profile.minSalary) return { key: "salary", label: "Salary", points: 3, max, detail: `${detail}, upper filings meet your minimum` };
    flags.push("Filed wages below your minimum");
    return { key: "salary", label: "Salary", points: 1, max, detail: `${detail}, below your minimum` };
  }
  const cur = job.salary.currency ?? "USD";
  const { min, max: most, interval } = job.salary;
  const amount = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString("en-US"));
  const range = `${cur} ${[...new Set([min ?? most ?? mid, most ?? min ?? mid].map(amount))].join("-")}/${interval ?? "year"}`;
  if (!profile.minSalary || cur !== "USD") return { key: "salary", label: "Salary", points: 3, max, detail: range };
  const top = annualMid({ ...job.salary, min: job.salary.max ?? job.salary.min }) ?? mid;
  if (mid >= profile.minSalary) return { key: "salary", label: "Salary", points: 5, max, detail: `${range}, meets your minimum` };
  if (top >= profile.minSalary) return { key: "salary", label: "Salary", points: 3, max, detail: `${range}, top of range meets your minimum` };
  flags.push("Pay below your minimum");
  return { key: "salary", label: "Salary", points: 0, max, detail: `${range}, below your minimum` };
}

/** Latest year with any approvals, within the three most recent loaded years. */
export function recentSponsorYear(h: SponsorHistory): SponsorHistory["years"][number] | undefined {
  const latest = h.latest ?? h.years[0]?.year ?? 0;
  return h.years.find((y) => y.year > latest - 3 && y.initial + y.continuing > 0);
}

export function sponsorSnapshot(h: SponsorHistory | null | undefined): SponsorSnapshot | undefined {
  if (!h) return undefined;
  const y = recentSponsorYear(h) ?? h.years[0];
  return y ? { name: h.name, year: y.year, initial: y.initial, continuing: y.continuing } : undefined;
}

function sponsorDetail(h: SponsorHistory): { points: number; detail: string } {
  const y = recentSponsorYear(h);
  const last = h.years.find((x) => x.initial + x.continuing > 0);
  if (!y) return { points: 1, detail: last ? `${h.name} last had H-1B approvals in FY${last.year}` : `${h.name} has no H-1B approvals on file` };
  const what = `${y.initial} new and ${y.continuing} continuing H-1B approvals in FY${y.year} (${h.name})`;
  if (y.initial >= 10) return { points: 4, detail: `employer had ${what}` };
  if (y.initial >= 1) return { points: 3, detail: `employer had ${what}` };
  return { points: 2, detail: `employer had ${what}, none for new hires` };
}

/** Raised when employer data is loaded and none of it names the company. */
export const NO_RECORD_FLAG = "No H-1B record found";

function visaPart(job: Scorable, profile: Profile, flags: string[], sponsor: SponsorHistory | null | undefined, filings: FilingSnapshot | null | undefined): { part: ScorePart; blocked: boolean } {
  const max = 5;
  const v = job.visa;
  if (v.everify) flags.push("Mentions E-Verify");
  if (!profile.needsSponsorship) {
    return { part: { key: "visa", label: "Work authorisation", points: max, max, detail: "Sponsorship not needed" }, blocked: false };
  }
  switch (v.status) {
    case "sponsors":
      return { part: { key: "visa", label: "Work authorisation", points: max, max, detail: "Posting says it sponsors" }, blocked: false };
    case "unknown": {
      const everify = profile.prefersEVerify && v.everify ? 4 : 2;
      const h = sponsor ? sponsorDetail(sponsor) : undefined;
      if (h || filings) {
        // Filings are counted like approvals: they come a step earlier, but are years newer.
        const filed = filings ? (filings.hires >= 10 ? 4 : filings.hires >= 1 ? 3 : 2) : 0;
        const said = [filings ? `employer made ${filingText(filings)}${h ? "" : ` (${filings.name})`}` : "", h?.detail ?? ""].filter(Boolean).join("; ");
        return { part: { key: "visa", label: "Work authorisation", points: Math.max(h?.points ?? 0, filed, everify === 4 ? 4 : 0), max, detail: `Not stated; ${said}` }, blocked: false };
      }
      const none = sponsor === null || filings === null;
      if (none) flags.push(NO_RECORD_FLAG);
      return {
        part: {
          key: "visa",
          label: "Work authorisation",
          points: none ? Math.min(everify, 1) : everify,
          max,
          detail: `${v.everify ? "Not stated; mentions E-Verify" : "Not stated"}${!none ? "" : filings === null ? "; no visa filings or approvals found under this name" : "; no H-1B approvals found under this name"}`,
        },
        blocked: false,
      };
    }
    default: {
      const label = v.status === "no_sponsorship" ? "No sponsorship" : v.status === "citizenship_required" ? "Citizenship required" : "Clearance required";
      flags.push(label);
      return { part: { key: "visa", label: "Work authorisation", points: 0, max, detail: label }, blocked: true };
    }
  }
}

function avoidPart(job: Scorable, profile: Profile, flags: string[]): ScorePart | undefined {
  let penalty = 0;
  const hits: string[] = [];
  // The same text the skills are looked for in, so its words are split once.
  const text = `${job.title}\n${job.description}`;
  for (const k of profile.avoidKeywords) {
    if (!k.trim()) continue;
    if (containsTerm(job.title, k)) {
      penalty += 10;
      hits.push(`${k} (title)`);
    } else if (containsTerm(text, k)) {
      penalty += 4;
      hits.push(k);
    }
  }
  if (!hits.length) return undefined;
  penalty = Math.min(25, penalty);
  flags.push(`Avoid: ${hits.join(", ")}`);
  return { key: "avoid", label: "Avoid keywords", points: -penalty, max: 0, detail: hits.join(", ") };
}

/** Set when the posting requires a higher degree than the profile's and accepts nothing instead. */
function degreeShortfall(job: Scorable, profile: Profile): string | undefined {
  const mine = degreeLevel(profile.contact?.degree);
  if (!mine) return undefined;
  const asked = findDegree(job.description);
  if (!asked?.required || asked.orExperience || DEGREE_RANK[asked.level] <= DEGREE_RANK[mine]) return undefined;
  return `Requires a ${DEGREE_NAMES[asked.level]}`;
}

/** Set when the profile's graduation date is outside the window the posting requires. */
function graduationShortfall(job: Scorable, profile: Profile, now: number): string | undefined {
  const own = profile.contact?.graduationDate;
  if (!own) return undefined;
  const asked = findGraduationWindow(`${job.title}\n${job.description}`, now);
  return asked?.required && outsideWindow(own, asked) ? `Graduation window: ${windowLabel(asked)}` : undefined;
}

/** Set when the posting requires a language the profile's list lacks. */
function languageShortfall(job: Scorable, profile: Profile): string | undefined {
  const own = profile.contact?.languages;
  if (!own) return undefined;
  const missing = missingLanguages(own, findLanguages(job.title, job.description));
  return missing.length ? `Requires ${missing.map(languageLabel).join(" and ")}` : undefined;
}

interface Cap {
  limit: number;
  reason: string;
  /** Years asked beyond the user's own, when that is what the cap is for. */
  yearsShort?: number;
}

/** Up to this many years more than the user has, a good match is still worth a look. */
const STRETCH_YEARS = 4;
/** What the rest of the match must reach for that. */
const STRETCH_MIN = 60;

/** Mismatches that no amount of keyword overlap should outweigh, the strictest first. */
function hardCaps(job: Scorable, profile: Profile, read?: RequirementRead, degree?: string, noWage?: string, residency?: string, eligibility: string[] = [], closedTo?: Cap): Cap[] {
  const caps: Cap[] = closedTo ? [closedTo] : [];
  // Someone who names a minimum salary is looking for a job that pays one.
  if (noWage && profile.minSalary) caps.push({ limit: 40, reason: noWage });
  if (degree) caps.push({ limit: 45, reason: degree });
  if (residency) caps.push({ limit: 45, reason: residency });
  for (const reason of eligibility) caps.push({ limit: 45, reason });
  if (read && profile.needsSponsorship && read.sponsorship === "not offered" && job.visa.status === "unknown") {
    caps.push({ limit: 40, reason: "No sponsorship (Claude read)" });
  }
  if (profile.seniority.length && job.seniority !== "unknown" && !profile.seniority.includes(job.seniority) && !otherLevels(job, profile)) {
    const i = rank(job.seniority);
    const ranks = profile.seniority.map(rank).filter((r) => r >= 0);
    if (i >= 0 && ranks.length) {
      if (i - Math.max(...ranks) >= 2) caps.push({ limit: 45, reason: "Well above your level" });
      else if (Math.min(...ranks) - i >= 2) caps.push({ limit: 45, reason: "Well below your level" });
    }
  }
  // One step below entry level by rank, but a temporary job for students.
  if (job.seniority === "intern" && profile.seniority.length && !profile.seniority.includes("intern")) caps.push({ limit: 45, reason: "An internship, not one of your levels" });
  if (job.minYears !== null && profile.yearsExperience !== undefined && job.minYears - profile.yearsExperience >= 3) {
    caps.push({ limit: 45, reason: `Asks ${job.minYears}+ years, well above yours`, yearsShort: job.minYears - profile.yearsExperience });
  }
  if (profile.remote === "only" && !job.remote) caps.push({ limit: 50, reason: "Not remote" });
  return caps.sort((a, b) => a.limit - b.limit);
}

/**
 * `sponsor` is the employer's H-1B history: undefined when no employer data is loaded, null when
 * data is loaded but the company has no match. `filings` is its latest year of visa wage filings,
 * with the same two meanings. Both are US files, so they say nothing about a job in another country.
 */
export function scoreJob(job: Scorable, profile: Profile, now = Date.now(), sponsor?: SponsorHistory | null, read?: RequirementRead, pay?: PayBenchmark, filings?: FilingSnapshot | null): ScoreResult {
  const flags: string[] = [];
  const parts: ScorePart[] = [
    titlePart(job, profile),
    read ? readSkillsPart(read) : skillsPart(job, profile),
    seniorityPart(job, profile, flags),
    locationPart(job, profile),
    freshnessPart(job, now),
    salaryPart(job, profile, flags, pay),
  ];
  if (job.country === "other") sponsor = filings = undefined;
  const visa = visaPart(job, profile, flags, sponsor, filings);
  parts.push(visa.part);
  const avoid = avoidPart(job, profile, flags);
  if (avoid) parts.push(avoid);
  if (job.repostCount > 0) flags.push(`Reposted ${job.repostCount}x`);
  if (read?.clearance && job.visa.status !== "clearance_required") flags.push("Clearance required (Claude read)");
  if (read?.sponsorship === "offered" && job.visa.status === "unknown") flags.push("Sponsors (Claude read)");
  const sum = Math.round(parts.reduce((acc, p) => acc + p.points, 0));
  const degree = degreeShortfall(job, profile);
  if (degree) flags.push(degree);
  const unwaged = payWarnings(job).map((w) => PAY_WARNING_NAMES[w.kind]);
  flags.push(...unwaged);
  const residency = residencyShortfall(job, profile);
  if (residency) flags.push(residency);
  const eligibility = [graduationShortfall(job, profile, now), languageShortfall(job, profile)].filter((r): r is string => !!r);
  flags.push(...eligibility);
  // An evergreen listing does hire, so only the other two hold a job back.
  const opening = openingStatus(job);
  const closedTo = opening && opening.kind !== "evergreen" ? { limit: opening.kind === "closed" ? 40 : 50, reason: OPENING_NAMES[opening.kind] } : undefined;
  if (closedTo) flags.push(closedTo.reason);
  const abroad = isAbroad(job, profile);
  if (abroad) flags.push("Outside your countries");
  const caps = hardCaps(job, profile, read, degree, unwaged[0], residency, eligibility, closedTo);
  const cap = caps[0];
  const stretch = !abroad && caps.length === 1 && cap!.yearsShort !== undefined && cap!.yearsShort <= STRETCH_YEARS && !visa.blocked && sum >= STRETCH_MIN ? Math.min(100, sum) : undefined;
  if (cap && sum > cap.limit) {
    if (!flags.includes(cap.reason)) flags.push(cap.reason);
    parts.push({ key: "cap", label: "Hard mismatch", points: cap.limit - sum, max: 0, detail: `${cap.reason}: total capped at ${cap.limit}` });
  }
  const total = cap ? Math.min(sum, cap.limit) : sum;
  return { total: Math.max(0, Math.min(100, total)), parts, flags, blocked: visa.blocked, mismatch: cap?.reason, ...(abroad ? { abroad } : {}), stretch, sponsor: sponsorSnapshot(sponsor), filings: filings ?? undefined, pay };
}

/** The posting says it sponsors, or the employer recently had H-1B approvals, or made visa filings, for new hires. */
export function hasSponsorEvidence(job: Pick<JobRecord, "visa" | "score">): boolean {
  return job.visa.status === "sponsors" || (job.score?.sponsor?.initial ?? 0) > 0 || (job.score?.filings?.hires ?? 0) > 0;
}
