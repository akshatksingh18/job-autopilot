// Local configuration. Everything personal lives in the data directory, which Git ignores:
//   data/config.json   boards to watch, feeds, server and fetch settings
//   data/profile.json  your targeting profile (titles, skills, locations, work authorisation)
//   data/jobs.db       the SQLite database

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AtsKind, FeedKind, Level, Profile, SearchSpec } from "./core/types.ts";
import { ATS_KINDS, FEED_KINDS, LEVELS, CONTACT_FIELDS, type Contact } from "./core/types.ts";
import type { Board } from "./sources/ats.ts";
import type { FeedConfig } from "./sources/feeds.ts";
import { withDefaults } from "./core/search.ts";
import { DEFAULT_AI, type AiConfig } from "./ai/claude.ts";
import { parseResume, resumeFormat, type ResumeDoc } from "./core/resume-doc.ts";

export interface Config {
  boards: Board[];
  feeds: Partial<Record<FeedKind, FeedConfig>>;
  searches: { name: string; spec: SearchSpec }[];
  fetch: { concurrency: number; timeoutMs: number; userAgent?: string | undefined };
  server: { port: number; refreshHours: number };
  /** Job company name -> USCIS employer name, when automatic matching picks the wrong petitioner. */
  employerAliases: Record<string, string>;
  /** Companies whose untriaged postings are kept out of the inbox, Today and alerts. */
  mutedCompanies: string[];
  /** Score at or above which a newly found job is reported after each fetch. */
  alertScore: number;
  /** Show a desktop notification when a refresh finds new jobs at or above `alertScore`. */
  notify: boolean;
  /** Local hour (0-23) for the once-a-day digest notification while `serve` runs; null = off. */
  digestHour: number | null;
  /** Days after applying when a follow-up date is set automatically (0 = off). */
  followUpDays: number;
  /** Applications a week to aim for, shown on the Today page (0 = no goal). */
  weeklyGoal: number;
  /** Days without a stage change after which an applied job is listed as likely ghosted. */
  staleDays: number;
  /** Application-kit drafts through the local Claude Code CLI (subscription login). */
  ai: AiConfig;
  /**
   * Where the master resume comes from: `file` is a LaTeX (.tex) or text/Markdown resume elsewhere on
   * this computer, read fresh each time and never copied; null keeps it in data/resume.md.
   * `latexCommand` compiles tailored LaTeX resumes to PDF.
   */
  resume: { file: string | null; latexCommand: string };
  /**
   * A folder on this computer with separate people pages, served under /people/; null leaves that page out.
   * The app starts a program from it, so it is set only in config.json, never through a web form.
   */
  people: { folder: string | null };
  /** A folder outside the project for a small second copy of applications and notes; null makes none. Set only in config.json. */
  backup: { folder: string | null };
  /** Markdown files with the user's own job-hunting guide, shown on the Guide page and read fresh each time. Set only in config.json. */
  guide: { files: string[] };
}

export const PROJECT_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

export function dataDir(): string {
  return resolve(process.env.JAP_DATA_DIR ?? join(PROJECT_ROOT, "data"));
}

export const paths = {
  h1bDir: () => join(dataDir(), "h1b"),
  lcaDir: () => join(dataDir(), "lca"),
  config: () => join(dataDir(), "config.json"),
  profile: () => join(dataDir(), "profile.json"),
  resume: () => join(dataDir(), "resume.md"),
  tailored: () => join(dataDir(), "tailored"),
  db: () => join(dataDir(), "jobs.db"),
};

const DEFAULT_CONFIG: Config = {
  boards: [],
  feeds: {},
  searches: [],
  fetch: { concurrency: 6, timeoutMs: 20_000 },
  server: { port: 4517, refreshHours: 0 },
  employerAliases: {},
  mutedCompanies: [],
  alertScore: 70,
  notify: false,
  digestHour: null,
  followUpDays: 7,
  weeklyGoal: 10,
  staleDays: 21,
  ai: DEFAULT_AI,
  resume: { file: null, latexCommand: "pdflatex" },
  people: { folder: null },
  backup: { folder: null },
  guide: { files: [] },
};

export const DEFAULT_PROFILE: Profile = {
  targetTitles: [],
  skills: [],
  avoidKeywords: [],
  locations: [],
  remote: "ok",
  countries: ["US"],
  seniority: [],
  needsSponsorship: false,
};

/** A settings file that is not valid JSON, as after a slip while editing it by hand. */
export class DataFileError extends Error {
  readonly path: string;
  constructor(path: string, detail: string) {
    super(`${path} can't be read: ${detail}`);
    this.path = path;
  }
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    throw new DataFileError(path, err.message);
  }
}

/** Writes beside the file first and then takes its place, so a crash half way never leaves half a file. */
function writeWhole(path: string, text: string): void {
  mkdirSync(dataDir(), { recursive: true });
  const partial = `${path}.part`;
  writeFileSync(partial, text, { flush: true });
  try {
    renameSync(partial, path);
  } catch {
    // Windows refuses while another program has the file open; writing into it still works.
    writeFileSync(path, text);
    rmSync(partial, { force: true });
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function normalizeConfig(input: unknown): Config {
  const c = isObj(input) ? input : {};
  const boards: Board[] = (Array.isArray(c.boards) ? c.boards : []).flatMap((b) => {
    if (!isObj(b) || typeof b.token !== "string" || !ATS_KINDS.includes(b.ats as AtsKind)) return [];
    return [{ ats: b.ats as AtsKind, token: b.token.trim(), company: typeof b.company === "string" ? b.company : undefined }];
  });
  const feeds: Config["feeds"] = {};
  if (isObj(c.feeds)) {
    for (const [k, v] of Object.entries(c.feeds)) {
      if (!isObj(v) || !(FEED_KINDS as readonly string[]).includes(k)) continue;
      feeds[k as FeedKind] = {
        enabled: v.enabled === true,
        category: typeof v.category === "string" ? v.category : undefined,
        search: typeof v.search === "string" ? v.search : undefined,
        seniority: typeof v.seniority === "string" ? v.seniority : undefined,
        pages: typeof v.pages === "number" ? v.pages : undefined,
        geo: typeof v.geo === "string" ? v.geo : undefined,
      };
    }
  }
  const searches = (Array.isArray(c.searches) ? c.searches : []).flatMap((sv) =>
    isObj(sv) && typeof sv.name === "string" ? [{ name: sv.name, spec: withDefaults(isObj(sv.spec) ? (sv.spec as Partial<SearchSpec>) : {}) }] : [],
  );
  const f = isObj(c.fetch) ? c.fetch : {};
  const srv = isObj(c.server) ? c.server : {};
  const ai = isObj(c.ai) ? c.ai : {};
  const rs = isObj(c.resume) ? c.resume : {};
  const employerAliases: Record<string, string> = {};
  if (isObj(c.employerAliases)) for (const [k, v] of Object.entries(c.employerAliases)) if (typeof v === "string" && v.trim()) employerAliases[k] = v.trim();
  return {
    boards,
    feeds,
    searches,
    fetch: {
      concurrency: typeof f.concurrency === "number" ? Math.max(1, Math.min(16, f.concurrency)) : DEFAULT_CONFIG.fetch.concurrency,
      timeoutMs: typeof f.timeoutMs === "number" ? f.timeoutMs : DEFAULT_CONFIG.fetch.timeoutMs,
      userAgent: typeof f.userAgent === "string" ? f.userAgent : undefined,
    },
    server: {
      port: typeof srv.port === "number" ? srv.port : DEFAULT_CONFIG.server.port,
      refreshHours: typeof srv.refreshHours === "number" ? Math.max(0, srv.refreshHours) : 0,
    },
    employerAliases,
    mutedCompanies: [...new Set(strList(c.mutedCompanies).map((v) => v.trim()).filter((v) => v && v.length <= 200))],
    alertScore: typeof c.alertScore === "number" ? Math.max(0, Math.min(100, c.alertScore)) : DEFAULT_CONFIG.alertScore,
    notify: c.notify === true,
    digestHour: typeof c.digestHour === "number" && Number.isInteger(c.digestHour) && c.digestHour >= 0 && c.digestHour <= 23 ? c.digestHour : null,
    followUpDays: typeof c.followUpDays === "number" ? Math.max(0, Math.min(90, Math.round(c.followUpDays))) : DEFAULT_CONFIG.followUpDays,
    weeklyGoal: typeof c.weeklyGoal === "number" ? Math.max(0, Math.min(200, Math.round(c.weeklyGoal))) : DEFAULT_CONFIG.weeklyGoal,
    staleDays: typeof c.staleDays === "number" ? Math.max(1, Math.min(365, Math.round(c.staleDays))) : DEFAULT_CONFIG.staleDays,
    ai: {
      enabled: ai.enabled === true,
      command: typeof ai.command === "string" && ai.command.trim() ? ai.command.trim() : DEFAULT_AI.command,
      model: typeof ai.model === "string" && /^[\w.\-\[\]]{1,60}$/.test(ai.model) ? ai.model : DEFAULT_AI.model,
      timeoutMs: typeof ai.timeoutMs === "number" ? Math.max(10_000, Math.min(900_000, ai.timeoutMs)) : DEFAULT_AI.timeoutMs,
    },
    resume: {
      file: typeof rs.file === "string" && rs.file.trim() ? rs.file.trim() : null,
      latexCommand: typeof rs.latexCommand === "string" && rs.latexCommand.trim() ? rs.latexCommand.trim() : "pdflatex",
    },
    people: { folder: isObj(c.people) && typeof c.people.folder === "string" && c.people.folder.trim() ? c.people.folder.trim() : null },
    backup: { folder: isObj(c.backup) && typeof c.backup.folder === "string" && c.backup.folder.trim() ? c.backup.folder.trim() : null },
    guide: { files: isObj(c.guide) ? strList(c.guide.files).map((v) => v.trim()).filter(Boolean).slice(0, 10) : [] },
  };
}

/** A real calendar day written YYYY-MM-DD, else undefined. */
function isoDay(v: unknown): string | undefined {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v ? v : undefined;
}

export function normalizeProfile(input: unknown): Profile {
  const p = isObj(input) ? input : {};
  const remote = p.remote === "only" || p.remote === "no" ? p.remote : "ok";
  return {
    targetTitles: strList(p.targetTitles),
    skills: (Array.isArray(p.skills) ? p.skills : []).flatMap((sk) => {
      if (typeof sk === "string") return [{ name: sk }];
      if (!isObj(sk) || typeof sk.name !== "string") return [];
      return [{ name: sk.name, aliases: strList(sk.aliases), weight: typeof sk.weight === "number" ? sk.weight : undefined }];
    }),
    avoidKeywords: strList(p.avoidKeywords),
    locations: strList(p.locations),
    remote,
    countries: p.countries === undefined ? ["US"] : strList(p.countries),
    seniority: strList(p.seniority).filter((l): l is Level => (LEVELS as readonly string[]).includes(l)),
    yearsExperience: typeof p.yearsExperience === "number" ? p.yearsExperience : undefined,
    needsSponsorship: p.needsSponsorship === true,
    prefersEVerify: p.prefersEVerify === true,
    minSalary: typeof p.minSalary === "number" ? p.minSalary : undefined,
    startBy: isoDay(p.startBy),
    authorizedToWork: typeof p.authorizedToWork === "boolean" ? p.authorizedToWork : undefined,
    contact: normalizeContact(p.contact),
  };
}

function normalizeContact(input: unknown): Contact | undefined {
  if (!isObj(input)) return undefined;
  const out: Contact = {};
  for (const k of CONTACT_FIELDS) {
    const v = input[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 200);
  }
  return Object.keys(out).length ? out : undefined;
}

export function loadConfig(): Config {
  const p = paths.config();
  return existsSync(p) ? normalizeConfig(readJson(p)) : structuredClone(DEFAULT_CONFIG);
}

export function saveConfig(cfg: Config): void {
  writeWhole(paths.config(), `${JSON.stringify(cfg, null, 2)}\n`);
}

export function loadProfile(): Profile {
  const p = paths.profile();
  return existsSync(p) ? normalizeProfile(readJson(p)) : structuredClone(DEFAULT_PROFILE);
}

export function saveProfile(profile: Profile): void {
  writeWhole(paths.profile(), `${JSON.stringify(profile, null, 2)}\n`);
}

/** Where the master resume is read from: the configured file, else data/resume.md. */
export function resumePath(config: Pick<Config, "resume">): string {
  return config.resume.file ?? paths.resume();
}

/** The master resume as a document; an empty one when the file does not exist. */
export function loadResumeDoc(config: Pick<Config, "resume">): ResumeDoc {
  const p = resumePath(config);
  return parseResume(existsSync(p) ? readFileSync(p, "utf8") : "", config.resume.file ? resumeFormat(p) : "text");
}

/** The resume text kept in the app (data/resume.md), whichever source is selected. */
export function loadStoredResume(): string {
  const p = paths.resume();
  return existsSync(p) ? readFileSync(p, "utf8").replace(/^\uFEFF/, "") : "";
}

/** The master resume as plain text: what the application kit draws every claim from. */
export function loadResume(config: Pick<Config, "resume">): string {
  return loadResumeDoc(config).text;
}

export function saveResume(text: string): void {
  writeWhole(paths.resume(), text.replace(/\r\n/g, "\n"));
}

/** Creates data/ with the example config and profile when they do not exist yet. */
export function initDataDir(): string[] {
  mkdirSync(dataDir(), { recursive: true });
  const created: string[] = [];
  const pairs: [string, string][] = [
    [join(PROJECT_ROOT, "examples", "config.example.json"), paths.config()],
    [join(PROJECT_ROOT, "examples", "profile.example.json"), paths.profile()],
  ];
  for (const [from, to] of pairs) {
    if (!existsSync(to)) {
      copyFileSync(from, to);
      created.push(to);
    }
  }
  return created;
}
