// SQLite storage (node:sqlite). One file, no server; schema migrations run on open.

import type { Rejection, RejectionReason } from "../core/outcomes.ts";
import { STORED_LIMIT, type FormQuestion } from "../core/formquestions.ts";
import type { JobForm } from "../core/formread.ts";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { addDays, dayOf, localDay, nextWorkday } from "../core/day.ts";
import { IMPORT_NOTE, IMPORT_UNDATED_NOTE, linkKey, samePlace, splitDedupeKey, type ApplicationRow } from "../core/applications.ts";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type {
  Country,
  Enrichment,
  JobRecord,
  Level,
  ListingResult,
  Profile,
  RawJob,
  Salary,
  SavedSearch,
  ScoreResult,
  SearchSpec,
  SourceKind,
  Stage,
  VisaSignal,
  Workplace,
} from "../core/types.ts";
import { enrich, ENRICH_VERSION } from "../core/enrich.ts";
import { withResumeEducation } from "../core/resumecontact.ts";
import { companyKey, dedupeKey, withDefaults } from "../core/search.ts";
import { linkCopies } from "../core/duplicates.ts";
import { scoreJob } from "../core/score.ts";
import { filingHistory, filingSnapshot, placesStaff } from "../core/filings.ts";
import { legalKeys } from "../core/legalnames.ts";
import type { FilingHistory, FilingSnapshot, SponsorHistory } from "../core/types.ts";
import type { ListingJob } from "../core/sourceyield.ts";
import type { AppHistory } from "../core/insights.ts";
import type { FollowUp } from "../core/export.ts";
import type { BoardFind } from "../boardfinder.ts";
import { replyPromise } from "../core/reviewing.ts";
import { canFollowUp, FOLLOW_UP_NOTE } from "../core/cadence.ts";
import { employerKey, employerKeys, initialSpellings, sameBusiness, sameSpelling, type H1bRow } from "../sources/h1b.ts";
import { IE_TAIL, type IePermits, type IePermitsFound } from "../sources/iepermits.ts";
import { armMatch, ukMatch, type UkSponsor, type UkSponsorFound } from "../sources/uksponsors.ts";
import { readRequirements, requirementRead, type AnswerBankEntry, type KitKind } from "../ai/kit.ts";
import type { PayBenchmark, RequirementRead } from "../core/types.ts";
import { payBenchmark, type LcaGroup } from "../core/pay.ts";
import { similarTitle, titleCore, type LcaAggregate } from "../sources/lca.ts";
import type { CompanyApplication } from "../core/history.ts";
import type { EmployerJob } from "../core/company.ts";
import type { Connection, ContactRow, ReferralOffer } from "../core/contacts.ts";
import { isRating, type Practised } from "../core/practice.ts";
import type { Referee, RefereeInput, RefereeStatus, RefereeUse } from "../core/referees.ts";
import type { Offer, OfferInput, OfferRow } from "../core/offers.ts";
import type { StatedPay } from "../core/salary.ts";
import type { EmployerSaid, SaidInput, SponsorAnswer } from "../core/recruiter.ts";
import type { Story, StoryInput } from "../core/stories.ts";
import { localStamp, type Interview, type InterviewInput, type InterviewKind, type InterviewOutcome, type UpcomingInterview } from "../core/interviews.ts";
import type { RunStreak } from "../core/boardhealth.ts";
import { nextPause, readPauses, type Pause, type Pauses } from "../core/pauses.ts";
import { KEEP_STAGES, WATCH_STAGES, type PostingSnapshot, type Repost } from "../core/snapshot.ts";

/** A job with a stage, as the people pages need it. The days are local ones. */
export interface TrackedJob {
  id: number;
  stage: Stage;
  /** The day it reached this stage. */
  on: string;
  appliedOn?: string;
  title: string;
  company: string;
  location: string;
  url: string;
}

export interface StoredKit {
  kind: KitKind;
  inputHash: string;
  model: string;
  createdAt: string;
  output: unknown;
}

export interface SentRecord {
  id: number;
  jobId: number;
  kind: string;
  content: string;
  contentHash: string;
  createdAt: string;
  /** Name of the resume version this was sent with, kept even if the version is later deleted. */
  version: string | null;
}

export interface ResumeVersion {
  id: number;
  name: string;
  content: string;
  updatedAt: string;
}

const MIGRATIONS: string[] = [
  `
  create table jobs (
    id integer primary key,
    source text not null,
    external_id text not null,
    listing_key text,
    company text not null,
    title text not null,
    url text not null,
    apply_url text,
    location_text text not null default '',
    remote integer not null default 0,
    workplace text,
    department text,
    employment_type text,
    description text not null default '',
    tags text,
    posted_at text,
    first_seen text not null,
    last_seen text not null,
    closed_at text,
    salary text,
    seniority text not null default 'unknown',
    min_years integer,
    country text not null default 'unknown',
    visa text not null,
    dedupe_key text not null,
    duplicate_of integer,
    repost_of integer,
    repost_count integer not null default 0,
    content_hash text not null,
    score integer,
    score_detail text,
    unique (source, external_id)
  );
  create index jobs_dedupe on jobs (dedupe_key);
  create index jobs_listing on jobs (listing_key) where closed_at is null;
  create index jobs_score on jobs (score desc);

  create table applications (
    job_id integer primary key references jobs (id) on delete cascade,
    stage text not null,
    updated_at text not null,
    applied_at text,
    next_action_at text,
    notes text not null default ''
  );

  create table stage_events (
    id integer primary key,
    job_id integer not null references jobs (id) on delete cascade,
    stage text not null,
    at text not null,
    note text
  );
  create index stage_events_job on stage_events (job_id);

  create table searches (
    id integer primary key,
    name text not null unique,
    spec text not null,
    enabled integer not null default 1,
    created_at text not null
  );

  create table fetch_runs (
    id integer primary key,
    listing_key text not null,
    started_at text not null,
    finished_at text,
    ok integer,
    seen integer,
    added integer,
    closed integer,
    error text
  );
  create index fetch_runs_key on fetch_runs (listing_key, started_at desc);
  `,
  `
  alter table jobs add column source_workplace text;
  alter table jobs add column source_salary text;
  create table meta (key text primary key, value text not null);
  `,
  `
  create table h1b (
    employer_key text not null,
    year integer not null,
    name text not null,
    initial integer not null,
    continuing integer not null,
    denials integer not null,
    naics text,
    state text,
    city text,
    primary key (employer_key, year)
  );
  create index h1b_year on h1b (year, initial desc);
  `,
  `
  create table ai_outputs (
    job_id integer not null references jobs (id) on delete cascade,
    kind text not null,
    input_hash text not null,
    model text not null,
    created_at text not null,
    output text not null,
    primary key (job_id, kind)
  );
  create table answers (
    id integer primary key,
    question text not null,
    answer text not null,
    updated_at text not null
  );
  create table sent_materials (
    id integer primary key,
    job_id integer not null references jobs (id) on delete cascade,
    kind text not null,
    content text not null,
    content_hash text not null,
    created_at text not null
  );
  create index sent_materials_job on sent_materials (job_id, created_at);
  create trigger sent_materials_no_update before update on sent_materials
  begin select raise(abort, 'sent materials are a permanent record'); end;
  `,
  `
  create table resume_versions (
    id integer primary key,
    name text not null unique,
    content text not null,
    updated_at text not null
  );
  alter table sent_materials add column version text;
  `,
  `
  create table lca (
    employer_key text not null,
    year integer not null,
    title_core text not null,
    state text not null,
    employer text not null,
    title text not null,
    soc text,
    n integer not null,
    wages text not null,
    pw text not null,
    levels text not null,
    primary key (employer_key, year, title_core, state)
  ) without rowid;
  `,
  `
  create table contacts (
    id integer primary key,
    name text not null,
    company text not null,
    company_key text not null,
    title text,
    url text,
    email text,
    connected_on text,
    strength integer,
    last_contact text,
    tier text,
    referral text,
    alumni integer not null default 0,
    source text not null,
    added_at text not null
  );
  create index contacts_company on contacts (company_key);
  `,
  `
  create table interviews (
    id integer primary key,
    job_id integer not null references jobs (id) on delete cascade,
    at text not null,
    minutes integer not null,
    kind text not null,
    with_whom text not null default '',
    location text not null default '',
    notes text not null default '',
    outcome text,
    created_at text not null
  );
  create index interviews_at on interviews (at);
  create index interviews_job on interviews (job_id);
  `,
  `
  create table offers (
    job_id integer primary key references jobs (id) on delete cascade,
    base integer not null,
    bonus integer not null default 0,
    equity_per_year integer not null default 0,
    sign_on integer not null default 0,
    relocation integer not null default 0,
    pto_days integer,
    start_date text,
    deadline text,
    notes text not null default '',
    updated_at text not null
  );
  `,
  // Applications already sent are kept as they read now, dated now.
  `
  create table posting_snapshots (
    job_id integer primary key references jobs (id) on delete cascade,
    taken_at text not null,
    title text not null,
    location_text text not null,
    description text not null,
    source_workplace text,
    source_salary text,
    seen text
  );
  insert into posting_snapshots (job_id, taken_at, title, location_text, description, source_workplace, source_salary)
    select j.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), j.title, j.location_text, j.description, j.source_workplace, j.source_salary
    from jobs j join applications a on a.job_id = j.id
    where a.stage in ('applied', 'screening', 'interviewing', 'offer', 'accepted') and j.description != '';
  `,
  // Questions asked in a round, one a line.
  `alter table interviews add column asked text not null default '';`,
  // Why a rejected application ended: the reason and the sentence that gave it.
  `
  create table rejections (
    job_id integer primary key references jobs (id) on delete cascade,
    reason text not null,
    quote text not null default '',
    updated_at text not null
  );
  `,
  // Questions application forms asked that no saved answer matched; wording only.
  `
  create table form_questions (
    key text primary key,
    question text not null,
    pages text not null,
    last_seen text not null,
    dismissed integer not null default 0
  );
  `,
  // The base pay the user told an employer they are looking for.
  `
  create table stated_pay (
    job_id integer primary key references jobs (id) on delete cascade,
    low integer not null,
    high integer,
    at text not null
  );
  `,
  // The user's own interview stories, with the themes they ticked.
  `
  create table stories (
    id integer primary key,
    title text not null,
    body text not null,
    themes text not null default '[]',
    updated_at text not null
  );
  `,
  // The zone an interview time was given in, when not the computer's.
  `alter table interviews add column zone text not null default '';`,
  // References who will speak for the user, and the applications each name was given to.
  `
  create table referees (
    id integer primary key,
    name text not null,
    relation text not null default '',
    contact text not null default '',
    status text not null,
    asked_on text,
    notes text not null default ''
  );
  create table referee_uses (
    referee_id integer not null references referees (id) on delete cascade,
    job_id integer not null references jobs (id) on delete cascade,
    given_on text not null,
    primary key (referee_id, job_id)
  ) without rowid;
  `,
  // What the employer's side told the user: who is in touch and their answers.
  `
  create table employer_said (
    job_id integer primary key references jobs (id) on delete cascade,
    name text not null default '',
    contact text not null default '',
    pay_low integer,
    pay_high integer,
    sponsorship text,
    office_days integer,
    hear_by text,
    updated_at text not null
  );
  `,
  // The Companies page looks up one open posting per company.
  `create index jobs_company on jobs (company) where closed_at is null;`,
  // Employers on the UK register of licensed sponsors, by normalised name.
  `
  create table uk_sponsors (
    employer_key text primary key,
    name text not null,
    town text not null default '',
    routes text not null,
    b_rated integer not null default 0
  ) without rowid;
  `,
  // Employment permits Ireland issued this year so far, by employer.
  `
  create table ie_permits (
    employer_key text primary key,
    name text not null,
    permits integer not null
  ) without rowid;
  `,
  // A job's page looks up its copies, its employer's other postings and when each listing was first read.
  `
  create index jobs_copies on jobs (duplicate_of) where duplicate_of is not null;
  create index jobs_employer on jobs (company);
  create index jobs_listing_since on jobs (listing_key, first_seen);
  `,
  // The questions on a job's own application form, as its board published them when asked.
  `
  create table job_forms (
    job_id integer primary key references jobs (id) on delete cascade,
    form text not null,
    read_at text not null
  );
  `,
  // How many filings bring someone in, and how many place staff at another company. Legal names now
  // match too, so scores are worked out again.
  `
  alter table lca add column hires integer not null default 0;
  alter table lca add column placed integer not null default 0;
  create index lca_titles on lca (year, title_core);
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // Employers whose job board was looked for, and the one that was found.
  `
  create table board_finds (
    employer_key text primary key,
    employer text not null,
    hires integer not null,
    board text,
    refused integer not null default 0,
    looked_at text not null
  ) without rowid;
  `,
  // Newer H-1B files write AND where older ones wrote "&", so keys leave it out, and they say how many
  // approvals moved someone from another employer.
  `
  create table h1b_new (
    employer_key text not null,
    year integer not null,
    name text not null,
    initial integer not null,
    continuing integer not null,
    transfers integer,
    denials integer not null,
    naics text,
    state text,
    city text,
    primary key (employer_key, year)
  );
  insert into h1b_new (employer_key, year, name, initial, continuing, denials, naics, state, city)
    select k, year, name, i, c, d, naics, state, city from (
      select replace(employer_key, ' and ', ' ') as k, year, name, sum(initial) as i, sum(continuing) as c, sum(denials) as d,
        naics, state, city, max(initial + continuing) from h1b group by k, year);
  drop table h1b;
  alter table h1b_new rename to h1b;
  create index h1b_year on h1b (year, initial desc);
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from h1b);
  `,
  // Jobs abroad now get the score they would have at home.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // Practised interview questions, and people who offered a referral for a job.
  `
  create table practice (
    key text primary key,
    question text not null,
    answer text not null default '',
    rating text,
    streak integer not null default 0,
    times integer not null default 0,
    practised_at text,
    due text,
    hidden integer not null default 0,
    own integer not null default 0,
    feedback text
  );
  create table referral_offers (
    job_id integer primary key references jobs(id) on delete cascade,
    name text not null,
    url text,
    added_at text not null
  );
  `,
  // A company is found under either spelling of its initials ("USA" and "U.S.A.").
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  `create index if not exists jobs_reposts on jobs (repost_of) where repost_of is not null;`,
  // Progress counts what every listing brought in: read from the index alone, without the postings' text.
  `
  drop index jobs_listing_since;
  create index jobs_listing_since on jobs (listing_key, first_seen, source, duplicate_of, score, instr(score_detail, '"abroad":true'));
  `,
  // The degree and graduation month on the resume count while the profile names none.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // Titles naming engineering of another kind (security, test, support) earn few title points.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // More brands are matched to the legal name they file under.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // Typing jobs and paid AI-training tasks earn few title points.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
  // "Member of Technical Staff (Software Engineer, Privacy)" is read by the role it names.
  `
  insert or replace into meta (key, value) select 'scores_outdated', '1' where exists (select 1 from jobs);
  `,
];

/** Stages with nothing left to wait for, as an SQL list. */
const ENDED = "('accepted', 'rejected', 'withdrawn', 'ghosted', 'dismissed')";

const SOURCE_PRIORITY: Record<SourceKind, number> = {
  greenhouse: 3,
  lever: 3,
  ashby: 3,
  smartrecruiters: 3,
  recruitee: 3,
  workable: 3,
  personio: 3,
  remotive: 2,
  weworkremotely: 2,
  moaijobs: 1,
  himalayas: 1,
  jobicy: 1,
  arbeitnow: 1,
  // It rewrites postings in fewer words.
  jobfound: 0,
  hn: 0,
  import: -1,
};

export interface ImportOutcome {
  row: ApplicationRow;
  /** "new" makes a record; "matched" tracks a stored posting; "tracked" is left as it is. */
  result: "new" | "matched" | "tracked";
  jobId: number;
}

export interface UpsertStats {
  seen: number;
  added: number;
  updated: number;
  closed: number;
  /** Ids of the jobs this listing inserted. */
  addedIds: number[];
}

/** Open jobs with something to score: an imported record without its posting has nothing. */
const SCORABLE = "closed_at is null and (source != 'import' or description != '')";
/** Few enough that a page asked for meanwhile hardly waits. */
const SCORED_AT_ONCE = 50;

export interface RescoreOptions {
  now?: number | undefined;
  /** The master resume, used with requirement reads to decide skill coverage. */
  resume?: string | undefined;
  /** Job company name -> USCIS employer name, for companies whose names differ. */
  employerAliases?: Record<string, string> | undefined;
}

export interface SponsorLeader {
  key: string;
  name: string;
  year: number;
  initial: number;
  continuing: number;
  state: string | null;
  naics: string | null;
}

export interface JobQuery {
  /** Include closed and duplicate jobs. */
  includeInactive?: boolean;
  /** Only jobs in these pipeline stages; "new" means no stage yet. */
  stages?: (Stage | "new")[];
  text?: string;
  limit?: number;
  /** Only jobs with at least this score, and those without a score or with a stage. */
  minScore?: number;
  /** Only jobs at this company, however its name is written. */
  company?: string;
}

export interface FetchRun {
  listingKey: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  seen: number | null;
  added: number | null;
  closed: number | null;
  error: string | null;
}

type Row = Record<string, SQLInputValue>;

function hashContent(j: RawJob): string {
  return createHash("sha1").update(`${j.title}\u0000${j.locationText}\u0000${j.descriptionText}\u0000${j.workplace ?? ""}`).digest("hex");
}

function parseJson<T>(v: SQLInputValue | undefined, fallback: T): T {
  if (typeof v !== "string") return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

const s = (v: SQLInputValue | undefined): string | null => (v === null || v === undefined ? null : String(v));

function offerRow(r: Row): Offer {
  return {
    jobId: Number(r.job_id),
    base: Number(r.base),
    bonus: Number(r.bonus),
    equityPerYear: Number(r.equity_per_year),
    signOn: Number(r.sign_on),
    relocation: Number(r.relocation),
    ptoDays: r.pto_days === null ? null : Number(r.pto_days),
    startDate: s(r.start_date),
    deadline: s(r.deadline),
    notes: String(r.notes ?? ""),
    updatedAt: String(r.updated_at),
  };
}

function interviewRow(r: Row): Interview {
  return {
    id: Number(r.id),
    jobId: Number(r.job_id),
    at: String(r.at),
    minutes: Number(r.minutes),
    kind: String(r.kind) as InterviewKind,
    withWhom: String(r.with_whom ?? ""),
    location: String(r.location ?? ""),
    notes: String(r.notes ?? ""),
    outcome: (s(r.outcome) as InterviewOutcome | null) ?? null,
    asked: String(r.asked ?? "").split("\n").filter(Boolean),
    ...(r.zone ? { zone: String(r.zone) } : {}),
  };
}
const n = (v: SQLInputValue | undefined): number | null => (v === null || v === undefined ? null : Number(v));

function rowToRaw(r: Row): RawJob {
  return {
    source: String(r.source) as SourceKind,
    externalId: String(r.external_id),
    company: String(r.company),
    title: String(r.title),
    url: String(r.url),
    locationText: String(r.location_text ?? ""),
    workplace: (s(r.source_workplace) as Workplace | null) ?? undefined,
    descriptionText: String(r.description ?? ""),
    salary: parseJson<Salary | undefined>(r.source_salary, undefined),
  };
}

/** Best score first (unscored last), then the newest posted or first seen. */
function byFitThenDate(a: Row, b: Row): number {
  const fit = Number(b.score ?? -1) - Number(a.score ?? -1);
  if (fit) return fit;
  const x = String(a.posted_at ?? a.first_seen);
  const y = String(b.posted_at ?? b.first_seen);
  return x < y ? 1 : x > y ? -1 : Number(a.id) - Number(b.id);
}

function toRecord(r: Row): JobRecord {
  return {
    id: Number(r.id),
    source: String(r.source) as SourceKind,
    externalId: String(r.external_id),
    listingKey: s(r.listing_key),
    company: String(r.company),
    title: String(r.title),
    url: String(r.url),
    applyUrl: s(r.apply_url),
    locationText: String(r.location_text ?? ""),
    remote: Number(r.remote) === 1,
    workplace: s(r.workplace) as Workplace | null,
    department: s(r.department),
    employmentType: s(r.employment_type),
    description: String(r.description ?? ""),
    postedAt: s(r.posted_at),
    firstSeen: String(r.first_seen),
    lastSeen: String(r.last_seen),
    closedAt: s(r.closed_at),
    salary: parseJson(r.salary, null),
    seniority: String(r.seniority) as Level,
    minYears: n(r.min_years),
    country: String(r.country) as Country,
    visa: parseJson<VisaSignal>(r.visa, { status: "unknown", evidence: [], everify: false }),
    dedupeKey: String(r.dedupe_key),
    duplicateOf: n(r.duplicate_of),
    repostOf: n(r.repost_of),
    repostCount: Number(r.repost_count ?? 0),
    score: parseJson<ScoreResult | null>(r.score_detail, null),
    stage: (s(r.stage) as Stage | null) ?? null,
  };
}

/** The configured USCIS name for a job's company (exact key first, then case-insensitive). */
export function aliasFor(company: string, aliases?: Record<string, string>): string | undefined {
  if (!aliases) return undefined;
  // By its own keys only: a company called "constructor" is not an alias.
  return Object.hasOwn(aliases, company) ? aliases[company] : Object.entries(aliases).find(([k]) => k.toLowerCase() === company.toLowerCase())?.[1];
}

/** Groups of wage filings written at a time. */
const LCA_BATCH = 20_000;

/** An employer in the government files that may be a job's company. */
export interface SimilarEmployer {
  name: string;
  /** What to save as the company's alias to match it. */
  alias: string;
  state: string | null;
  approvals: number;
  filings: number;
}

/** An employer by its newest filings for some job titles. */
export interface TopFiler {
  key: string;
  name: string;
  year: number;
  n: number;
  hires: number;
  placed: number;
}

/** What a stage change, snooze or follow-up writes to, besides the timeline. */
const MOVE_TABLES = ["applications", "rejections", "posting_snapshots"] as const;

/** On the timeline of a job the user pasted in. */
const PASTED_NOTE = "Added by you";

function toConnection(r: Row): Connection {
  return {
    id: Number(r.id),
    name: String(r.name),
    company: String(r.company),
    companyKey: String(r.company_key),
    title: (r.title as string | null) ?? null,
    url: (r.url as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    connectedOn: (r.connected_on as string | null) ?? null,
    strength: r.strength === null || r.strength === undefined ? null : Number(r.strength),
    lastContact: (r.last_contact as string | null) ?? null,
    tier: (r.tier as string | null) ?? null,
    referral: (r.referral as string | null) ?? null,
    alumni: Number(r.alumni) === 1,
    source: String(r.source),
    addedAt: String(r.added_at),
  };
}

const OPEN_JOBS = "j.closed_at is null and j.duplicate_of is null and j.source != 'import'";
/** Long enough to go from page to page without reading it all again; the list holds every open posting's text. */
const OPEN_KEPT_MS = 60_000;

/** The most employers any screen asks for. */
const FILERS_KEPT = 1000;

/** The `meta` row holding the user's own cover letter. */
export const OWN_LETTER = "own_letter";

export class Store {
  readonly db: DatabaseSync;
  private open: { stamp: string; jobs: JobRecord[]; timer: NodeJS.Timeout } | undefined;
  /** Rows of `jobs` this program wrote since it started. */
  private jobWrites = 0;
  /** True after enrichment rules changed, until the next full re-score. */
  get scoresOutdated(): boolean {
    return this.meta("scores_outdated") === "1";
  }

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // Another command, such as a scheduled refresh, may be writing: wait for it for up to a minute.
    this.db.exec("pragma busy_timeout = 60000; pragma journal_mode = wal; pragma foreign_keys = on;");
    // A big refresh grows the write-ahead log; without a limit the file keeps that size for good.
    this.db.exec("pragma journal_size_limit = 16777216;");
    this.migrate();
    if (this.meta("enrich_version") !== String(ENRICH_VERSION)) {
      if (this.reenrichAll()) this.setMeta("scores_outdated", "1");
      this.setMeta("enrich_version", String(ENRICH_VERSION));
    }
    this.db.function("job_written", () => ++this.jobWrites);
    for (const write of ["insert", "update", "delete"]) this.db.exec(`create temp trigger job_${write} after ${write} on main.jobs begin select job_written(); end`);
  }

  /**
   * A figure read from a whole government file, which takes seconds when the file is not in memory:
   * kept in the database until a file is loaded. `asked` is what the figure depends on besides the file.
   */
  private countOnce<T>(name: "h1b" | "lca" | "filers", count: () => T, asked = ""): T {
    const kept = parseJson<{ asked: string; value: T } | null>(this.meta(`count_${name}`) ?? null, null);
    if (kept?.asked === asked) return kept.value;
    const value = count();
    this.setMeta(`count_${name}`, JSON.stringify({ asked, value }));
    return value;
  }

  private forgetCounts(): void {
    this.db.exec("delete from meta where key in ('count_h1b', 'count_lca', 'count_filers')");
  }

  meta(key: string): string | undefined {
    const r = this.db.prepare("select value from meta where key = ?").get(key) as Row | undefined;
    return r ? String(r.value) : undefined;
  }

  setMeta(key: string, value: string): void {
    this.db.prepare("insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").run(key, value);
  }

  /** Re-derives enrichment for every stored job, e.g. after detection rules improve. */
  reenrichAll(): number {
    const count = Number((this.db.prepare("select count(*) as n from jobs").get() as Row).n);
    // The app is not reachable until this is done; stderr, since the Claude Code connection owns stdout.
    if (count > 1000) console.error("Reading your saved postings again after an app update. This happens once and can take a minute.");
    const upd = this.db.prepare(
      "update jobs set remote = ?, workplace = ?, seniority = ?, min_years = ?, country = ?, visa = ?, salary = ?, dedupe_key = ? where id = ?",
    );
    this.tx(() => {
      for (const r of this.db.prepare("select * from jobs").all() as Row[]) {
        const raw = rowToRaw(r);
        const e = enrich(raw);
        // Title spellings the duplicate key writes one way can change with the rules too.
        const key = dedupeKey(raw.company, raw.title, raw.locationText, e.remote);
        upd.run(e.remote ? 1 : 0, e.workplace ?? null, e.seniority, e.minYears ?? null, e.country, JSON.stringify(e.visa), e.salary ? JSON.stringify(e.salary) : null, key, Number(r.id));
      }
      this.linkDuplicates();
    });
    return count;
  }

  close(): void {
    clearTimeout(this.open?.timer);
    this.open = undefined;
    this.db.close();
  }

  private migrate(): void {
    const version = Number((this.db.prepare("pragma user_version").get() as Row).user_version);
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.tx(() => {
        this.db.exec(MIGRATIONS[v] as string);
        this.db.exec(`pragma user_version = ${v + 1}`);
      });
    }
  }

  /** Takes the write lock at once: a transaction that reads first cannot wait for another command's write. */
  tx<T>(fn: () => T): T {
    this.db.exec("begin immediate");
    try {
      const out = fn();
      this.db.exec("commit");
      return out;
    } catch (err) {
      this.db.exec("rollback");
      throw err;
    }
  }

  // ---------- Application kit ----------

  kitOutputs(jobId: number): Partial<Record<KitKind, StoredKit>> {
    const out: Partial<Record<KitKind, StoredKit>> = {};
    for (const r of this.db.prepare("select * from ai_outputs where job_id = ?").all(jobId) as Row[]) {
      const kind = String(r.kind) as KitKind;
      out[kind] = { kind, inputHash: String(r.input_hash), model: String(r.model), createdAt: String(r.created_at), output: JSON.parse(String(r.output)) };
    }
    return out;
  }

  saveKitOutput(jobId: number, o: { kind: KitKind; inputHash: string; model: string; output: unknown }, now = new Date().toISOString()): void {
    this.db
      .prepare(
        `insert into ai_outputs (job_id, kind, input_hash, model, created_at, output) values (?, ?, ?, ?, ?, ?)
         on conflict (job_id, kind) do update set input_hash = excluded.input_hash, model = excluded.model, created_at = excluded.created_at, output = excluded.output`,
      )
      .run(jobId, o.kind, o.inputHash, o.model, now, JSON.stringify(o.output));
  }

  /** Job ids with a stored requirements read, and the hash it was made from. */
  requirementHashes(): Map<number, string> {
    const rows = this.db.prepare("select job_id, input_hash from ai_outputs where kind = 'requirements'").all() as Row[];
    return new Map(rows.map((r) => [Number(r.job_id), String(r.input_hash)]));
  }

  answerBank(): AnswerBankEntry[] {
    return (this.db.prepare("select id, question, answer from answers order by id").all() as Row[]).map((r) => ({ id: Number(r.id), question: String(r.question), answer: String(r.answer) }));
  }

  saveAnswer(input: { id?: number | undefined; question: string; answer: string }, now = new Date().toISOString()): number {
    if (input.id) {
      this.db.prepare("update answers set question = ?, answer = ?, updated_at = ? where id = ?").run(input.question, input.answer, now, input.id);
      return input.id;
    }
    return Number(this.db.prepare("insert into answers (question, answer, updated_at) values (?, ?, ?)").run(input.question, input.answer, now).lastInsertRowid);
  }

  deleteAnswer(id: number): void {
    this.db.prepare("delete from answers where id = ?").run(id);
  }

  stories(): Story[] {
    return (this.db.prepare("select id, title, body, themes from stories order by id").all() as Row[]).map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      body: String(r.body),
      themes: parseJson<Story["themes"]>(r.themes, []),
    }));
  }

  /** Returns false when the id to update is not there. */
  saveStory(input: StoryInput & { id?: number | undefined }, now = new Date().toISOString()): boolean {
    const themes = JSON.stringify(input.themes);
    if (input.id) {
      return this.db.prepare("update stories set title = ?, body = ?, themes = ?, updated_at = ? where id = ?").run(input.title, input.body, themes, now, input.id).changes > 0;
    }
    this.db.prepare("insert into stories (title, body, themes, updated_at) values (?, ?, ?, ?)").run(input.title, input.body, themes, now);
    return true;
  }

  deleteStory(id: number): void {
    this.db.prepare("delete from stories where id = ?").run(id);
  }

  /** Every question practised, hidden or added, by its key. */
  practised(): Map<string, Practised> {
    return new Map(
      (this.db.prepare("select * from practice order by practised_at desc, key").all() as Row[]).map((r) => [
        String(r.key),
        {
          key: String(r.key),
          question: String(r.question),
          answer: String(r.answer),
          rating: isRating(r.rating) ? r.rating : null,
          streak: Number(r.streak),
          times: Number(r.times),
          practisedAt: s(r.practised_at),
          due: s(r.due),
          hidden: Number(r.hidden) === 1,
          own: Number(r.own) === 1,
          feedback: parseJson<unknown>(r.feedback, null),
        },
      ]),
    );
  }

  savePractice(p: Practised): void {
    this.db
      .prepare(
        `insert into practice (key, question, answer, rating, streak, times, practised_at, due, hidden, own, feedback) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (key) do update set question = excluded.question, answer = excluded.answer, rating = excluded.rating, streak = excluded.streak, times = excluded.times,
           practised_at = excluded.practised_at, due = excluded.due, hidden = excluded.hidden, own = excluded.own, feedback = excluded.feedback`,
      )
      .run(p.key, p.question, p.answer, p.rating, p.streak, p.times, p.practisedAt, p.due, p.hidden ? 1 : 0, p.own ? 1 : 0, p.feedback ? JSON.stringify(p.feedback) : null);
  }

  /** Someone who said they would refer people for this job, as the user noted it. */
  referralOffer(jobId: number): ReferralOffer | undefined {
    const r = this.db.prepare("select name, url, added_at from referral_offers where job_id = ?").get(jobId) as Row | undefined;
    return r && { name: String(r.name), url: s(r.url), addedAt: String(r.added_at) };
  }

  saveReferralOffer(jobId: number, offer: { name: string; url: string | null }, now = new Date().toISOString()): void {
    this.db.prepare("insert into referral_offers (job_id, name, url, added_at) values (?, ?, ?, ?) on conflict (job_id) do update set name = excluded.name, url = excluded.url").run(jobId, offer.name, offer.url, now);
  }

  removeReferralOffer(jobId: number): void {
    this.db.prepare("delete from referral_offers where job_id = ?").run(jobId);
  }

  /** Changes whenever anything in the database does, here or from another program. */
  stamp(): string {
    const now = this.db.prepare("select total_changes() as mine, (select data_version from pragma_data_version) as others").get() as Row;
    return `${now.mine}:${now.others}`;
  }

  formQuestions(): FormQuestion[] {
    return (this.db.prepare("select * from form_questions order by key").all() as Row[]).map((r) => ({
      key: String(r.key),
      question: String(r.question),
      pages: parseJson<FormQuestion["pages"]>(r.pages, []),
      lastSeen: String(r.last_seen),
      dismissed: Number(r.dismissed) === 1,
    }));
  }

  /** Notes that an application page asked these questions; the same page counts once. */
  recordFormQuestions(list: { key: string; question: string }[], from: { page: string; company: string | null }, now = new Date().toISOString()): void {
    this.tx(() => {
      for (const q of list) {
        const row = this.db.prepare("select pages from form_questions where key = ?").get(q.key) as Row | undefined;
        const pages = row ? parseJson<FormQuestion["pages"]>(row.pages, []) : [];
        const next = [...pages.filter((p) => p.page !== from.page), from].slice(-20);
        this.db
          .prepare("insert into form_questions (key, question, pages, last_seen) values (?, ?, ?, ?) on conflict (key) do update set pages = excluded.pages, last_seen = excluded.last_seen")
          .run(q.key, q.question, JSON.stringify(next), now);
      }
      // The list stays bounded; turned-down questions are kept so they do not come back.
      this.db.prepare("delete from form_questions where key not in (select key from form_questions order by dismissed desc, last_seen desc limit ?)").run(STORED_LIMIT);
    });
  }

  dismissFormQuestion(key: string): void {
    this.db.prepare("update form_questions set dismissed = 1 where key = ?").run(key);
  }

  restoreFormQuestions(): void {
    this.db.prepare("update form_questions set dismissed = 0").run();
  }

  /** Adds to the permanent record of what was sent for a job. Records cannot be edited. */
  recordSent(jobId: number, kind: string, content: string, now = new Date().toISOString(), version: string | null = null): number {
    const hash = createHash("sha256").update(content).digest("hex");
    return Number(
      this.db
        .prepare("insert into sent_materials (job_id, kind, content, content_hash, created_at, version) values (?, ?, ?, ?, ?, ?)")
        .run(jobId, kind, content, hash, now, version).lastInsertRowid,
    );
  }

  resumeVersions(): ResumeVersion[] {
    return (this.db.prepare("select * from resume_versions order by name").all() as Row[]).map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      content: String(r.content),
      updatedAt: String(r.updated_at),
    }));
  }

  /** Saves a named resume version; throws when another version already has the name. */
  saveResumeVersion(input: { id?: number | undefined; name: string; content: string }, now = new Date().toISOString()): number {
    if (input.id) {
      this.db.prepare("update resume_versions set name = ?, content = ?, updated_at = ? where id = ?").run(input.name, input.content, now, input.id);
      return input.id;
    }
    return Number(this.db.prepare("insert into resume_versions (name, content, updated_at) values (?, ?, ?)").run(input.name, input.content, now).lastInsertRowid);
  }

  deleteResumeVersion(id: number): void {
    this.db.prepare("delete from resume_versions where id = ?").run(id);
  }

  sentMaterials(jobId: number): SentRecord[] {
    return (this.db.prepare("select * from sent_materials where job_id = ? order by created_at, id").all(jobId) as Row[]).map((r) => ({
      id: Number(r.id),
      jobId: Number(r.job_id),
      kind: String(r.kind),
      content: String(r.content),
      contentHash: String(r.content_hash),
      createdAt: String(r.created_at),
      version: s(r.version),
    }));
  }

  /** Cover notes recorded as sent for other jobs, newest first. */
  sentNotes(exceptJob: number): { company: string; text: string }[] {
    const rows = this.db.prepare("select j.company, m.content from sent_materials m join jobs j on j.id = m.job_id where m.kind = 'cover note' and m.job_id <> ? order by m.created_at desc, m.id desc").all(exceptJob) as Row[];
    return rows.map((r) => ({ company: String(r.company), text: String(r.content) }));
  }

  /** A cover letter the user wrote, which drafts follow. */
  ownLetter(): string {
    return this.meta(OWN_LETTER) ?? "";
  }

  saveOwnLetter(text: string): void {
    this.setMeta(OWN_LETTER, text.trim());
  }

  // ---------- Listings ----------

  /** Stores one listing: inserts new jobs, refreshes known ones and closes jobs that disappeared. */
  upsertListing(result: ListingResult, now = new Date().toISOString()): UpsertStats {
    const stats: UpsertStats = { seen: result.jobs.length, added: 0, updated: 0, closed: 0, addedIds: [] };
    const find = this.db.prepare("select id, content_hash, closed_at, description, source_salary from jobs where source = ? and external_id = ?");
    const touch = this.db.prepare("update jobs set last_seen = ?, closed_at = null, listing_key = ? where id = ?");
    this.tx(() => {
      const seenIds: number[] = [];
      const roles = new Set<string>();
      const roleOf = this.db.prepare("select dedupe_key from jobs where id = ?");
      const touchRole = (id: number) => roles.add(splitDedupeKey(String((roleOf.get(id) as Row).dedupe_key)).role);
      const adopt = this.importedAdopter();
      for (const incoming of result.jobs) {
        let existing = find.get(incoming.source, incoming.externalId) as Row | undefined;
        // An imported application's posting turned up: it becomes this job and keeps its history.
        if (!existing && adopt(incoming)) existing = find.get(incoming.source, incoming.externalId) as Row | undefined;
        // Paged sources skip descriptions they already have; keep the stored text then.
        const raw = existing && !incoming.descriptionText && existing.description ? { ...incoming, descriptionText: String(existing.description) } : incoming;
        const hash = hashContent(raw);
        if (!existing) {
          const id = this.insertJob(raw, result.listingKey, hash, now);
          touchRole(id);
          seenIds.push(id);
          stats.addedIds.push(id);
          stats.added++;
          continue;
        }
        const id = Number(existing.id);
        seenIds.push(id);
        const pay = raw.salary ? JSON.stringify(raw.salary) : null;
        if (existing.content_hash !== hash || (existing.source_salary ?? null) !== pay) {
          touchRole(id);
          this.updateJob(id, raw, hash);
          touchRole(id);
          stats.updated++;
        } else if (existing.closed_at !== null) touchRole(id);
        touch.run(now, result.listingKey, id);
      }
      const gone = result.complete ? this.closeMissing(result.listingKey, seenIds, now) : result.expireDays ? this.closeMissing(result.listingKey, seenIds, now, result.expireDays, result.wholeSince) : [];
      stats.closed = gone.length;
      gone.forEach(touchRole);
      this.linkDuplicates(roles);
    });
    return stats;
  }

  /** The listing is as it was at its last read: its open jobs are still open, and nothing else changes. */
  listingUnchanged(listingKey: string, now = new Date().toISOString()): UpsertStats {
    const seen = Number(this.db.prepare("update jobs set last_seen = ? where listing_key = ? and closed_at is null").run(now, listingKey).changes);
    return { seen, added: 0, updated: 0, closed: 0, addedIds: [] };
  }

  /**
   * Works out again which open postings are copies of another, for the companies of these roles or all of them. A copy is
   * kept but not listed; the one shown is tracked, or else from the best source, or else the oldest.
   */
  linkDuplicates(roles?: ReadonlySet<string>): void {
    const columns = "j.id, j.source, j.listing_key, j.location_text, j.remote, j.dedupe_key, j.duplicate_of, a.job_id as tracked from jobs j left join applications a on a.job_id = j.id";
    // A record typed in or imported is no listing, so it neither hides a posting nor is hidden by one.
    const open = "j.closed_at is null and j.source != 'import'";
    const some = this.db.prepare(`select ${columns} where j.dedupe_key >= ? and j.dedupe_key < ? and ${open}`);
    // "}" sorts right after "|", so this is every key that starts with the company.
    const rows = (roles ? [...new Set([...roles].map((r) => r.split("|")[0]!))].flatMap((r) => some.all(`${r}|`, `${r}}`)) : this.db.prepare(`select ${columns} where ${open}`).all()) as Row[];
    const text = this.db.prepare("select description from jobs where id = ?");
    const links = linkCopies(
      rows.map((r) => ({
        id: Number(r.id),
        role: splitDedupeKey(String(r.dedupe_key)).role,
        source: String(r.source),
        listingKey: s(r.listing_key),
        locationText: String(r.location_text ?? ""),
        remote: Number(r.remote) === 1,
        rank: SOURCE_PRIORITY[String(r.source) as SourceKind],
        tracked: r.tracked !== null,
        text: () => String((text.get(Number(r.id)) as Row).description ?? ""),
      })),
    );
    const save = this.db.prepare("update jobs set duplicate_of = ? where id = ?");
    for (const r of rows) {
      const to = links.get(Number(r.id)) ?? null;
      if (to !== (r.duplicate_of === null ? null : Number(r.duplicate_of))) save.run(to, Number(r.id));
    }
  }

  /** Turns an imported record into the stored copy of a posting a listing has just returned. */
  private importedAdopter(): (raw: RawJob) => boolean {
    const waiting = (this.db.prepare("select id, url, dedupe_key from jobs where source = 'import'").all() as Row[]).map((r) => ({
      id: Number(r.id),
      link: linkKey(String(r.url)),
      ...splitDedupeKey(String(r.dedupe_key)),
    }));
    return (raw) => {
      if (!waiting.length) return false;
      const links = [linkKey(raw.url), linkKey(raw.applyUrl)].filter(Boolean);
      const e = enrich(raw);
      const key = dedupeKey(raw.company, raw.title, raw.locationText, e.remote);
      const { role, place } = splitDedupeKey(key);
      let at = waiting.findIndex((w) => w.link !== "" && links.includes(w.link));
      if (at < 0) at = waiting.findIndex((w) => w.role === role && samePlace(w.place, place));
      if (at < 0) return false;
      const [found] = waiting.splice(at, 1);
      // An empty hash makes the listing's own fields overwrite the imported ones.
      this.db
        .prepare("update jobs set source = ?, external_id = ?, dedupe_key = ?, posted_at = ?, content_hash = '' where id = ?")
        .run(raw.source, raw.externalId, key, raw.postedAt ?? null, found!.id);
      return true;
    };
  }

  // ---------- Imported applications ----------

  /**
   * Adds applications tracked elsewhere. A row for a posting already stored (same link, or same
   * company and title in a compatible location) tracks that posting; one that is already in the
   * pipeline is never changed. With `dryRun` everything is worked out and then rolled back.
   */
  importApplications(rows: ApplicationRow[], opts: { dryRun?: boolean; now?: string } = {}): ImportOutcome[] {
    const now = opts.now ?? new Date().toISOString();
    const noon = (day: string) => `${day}T12:00:00.000Z`;
    type Known = { id: number; role: string; place: string; links: string[]; tracked: boolean; live: boolean };
    const known: Known[] = (
      this.db
        .prepare("select j.id, j.url, j.apply_url, j.dedupe_key, j.closed_at, j.duplicate_of, a.stage from jobs j left join applications a on a.job_id = j.id order by j.id desc")
        .all() as Row[]
    ).map((r) => ({
      id: Number(r.id),
      ...splitDedupeKey(String(r.dedupe_key)),
      links: [linkKey(s(r.url)), linkKey(s(r.apply_url))].filter(Boolean),
      tracked: r.stage !== null,
      live: r.closed_at === null && r.duplicate_of === null,
    }));
    const event = this.db.prepare("insert into stage_events (job_id, stage, at, note) values (?, ?, ?, ?)");
    const out: ImportOutcome[] = [];
    this.db.exec("begin immediate");
    try {
      for (const row of rows) {
        const raw: RawJob = {
          source: "import",
          externalId: "",
          company: row.company,
          title: row.title,
          url: row.url,
          locationText: row.location,
          descriptionText: "",
        };
        const { role, place } = splitDedupeKey(dedupeKey(row.company, row.title, row.location, enrich(raw).remote));
        const link = linkKey(row.url);
        let matches = link ? known.filter((k) => k.links.includes(link)) : [];
        if (!matches.length) matches = known.filter((k) => k.role === role && samePlace(k.place, place));
        const tracked = matches.find((k) => k.tracked);
        if (tracked) {
          out.push({ row, result: "tracked", jobId: tracked.id });
          continue;
        }
        let target = matches.find((k) => k.live) ?? matches[0];
        const result = target ? "matched" : "new";
        if (!target) {
          raw.externalId = createHash("sha1").update(`${role}|${place}|${link}`).digest("hex");
          const id = this.insertJob(raw, "import", hashContent(raw), now);
          known.push((target = { id, role, place, links: link ? [link] : [], tracked: false, live: false }));
        }
        target.tracked = true;
        const applied = row.appliedOn ? noon(row.appliedOn) : null;
        const changed = row.updatedOn ? noon(row.updatedOn) : null;
        // Silence in an active conversation is unknown without a date, so it is not counted from applying.
        const talking = row.stage === "screening" || row.stage === "interviewing" || row.stage === "offer";
        const updatedAt = changed ?? (talking ? now : (applied ?? now));
        this.db
          .prepare("insert into applications (job_id, stage, updated_at, applied_at, notes) values (?, ?, ?, ?, ?)")
          .run(target.id, row.stage, updatedAt, applied, row.notes);
        if (applied) event.run(target.id, "applied", applied, IMPORT_NOTE);
        if (row.stage !== "applied") event.run(target.id, row.stage, changed ?? applied ?? now, changed || !applied ? IMPORT_NOTE : IMPORT_UNDATED_NOTE);
        if (KEEP_STAGES.includes(row.stage)) this.keepPosting(target.id, now);
        out.push({ row, result, jobId: target.id });
      }
      this.db.exec(opts.dryRun ? "rollback" : "commit");
    } catch (err) {
      this.db.exec("rollback");
      throw err;
    }
    return out;
  }

  /**
   * Saves a job the user found elsewhere. One already listed, by its link or by the same role, company and
   * place, is saved instead of added twice.
   */
  addPastedJob(job: Pick<RawJob, "title" | "company" | "locationText" | "url" | "descriptionText">, now = new Date().toISOString()): { jobId: number; known: boolean } {
    const raw: RawJob = { source: "import", externalId: "", ...job };
    const key = dedupeKey(raw.company, raw.title, raw.locationText, enrich(raw).remote);
    const { role, place } = splitDedupeKey(key);
    const link = linkKey(raw.url);
    const rows = this.db.prepare("select id, url, apply_url, dedupe_key, duplicate_of from jobs where closed_at is null order by duplicate_of is not null, id").all() as Row[];
    const same =
      (link ? rows.find((r) => [linkKey(s(r.url)), linkKey(s(r.apply_url))].includes(link)) : undefined) ??
      rows.find((r) => {
        const k = splitDedupeKey(String(r.dedupe_key));
        return k.role === role && samePlace(k.place, place);
      });
    if (same) {
      const jobId = Number(same.duplicate_of ?? same.id);
      if (!this.application(jobId)) this.setStage(jobId, "saved", PASTED_NOTE, now);
      return { jobId, known: true };
    }
    raw.externalId = createHash("sha1").update(`${role}|${place}|${link}`).digest("hex");
    // The same posting pasted again after its first copy was closed takes that copy back up.
    const before = this.db.prepare("select id from jobs where source = 'import' and external_id = ?").get(raw.externalId) as Row | undefined;
    if (before) return { jobId: Number(before.id), known: true };
    const jobId = this.insertJob(raw, "import", hashContent(raw), now);
    this.setStage(jobId, "saved", PASTED_NOTE, now);
    return { jobId, known: false };
  }

  private insertJob(raw: RawJob, listingKey: string, hash: string, now: string): number {
    const e = enrich(raw);
    const key = dedupeKey(raw.company, raw.title, raw.locationText, e.remote);
    const prior = this.db
      .prepare("select id, repost_count from jobs where dedupe_key = ? and closed_at is not null order by closed_at desc limit 1")
      .get(key) as Row | undefined;
    const res = this.db
      .prepare(
        `insert into jobs (source, external_id, listing_key, company, title, url, apply_url, location_text, remote, workplace,
          department, employment_type, description, tags, posted_at, first_seen, last_seen, salary, seniority, min_years, country,
          visa, dedupe_key, repost_of, repost_count, content_hash)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        raw.source,
        raw.externalId,
        listingKey,
        raw.company,
        raw.title,
        raw.url,
        raw.applyUrl ?? null,
        raw.locationText,
        e.remote ? 1 : 0,
        e.workplace ?? null,
        raw.department ?? null,
        raw.employmentType ?? null,
        raw.descriptionText,
        raw.tags?.length ? JSON.stringify(raw.tags) : null,
        raw.postedAt ?? null,
        now,
        now,
        e.salary ? JSON.stringify(e.salary) : null,
        e.seniority,
        e.minYears ?? null,
        e.country,
        JSON.stringify(e.visa),
        key,
        prior ? Number(prior.id) : null,
        prior ? Number(prior.repost_count) + 1 : 0,
        hash,
      );
    const id = Number(res.lastInsertRowid);
    this.saveSourceFields(id, raw);
    return id;
  }

  private saveSourceFields(id: number, raw: RawJob): void {
    this.db
      .prepare("update jobs set source_workplace = ?, source_salary = ? where id = ?")
      .run(raw.workplace ?? null, raw.salary ? JSON.stringify(raw.salary) : null, id);
  }

  private updateJob(id: number, raw: RawJob, hash: string): void {
    this.saveSourceFields(id, raw);
    const e: Enrichment = enrich(raw);
    this.db
      .prepare(
        `update jobs set company = ?, title = ?, url = ?, apply_url = ?, location_text = ?, remote = ?, workplace = ?, department = ?,
          employment_type = ?, description = ?, tags = ?, posted_at = coalesce(posted_at, ?), salary = ?, seniority = ?, min_years = ?,
          country = ?, visa = ?, dedupe_key = ?, content_hash = ? where id = ?`,
      )
      .run(
        raw.company,
        raw.title,
        raw.url,
        raw.applyUrl ?? null,
        raw.locationText,
        e.remote ? 1 : 0,
        e.workplace ?? null,
        raw.department ?? null,
        raw.employmentType ?? null,
        raw.descriptionText,
        raw.tags?.length ? JSON.stringify(raw.tags) : null,
        raw.postedAt ?? null,
        e.salary ? JSON.stringify(e.salary) : null,
        e.seniority,
        e.minYears ?? null,
        e.country,
        JSON.stringify(e.visa),
        dedupeKey(raw.company, raw.title, raw.locationText, e.remote),
        hash,
        id,
      );
  }

  /** With `olderThanDays` only jobs of that age, or posted from `wholeSince` on, that the user isn't tracking are closed. */
  private closeMissing(listingKey: string, seenIds: number[], now: string, olderThanDays?: number, wholeSince = "9999"): number[] {
    const open = (
      olderThanDays === undefined
        ? this.db.prepare("select id from jobs where listing_key = ? and closed_at is null").all(listingKey)
        : this.db
            .prepare("select id from jobs where (listing_key = ? or listing_key like ? || ':%') and closed_at is null and (coalesce(posted_at, first_seen) < ? or posted_at >= ?) and id not in (select job_id from applications)")
            .all(listingKey, listingKey, new Date(Date.parse(now) - olderThanDays * 86_400_000).toISOString(), wholeSince)
    ) as Row[];
    const seen = new Set(seenIds);
    const gone = open.map((r) => Number(r.id)).filter((id) => !seen.has(id));
    const close = this.db.prepare("update jobs set closed_at = ? where id = ?");
    for (const id of gone) close.run(now, id);
    return gone;
  }

  // ---------- Scoring ----------

  /** Scores the open jobs, or those in `ids`, in one go. */
  rescoreAll(profile: Profile, opts: RescoreOptions & { ids?: number[] | undefined } = {}): number {
    const n = this.scorer(profile, opts)(opts.ids ?? this.scorableIds());
    if (!opts.ids) this.setMeta("scores_outdated", "0");
    return n;
  }

  /** The same for all open jobs, a few at a time, so the app answers in between. `goOn` is asked before each turn. */
  async rescoreInTurns(profile: Profile, opts: RescoreOptions & { goOn?: (() => boolean) | undefined } = {}): Promise<number> {
    const score = this.scorer(profile, opts);
    const ids = this.scorableIds();
    let n = 0;
    for (let i = 0; i < ids.length; i += SCORED_AT_ONCE) {
      if (opts.goOn?.() === false) return n;
      n += score(ids.slice(i, i + SCORED_AT_ONCE));
      await new Promise((r) => setImmediate(r));
    }
    if (opts.goOn?.() !== false) this.setMeta("scores_outdated", "0");
    return n;
  }

  private scorableIds(): number[] {
    return (this.db.prepare(`select id from jobs where ${SCORABLE}`).all() as Row[]).map((r) => Number(r.id));
  }

  /** Scores the jobs it is given, remembering what it looked up about their employers. */
  private scorer(own: Profile, opts: RescoreOptions): (ids: number[]) => number {
    const profile = withResumeEducation(own, opts.resume ?? "");
    const now = opts.now ?? Date.now();
    const jobs = this.db.prepare(`select * from jobs where ${SCORABLE} and id in (select value from json_each(?))`);
    const read = this.db.prepare("select job_id, output from ai_outputs where kind = 'requirements' and job_id in (select value from json_each(?))");
    const upd = this.db.prepare("update jobs set score = ?, score_detail = ? where id = ?");
    const loaded = this.h1bLoaded();
    const cache = new Map<string, SponsorHistory | null>();
    const lcaLoaded = this.lcaLoaded();
    const lcaCache = new Map<string, { groups: LcaGroup[]; filings: FilingSnapshot | null }>();
    return (ids) => {
      const asked = JSON.stringify(ids);
      const rows = jobs.all(asked) as Row[];
      const reads = new Map<number, RequirementRead | undefined>();
      for (const r of read.all(asked) as Row[]) reads.set(Number(r.job_id), requirementRead(readRequirements(JSON.parse(String(r.output))), profile, opts.resume ?? ""));
      // Worked out before the write, which other commands have to wait for.
      const scored: [number, string, number][] = [];
      for (const r of rows) {
        const job = toRecord(r);
        let sponsor: SponsorHistory | null | undefined;
        if (loaded) {
          if (!cache.has(job.company)) cache.set(job.company, this.sponsorHistory(job.company, opts.employerAliases));
          sponsor = cache.get(job.company);
        }
        let pay: PayBenchmark | undefined;
        let filings: FilingSnapshot | null | undefined;
        if (lcaLoaded) {
          let filed = lcaCache.get(job.company);
          if (!filed) {
            const groups = this.lcaGroups(job.company, opts.employerAliases);
            lcaCache.set(job.company, (filed = { groups, filings: filingSnapshot(filingHistory(groups)) }));
          }
          pay = payBenchmark(job, filed.groups);
          filings = filed.filings;
        }
        const result = scoreJob(job, profile, now, sponsor, reads.get(job.id), pay, filings);
        scored.push([result.total, JSON.stringify(result), job.id]);
      }
      this.tx(() => {
        for (const s of scored) upd.run(...s);
      });
      return rows.length;
    };
  }

  // ---------- Employer H-1B history ----------

  /** Replaces the stored rows for every fiscal year present in `rows`; returns what was loaded. */
  importH1b(rows: H1bRow[]): { years: number[]; employers: number } {
    type Agg = { name: string; best: number; initial: number; continuing: number; transfers: number | null; denials: number; naics: string | null; state: string | null; city: string | null };
    const agg = new Map<string, Agg>();
    for (const r of rows) {
      const total = r.initial + r.continuing;
      for (const key of new Set(employerKeys(r.employer).map(sameSpelling))) {
        const id = `${key}\u0000${r.year}`;
        const a = agg.get(id);
        if (!a) {
          agg.set(id, { name: r.employer, best: total, initial: r.initial, continuing: r.continuing, transfers: r.transfers ?? null, denials: r.denials, naics: r.naics, state: r.state, city: r.city });
          continue;
        }
        a.initial += r.initial;
        a.continuing += r.continuing;
        if (typeof r.transfers === "number") a.transfers = (a.transfers ?? 0) + r.transfers;
        a.denials += r.denials;
        // The establishment with most approvals names the employer and gives its main location.
        if (total > a.best) Object.assign(a, { name: r.employer, best: total, naics: r.naics ?? a.naics, state: r.state ?? a.state, city: r.city ?? a.city });
      }
    }
    const years = [...new Set(rows.map((r) => r.year))].sort();
    const del = this.db.prepare("delete from h1b where year = ?");
    const ins = this.db.prepare("insert into h1b (employer_key, year, name, initial, continuing, transfers, denials, naics, state, city) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    this.tx(() => {
      for (const y of years) del.run(y);
      for (const [id, a] of agg) {
        const [key, year] = id.split("\u0000");
        ins.run(key as string, Number(year), a.name, a.initial, a.continuing, a.transfers, a.denials, a.naics, a.state, a.city);
      }
      this.forgetCounts();
    });
    return { years, employers: new Set([...agg.keys()].map((k) => k.split("\u0000")[0])).size };
  }

  h1bLoaded(): boolean {
    return !!this.db.prepare("select 1 from h1b limit 1").get();
  }

  // ---------- UK licensed sponsors ----------

  /** Replaces the whole register, which is always published complete. */
  importUkSponsors(entries: Map<string, UkSponsor>, at = new Date().toISOString()): number {
    const ins = this.db.prepare("insert into uk_sponsors (employer_key, name, town, routes, b_rated) values (?, ?, ?, ?, ?)");
    this.tx(() => {
      this.db.exec("delete from uk_sponsors");
      for (const [key, e] of entries) ins.run(key, e.name, e.town, JSON.stringify(e.routes), e.bRated ? 1 : 0);
      this.setMeta("uk_sponsors_at", at);
    });
    return entries.size;
  }

  /** When the register was last loaded, and how many names it holds; undefined before the first time. */
  ukSponsorsLoaded(): { at: string; names: number } | undefined {
    const at = this.meta("uk_sponsors_at");
    if (!at) return undefined;
    return { at, names: Number((this.db.prepare("select count(*) as n from uk_sponsors").get() as Row).n) };
  }

  /** The company's entry: its own name, then with the words a UK arm adds, then the user's legal name for it. */
  ukSponsor(company: string, aliases?: Record<string, string>): UkSponsorFound | null {
    const alias = aliasFor(company, aliases);
    return this.ukSponsorByName(company) ?? (alias ? this.ukSponsorByName(alias) : null);
  }

  private ukSponsorByName(company: string): UkSponsorFound | null {
    const hit = this.registerEntry("uk_sponsors", company, ukMatch);
    if (!hit) return null;
    const { row: r, match } = hit;
    return { name: String(r.name), town: String(r.town), routes: JSON.parse(String(r.routes)) as string[], bRated: Boolean(r.b_rated), match };
  }

  /** A company's row in a government list keyed by employer name, and how sure the match is. */
  private registerEntry(table: "uk_sponsors" | "ie_permits", company: string, fits: typeof ukMatch): { row: Row; match: "exact" | "similar" } | null {
    const key = employerKey(company);
    if (key.length < 3) return null;
    const own = this.db.prepare(`select * from ${table} where employer_key = ?`).get(key) as Row | undefined;
    // "The Globe" is not "Globe", though both have the same key.
    if (own && (key.includes(" ") || /^the\s/i.test(String(own.name)) === /^the\s/i.test(company.trim()))) return { row: own, match: "exact" };
    const near = (this.db.prepare(`select * from ${table} where employer_key >= ? and employer_key < ? limit 500`).all(`${key} `, `${key}!`) as Row[])
      .flatMap((row) => {
        const match = fits(key, String(row.employer_key));
        return match ? [{ row, match }] : [];
      })
      .sort((a, b) => Number(a.match === "similar") - Number(b.match === "similar") || Number(b.row.permits ?? 0) - Number(a.row.permits ?? 0) || String(a.row.name).length - String(b.row.name).length);
    if (near[0]) return near[0];
    // A one-word brand can be two words in law: "Hexagrid" is "Hexa Grid Ltd".
    if (key.includes(" ") || key.length < 7) return null;
    const joined = this.db.prepare(`select * from ${table} where replace(employer_key, ' ', '') = ? limit 1`).get(key) as Row | undefined;
    return joined ? { row: joined, match: "similar" } : null;
  }

  // ---------- Irish employment permits ----------

  /** Replaces the whole list: each file covers its year so far. */
  importIePermits(entries: Map<string, IePermits>, period: string, at = new Date().toISOString()): number {
    const ins = this.db.prepare("insert into ie_permits (employer_key, name, permits) values (?, ?, ?)");
    this.tx(() => {
      this.db.exec("delete from ie_permits");
      for (const [key, e] of entries) ins.run(key, e.name, e.permits);
      this.setMeta("ie_permits_at", at);
      this.setMeta("ie_permits_period", period);
    });
    return entries.size;
  }

  iePermitsLoaded(): { at: string; names: number; period: string } | undefined {
    const at = this.meta("ie_permits_at");
    if (!at) return undefined;
    return { at, names: Number((this.db.prepare("select count(*) as n from ie_permits").get() as Row).n), period: this.meta("ie_permits_period") ?? "" };
  }

  /** The permits the company was issued: under its own name or an Irish arm's, then the user's legal name for it. */
  iePermits(company: string, aliases?: Record<string, string>): IePermitsFound | null {
    const alias = aliasFor(company, aliases);
    const fits: typeof ukMatch = (key, full) => armMatch(key, full, IE_TAIL);
    const hit = this.registerEntry("ie_permits", company, fits) ?? (alias ? this.registerEntry("ie_permits", alias, fits) : null);
    return hit && { name: String(hit.row.name), permits: Number(hit.row.permits), match: hit.match, period: this.meta("ie_permits_period") ?? "" };
  }

  // ---------- Employer LCA filings ----------

  lcaLoaded(): boolean {
    return !!this.db.prepare("select 1 from lca limit 1").get();
  }

  lcaSummary(): { year: number; employers: number }[] {
    return this.countOnce("lca", () =>
      (this.db.prepare("select year, count(distinct employer_key) as employers from lca group by year order by year desc").all() as Row[]).map((r) => ({
        year: Number(r.year),
        employers: Number(r.employers),
      })),
    );
  }

  /** The quarters loaded for each fiscal year. */
  lcaQuarters(): Record<string, number[]> {
    return parseJson<Record<string, number[]>>(this.meta("lca_quarters") ?? null, {});
  }

  setLcaQuarters(quarters: Record<string, number[]>): void {
    this.setMeta("lca_quarters", JSON.stringify({ ...this.lcaQuarters(), ...quarters }));
  }

  /**
   * Replaces the stored groups for every fiscal year the aggregate covers. Returns what was loaded.
   * A year holds some 270,000 groups, so they go in in batches: a refresh running at the same time
   * waits a second for its turn rather than failing.
   */
  importLca(agg: LcaAggregate): { years: number[]; employers: number; filings: number } {
    const ys = [...agg.years].sort();
    this.forgetCounts();
    const clear = this.db.prepare("delete from lca where year = ?");
    for (const y of ys) clear.run(y);
    const ins = this.db.prepare(
      "insert into lca (employer_key, year, title_core, state, employer, title, soc, n, wages, pw, levels, hires, placed) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const sorted = (xs: number[]) => JSON.stringify(xs.sort((x, y) => x - y));
    const groups = [...agg.groups];
    for (let i = 0; i < groups.length; i += LCA_BATCH) {
      this.tx(() => {
        for (const [id, a] of groups.slice(i, i + LCA_BATCH)) {
          const [key, year, core, state] = id.split("\u0000");
          ins.run(key!, Number(year), core!, state!, a.employer, a.title, a.soc || null, a.wages.length, sorted(a.wages), sorted(a.pw), JSON.stringify(a.levels), a.hires, a.placed);
        }
      });
    }
    this.forgetCounts();
    return { years: ys, employers: agg.employers.size, filings: agg.filings };
  }

  /**
   * The employer a job's company is in one of the government files: an alias from config, then the
   * legal name a known brand files under, then the exact normalised name, then the busiest employer
   * whose name is it plus corporate words ("Palantir" -> "Palantir Technologies", never "Cohere" ->
   * "Cohere Health"), then the same name written as two words.
   */
  private employerIn(table: "h1b" | "lca", company: string, aliases?: Record<string, string>): { key: string; match: NonNullable<SponsorHistory["match"]> } | undefined {
    const alias = aliasFor(company, aliases);
    const spelled = table === "h1b" ? sameSpelling : (k: string) => k;
    const key = spelled(employerKey(alias ?? company));
    const size = table === "h1b" ? "sum(initial + continuing)" : "sum(n)";
    const legal = alias ? undefined : legalKeys(company)?.map(spelled);
    if (legal) {
      const best = this.db
        .prepare(`select employer_key from ${table} where employer_key in (${legal.map(() => "?").join(", ")}) group by employer_key order by ${size} desc limit 1`)
        .get(...legal) as Row | undefined;
      return best && { key: String(best.employer_key), match: "legal" };
    }
    if (key.length < 3) return undefined;
    const spellings = initialSpellings(key);
    // One employer's years can be split between spellings: the one it still files under says most.
    const own = this.db
      .prepare(`select employer_key from ${table} where employer_key in (${spellings.map(() => "?").join(", ")}) group by employer_key order by max(year) desc, ${size} desc limit 1`)
      .get(...spellings) as Row | undefined;
    if (own) return { key: String(own.employer_key), match: alias ? "alias" : "exact" };
    // Keys sort with a space right after the shared prefix, so [key + " ", key + "!") is the prefix range.
    const best = (
      this.db
        .prepare(`select employer_key from ${table} where employer_key >= ? and employer_key < ? group by employer_key order by ${size} desc limit 200`)
        .all(`${key} `, `${key}!`) as Row[]
    ).find((r) => sameBusiness(key, String(r.employer_key)));
    if (best) return { key: String(best.employer_key), match: "prefix" };
    // A one-word brand can be two words in law: "HexaGrid" is "Hexa Grid Inc". Short ones ("Hand", "H & Co") are not.
    if (alias || key.includes(" ") || key.length < 7) return undefined;
    const split = this.db
      .prepare(`select employer_key from ${table} where employer_key >= ? and employer_key < ? and replace(employer_key, ' ', '') = ? group by employer_key order by ${size} desc limit 1`)
      .get(key.slice(0, 3), `${key.slice(0, 3)}{`, key) as Row | undefined;
    return split && { key: String(split.employer_key), match: "prefix" };
  }

  /** The company's LCA groups, or none when no employer in the files is it. */
  lcaGroups(company: string, aliases?: Record<string, string>): LcaGroup[] {
    const found = this.employerIn("lca", company, aliases);
    return found ? this.lcaRowsOf(found.key) : [];
  }

  /** What the company's filings say about sponsorship, or null when none are its own. */
  filingHistory(company: string, aliases?: Record<string, string>): FilingHistory | null {
    const found = this.employerIn("lca", company, aliases);
    return found ? filingHistory(this.lcaRowsOf(found.key), found.match) : null;
  }

  /** Employers in either file that could be the company under a longer or differently spaced name. */
  similarEmployers(company: string, limit = 4): SimilarEmployer[] {
    const key = employerKey(company);
    if (key.length < 3) return [];
    const found = new Map<string, SimilarEmployer>();
    const near4 = (k: string) => {
      const joined = k.replaceAll(" ", "");
      return [`${k} `, `${k}!`, joined.slice(0, 3), `${joined.slice(0, 3)}{`, joined];
    };
    const near = "(employer_key >= ? and employer_key < ?) or (employer_key >= ? and employer_key < ? and replace(employer_key, ' ', '') = ?)";
    const add = (r: Row, extra: Partial<SimilarEmployer>) => {
      const k = String(r.employer_key);
      const name = String(r.name);
      // A trade name's key is not the key of the whole "X d/b/a Y" name.
      if (k !== key && k !== sameSpelling(key)) found.set(k, { name, alias: sameSpelling(employerKey(name)) === sameSpelling(k) ? name : k, state: s(r.state), approvals: 0, filings: 0, ...found.get(k), ...extra });
    };
    for (const r of this.db.prepare(`select employer_key, max(name) as name, max(state) as state, sum(initial + continuing) as total from h1b where ${near} group by employer_key order by total desc limit 20`).all(...near4(sameSpelling(key))) as Row[]) add(r, { approvals: Number(r.total) });
    for (const r of this.db.prepare(`select employer_key, max(employer) as name, max(state) as state, sum(n) as total from lca where ${near} group by employer_key order by total desc limit 20`).all(...near4(key)) as Row[]) add(r, { filings: Number(r.total) });
    return [...found.values()].sort((a, b) => b.approvals + b.filings - (a.approvals + a.filings)).slice(0, limit);
  }

  /**
   * Employers whose newest filings bring people in for titles like these, busiest first. Those that
   * mostly place staff at other companies come after the rest.
   */
  topFilers(titles: string[], limit = 60): TopFiler[] {
    const year = Number((this.db.prepare("select max(year) as y from lca").get() as Row | undefined)?.y ?? 0);
    const wanted = [...new Set(titles.map(titleCore).filter((t) => t.includes(" ")))];
    if (!year || !wanted.length) return [];
    return this.countOnce("filers", () => this.countFilers(year, wanted), JSON.stringify([year, wanted])).slice(0, limit);
  }

  private countFilers(year: number, wanted: string[]): TopFiler[] {
    // Similar titles share two words, so most of the 100,000 or so are ruled out by a word count.
    const words = new Set(wanted.flatMap((w) => w.split(" ")));
    const cores = (this.db.prepare("select distinct title_core from lca where year = ?").all(year) as Row[])
      .map((r) => String(r.title_core))
      .filter((c) => c.split(" ").filter((t) => words.has(t)).length >= 2 && wanted.some((w) => similarTitle(w, c)));
    const rows = this.db
      .prepare(
        `select employer_key, max(employer) as name, sum(n) as n, sum(hires) as hires, sum(placed) as placed from lca
         where year = ? and title_core in (select value from json_each(?)) group by employer_key having sum(hires) > 0 order by hires desc, n desc limit 1000`,
      )
      .all(year, JSON.stringify(cores)) as Row[];
    // An employer with a trade name is stored under both names.
    const seen = new Set<string>();
    const out: TopFiler[] = [];
    for (const r of rows) {
      const f = { key: String(r.employer_key), name: String(r.name), year, n: Number(r.n), hires: Number(r.hires), placed: Number(r.placed) };
      if (seen.has(f.name)) continue;
      seen.add(f.name);
      out.push(f);
    }
    return [...out.filter((f) => !placesStaff(f)), ...out.filter(placesStaff)].slice(0, FILERS_KEPT);
  }

  /** The key a company's filings are stored under, if any are. */
  filingKey(company: string, aliases?: Record<string, string>): string | undefined {
    return this.employerIn("lca", company, aliases)?.key;
  }

  /** Employer keys whose board was looked for since then. */
  boardsLookedUp(since: string): Set<string> {
    return new Set((this.db.prepare("select employer_key from board_finds where looked_at >= ? or refused = 1").all(since) as Row[]).map((r) => String(r.employer_key)));
  }

  saveBoardFind(f: BoardFind): void {
    this.db
      .prepare(
        `insert into board_finds (employer_key, employer, hires, board, looked_at) values (?, ?, ?, ?, ?)
         on conflict (employer_key) do update set employer = excluded.employer, hires = excluded.hires, board = excluded.board, looked_at = excluded.looked_at`,
      )
      .run(f.key, f.name, f.hires, f.board ? JSON.stringify(f.board) : null, new Date().toISOString());
  }

  /** Every employer looked up, but for those the user said the board is not theirs. */
  boardFinds(): BoardFind[] {
    return (this.db.prepare("select * from board_finds where refused = 0").all() as Row[]).map((r) => ({
      key: String(r.employer_key),
      name: String(r.employer),
      hires: Number(r.hires),
      board: parseJson<BoardFind["board"]>(r.board, null),
    }));
  }

  /** The user says this board is another company's: it is not offered again. */
  refuseBoardFind(key: string): void {
    this.db.prepare("update board_finds set refused = 1 where employer_key = ?").run(key);
  }

  private lcaRowsOf(key: string): LcaGroup[] {
    return (this.db.prepare("select * from lca where employer_key = ?").all(key) as Row[]).map((r) => ({
      employer: String(r.employer),
      year: Number(r.year),
      titleCore: String(r.title_core),
      title: String(r.title),
      state: String(r.state),
      soc: s(r.soc),
      n: Number(r.n),
      hires: Number(r.hires),
      placed: Number(r.placed),
      wages: JSON.parse(String(r.wages)) as number[],
      pw: JSON.parse(String(r.pw)) as number[],
      levels: JSON.parse(String(r.levels)) as Record<string, number>,
    }));
  }

  /** The loaded years, newest first, each employer once though a trade name stores it twice; `full` when it came from a file that tells transfers apart. */
  h1bYears(): { year: number; employers: number; initial: number; full: boolean }[] {
    return this.countOnce("h1b", () =>
      (this.db.prepare("select year, count(*) as n, sum(i) as i, sum(t) as t from (select year, max(initial) as i, count(transfers) as t from h1b group by year, name) group by year order by year desc").all() as Row[]).map((r) => ({
        year: Number(r.year),
        employers: Number(r.n),
        initial: Number(r.i ?? 0),
        full: Number(r.t) > 0,
      })),
    );
  }

  /** The company's USCIS record, or null when data is loaded but no employer in it is the company. */
  sponsorHistory(company: string, aliases?: Record<string, string>): SponsorHistory | null {
    const found = this.employerIn("h1b", company, aliases);
    if (!found) return null;
    const rowsOf = (key: string) => this.db.prepare("select * from h1b where employer_key = ? order by year desc").all(key) as Row[];
    const rows = rowsOf(found.key);
    const latest = Number((this.db.prepare("select max(year) as y from h1b").get() as Row).y);
    // Legal names change ("OpenAI LP" became "OpenAI OpCo LLC") and one business can use two in a year. An
    // employer with a trade name is stored under both, which the same `name` in a year gives away.
    const add = (keys: string[]) => {
      for (const r of keys.flatMap(rowsOf)) {
        const same = rows.filter((x) => x.year === r.year);
        if (same.some((x) => x.name === r.name)) continue;
        rows.push(r);
      }
    };
    const state = s(rows[0]?.state);
    const others = this.otherNames(company, found, aliases);
    add(others.filter((o) => o.checked || o.state === state).map((o) => o.key));
    if (!rows.some((r) => Number(r.year) === latest)) add(others.map((o) => o.key));
    const sure = new Set([found.key, ...others.filter((o) => o.checked).map((o) => o.key)]);
    const size = (r: Row) => Number(r.initial) + Number(r.continuing);
    rows.sort((x, y) => Number(y.year) - Number(x.year) || size(y) - size(x));
    const years = new Map<number, SponsorHistory["years"][number]>();
    for (const r of rows) {
      const y = years.get(Number(r.year)) ?? { year: Number(r.year), initial: 0, continuing: 0, transfers: null, denials: 0 };
      y.initial += Number(r.initial);
      y.continuing += Number(r.continuing);
      if (r.transfers !== null) y.transfers = (y.transfers ?? 0) + Number(r.transfers);
      y.denials += Number(r.denials);
      years.set(y.year, y);
    }
    const top = rows[0];
    if (!top) return null;
    return {
      name: String(top.name),
      state: s(top.state),
      years: [...years.values()],
      latest,
      match: sure.has(String(top.employer_key)) ? found.match : "prefix",
    };
  }

  /** Other keys the same business has H-1B rows under, busiest first: its checked legal names, or its name plus corporate words. */
  private otherNames(company: string, found: { key: string; match: string }, aliases?: Record<string, string>): { key: string; state: string | null; checked: boolean }[] {
    if (found.match === "legal") return (legalKeys(company) ?? []).map(sameSpelling).filter((k) => k !== found.key).map((key) => ({ key, state: null, checked: true }));
    const own = sameSpelling(employerKey(company));
    const names = new Set([found.key, sameSpelling(employerKey(aliasFor(company, aliases) ?? company))]);
    if (own.length >= 3 && sameBusiness(own, found.key)) names.add(own);
    const out = new Map<string, { key: string; state: string | null; checked: boolean }>();
    // "X d/b/a Y" in one year and "X" in the next are the same employer.
    for (const r of this.db.prepare("select name from h1b where employer_key = ?").all(found.key) as Row[])
      for (const key of employerKeys(String(r.name)).map(sameSpelling)) if (key !== found.key) out.set(key, { key, state: null, checked: true });
    for (const key of initialSpellings(found.key)) if (key !== found.key) out.set(key, { key, state: null, checked: true });
    for (const name of names) {
      const near = this.db
        .prepare("select employer_key, state, max(year) from h1b where employer_key = ? or (employer_key >= ? and employer_key < ?) group by employer_key order by sum(initial + continuing) desc limit 200")
        .all(name, `${name} `, `${name}!`) as Row[];
      for (const r of near) {
        const key = String(r.employer_key);
        if (key !== found.key && !out.has(key) && sameBusiness(name, key)) out.set(key, { key, state: s(r.state), checked: false });
      }
    }
    return [...out.values()];
  }

  /** Busiest H-1B petitioners in the latest loaded year, optionally limited to NAICS prefixes. */
  topSponsors(opts: { naicsPrefixes?: string[]; limit?: number } = {}): SponsorLeader[] {
    const latest = this.db.prepare("select max(year) as y from h1b").get() as Row | undefined;
    if (!latest || latest.y === null) return [];
    const prefixes = opts.naicsPrefixes ?? [];
    const where = prefixes.length ? `and (${prefixes.map(() => "naics like ?").join(" or ")})` : "";
    const rows = this.db
      .prepare(`select * from h1b where year = ? ${where} order by initial desc, continuing desc limit ?`)
      .all(Number(latest.y), ...prefixes.map((p) => `${p}%`), Math.max(1, Math.min(opts.limit ?? 50, 500))) as Row[];
    return rows.map((r) => ({
      key: String(r.employer_key),
      name: String(r.name),
      year: Number(r.year),
      initial: Number(r.initial),
      continuing: Number(r.continuing),
      state: s(r.state),
      naics: s(r.naics),
    }));
  }

  /** External ids of a listing's jobs that already have a description (paged sources skip them). */
  describedIds(listingKey: string): Set<string> {
    const rows = this.db.prepare("select external_id from jobs where listing_key = ? and description != ''").all(listingKey) as Row[];
    return new Set(rows.map((r) => String(r.external_id)));
  }

  /** Open, primary jobs grouped by company, for the Companies page; `best` is the best score in the user's countries. */
  companySummaries(now = Date.now()): { company: string; open: number; fresh: number; best: number; tracked: number; sponsor: SponsorHistory["years"][number] | null; sponsorName: string | null; filings: FilingSnapshot | null }[] {
    const since = new Date(now - 7 * 86_400_000).toISOString();
    const by = new Map<string, JobRecord[]>();
    for (const j of this.openJobs()) (by.get(j.company) ?? by.set(j.company, []).get(j.company)!).push(j);
    return [...by]
      .map(([company, jobs]) => {
        const score = jobs.find((j) => j.score)?.score;
        const sp = score?.sponsor;
        return {
          company,
          open: jobs.length,
          fresh: jobs.filter((j) => j.postedAt && j.postedAt >= since).length,
          best: Math.max(...jobs.map((j) => (j.score && !j.score.abroad ? j.score.total : 0))),
          tracked: jobs.filter((j) => j.stage && j.stage !== "dismissed").length,
          sponsor: sp ? { year: sp.year, initial: sp.initial, continuing: sp.continuing, denials: 0 } : null,
          sponsorName: sp?.name ?? null,
          filings: score?.filings ?? null,
        };
      })
      .sort((a, b) => b.best - a.best);
  }

  /**
   * Adds imported contacts, updating a person already known by profile URL (or by name at the same
   * company). With replace, the import is the whole list: everyone else is removed first.
   */
  importContacts(rows: ContactRow[], source: string, opts: { replace?: boolean } = {}, now = new Date().toISOString()): { added: number; updated: number; removed: number } {
    let added = 0;
    let updated = 0;
    let removed = 0;
    this.tx(() => {
      const seen = new Set<number>();
      const byUrl = this.db.prepare("select id from contacts where url = ?");
      const byName = this.db.prepare("select id from contacts where name = ? and company_key = ?");
      const insert = this.db.prepare(
        `insert into contacts (name, company, company_key, title, url, email, connected_on, strength, last_contact, tier, referral, alumni, source, added_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const update = this.db.prepare(
        `update contacts set name = ?, company = ?, company_key = ?, title = ?, url = ?, email = coalesce(?, email), connected_on = ?, strength = ?, last_contact = ?,
           tier = ?, referral = ?, alumni = ?, source = ? where id = ?`,
      );
      for (const r of rows) {
        const key = employerKey(r.company);
        if (key.length < 2) continue;
        const hit = ((r.url ? byUrl.get(r.url) : undefined) ?? byName.get(r.name, key)) as Row | undefined;
        const facts = [r.title, r.url, r.email, r.connectedOn, r.strength, r.lastContact, r.tier, r.referral, r.alumni ? 1 : 0, source] as const;
        if (hit && !seen.has(Number(hit.id))) {
          update.run(r.name, r.company, key, ...facts, Number(hit.id));
          seen.add(Number(hit.id));
          updated++;
        } else if (!hit) {
          seen.add(Number(insert.run(r.name, r.company, key, ...facts, now).lastInsertRowid));
          added++;
        }
      }
      if (opts.replace) {
        const del = this.db.prepare("delete from contacts where id = ?");
        for (const r of this.db.prepare("select id from contacts").all() as Row[]) {
          if (!seen.has(Number(r.id))) removed += Number(del.run(Number(r.id)).changes);
        }
      }
    });
    return { added, updated, removed };
  }

  /** Where the current contacts came from ("csv" or "exchange"), or undefined when there are none. */
  contactSource(): string | undefined {
    const r = this.db.prepare("select source from contacts order by id desc limit 1").get() as Row | undefined;
    return r ? String(r.source) : undefined;
  }

  /** People the user knows at a company (or its employer alias), strongest relationship first. */
  contactsAt(company: string, aliases?: Record<string, string>): Connection[] {
    const alias = aliasFor(company, aliases);
    const keys = [...new Set([employerKey(company), ...(alias ? [employerKey(alias)] : [])])].filter((k) => k.length >= 2);
    if (!keys.length) return [];
    const rows = this.db
      .prepare(`select * from contacts where company_key in (${keys.map(() => "?").join(", ")}) order by strength is null, strength desc, last_contact is null, last_contact desc, name`)
      .all(...keys) as Row[];
    return rows.map(toConnection);
  }

  /** Everyone in the contact list, by name. */
  connections(): Connection[] {
    return (this.db.prepare("select * from contacts order by name").all() as Row[]).map(toConnection);
  }

  addInterview(jobId: number, i: InterviewInput, now = new Date().toISOString()): number {
    return Number(
      this.db
        .prepare("insert into interviews (job_id, at, minutes, kind, with_whom, location, notes, created_at, zone) values (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(jobId, i.at, i.minutes, i.kind, i.withWhom, i.location, i.notes, now, i.zone ?? "").lastInsertRowid,
    );
  }

  /** Changes a round in place, so what was written down about it stays; false when it is not on that job. A cancelled round given another time is on again. */
  updateInterview(jobId: number, id: number, i: InterviewInput): boolean {
    return (
      Number(
        this.db
          .prepare(
            `update interviews set outcome = case when outcome = 'cancelled' and at != ? then null else outcome end,
               at = ?, minutes = ?, kind = ?, with_whom = ?, location = ?, notes = ?, zone = ? where id = ? and job_id = ?`,
          )
          .run(i.at, i.at, i.minutes, i.kind, i.withWhom, i.location, i.notes, i.zone ?? "", id, jobId).changes,
      ) === 1
    );
  }

  /** Sets or clears an interview's outcome; false when the interview is not on that job. */
  setInterviewOutcome(jobId: number, id: number, outcome: InterviewOutcome | null): boolean {
    return Number(this.db.prepare("update interviews set outcome = ? where id = ? and job_id = ?").run(outcome, id, jobId).changes) === 1;
  }

  /** Replaces the questions written down for an interview; false when the interview is not on that job. */
  setInterviewQuestions(jobId: number, id: number, questions: string[]): boolean {
    return Number(this.db.prepare("update interviews set asked = ? where id = ? and job_id = ?").run(questions.join("\n"), id, jobId).changes) === 1;
  }

  removeInterview(jobId: number, id: number): boolean {
    return Number(this.db.prepare("delete from interviews where id = ? and job_id = ?").run(id, jobId).changes) === 1;
  }

  interviews(jobId: number): Interview[] {
    return (this.db.prepare("select * from interviews where job_id = ? order by at, id").all(jobId) as Row[]).map(interviewRow);
  }

  /** Interviews from one local time to another, not cancelled, soonest first, with their job; none for an application that ended. */
  upcomingInterviews(from: string, to: string): UpcomingInterview[] {
    const rows = this.db
      .prepare(
        `select i.*, j.title, j.company from interviews i join jobs j on j.id = i.job_id left join applications a on a.job_id = i.job_id
         where i.at >= ? and i.at < ? and (i.outcome is null or i.outcome != 'cancelled')
           and coalesce(a.stage, '') not in ${ENDED} order by i.at, i.id`,
      )
      .all(from, to) as Row[];
    return rows.map((r) => ({ ...interviewRow(r), title: String(r.title), company: String(r.company) }));
  }

  /** Past interviews from `from` up to `to` (local times) with no outcome yet, oldest first. */
  interviewsAwaiting(from: string, to: string): UpcomingInterview[] {
    const rows = this.db
      .prepare(
        `select i.*, j.title, j.company from interviews i join jobs j on j.id = i.job_id left join applications a on a.job_id = i.job_id
         where i.at >= ? and i.at < ? and i.outcome is null
           and coalesce(a.stage, '') not in ${ENDED} order by i.at, i.id`,
      )
      .all(from, to) as Row[];
    return rows.map((r) => ({ ...interviewRow(r), title: String(r.title), company: String(r.company) }));
  }

  // ---------- References ----------

  referees(): Referee[] {
    return (this.db.prepare("select * from referees order by name, id").all() as Row[]).map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      relation: String(r.relation),
      contact: String(r.contact),
      status: String(r.status) as RefereeStatus,
      askedOn: s(r.asked_on),
      notes: String(r.notes),
    }));
  }

  /** Adds a reference, or updates the one with this id; false when that id is gone. */
  saveReferee(input: RefereeInput, id?: number): boolean {
    const values = [input.name, input.relation, input.contact, input.status, input.askedOn, input.notes] as const;
    if (id === undefined) {
      this.db.prepare("insert into referees (name, relation, contact, status, asked_on, notes) values (?, ?, ?, ?, ?, ?)").run(...values);
      return true;
    }
    return Number(this.db.prepare("update referees set name = ?, relation = ?, contact = ?, status = ?, asked_on = ?, notes = ? where id = ?").run(...values, id).changes) > 0;
  }

  removeReferee(id: number): boolean {
    return Number(this.db.prepare("delete from referees where id = ?").run(id).changes) > 0;
  }

  refereeUses(): RefereeUse[] {
    const rows = this.db
      .prepare("select u.*, j.title, j.company from referee_uses u join jobs j on j.id = u.job_id order by u.given_on, u.referee_id, u.job_id")
      .all() as Row[];
    return rows.map((r) => ({ refereeId: Number(r.referee_id), jobId: Number(r.job_id), givenOn: String(r.given_on), title: String(r.title), company: String(r.company) }));
  }

  /** Records that this name was given for this job; false when already recorded. */
  addRefereeUse(refereeId: number, jobId: number, givenOn: string): boolean {
    return Number(this.db.prepare("insert or ignore into referee_uses (referee_id, job_id, given_on) values (?, ?, ?)").run(refereeId, jobId, givenOn).changes) > 0;
  }

  removeRefereeUse(refereeId: number, jobId: number): boolean {
    return Number(this.db.prepare("delete from referee_uses where referee_id = ? and job_id = ?").run(refereeId, jobId).changes) > 0;
  }

  saveOffer(jobId: number, o: OfferInput, now = new Date().toISOString()): void {
    this.db
      .prepare(
        `insert into offers (job_id, base, bonus, equity_per_year, sign_on, relocation, pto_days, start_date, deadline, notes, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (job_id) do update set base = excluded.base, bonus = excluded.bonus, equity_per_year = excluded.equity_per_year,
           sign_on = excluded.sign_on, relocation = excluded.relocation, pto_days = excluded.pto_days, start_date = excluded.start_date,
           deadline = excluded.deadline, notes = excluded.notes, updated_at = excluded.updated_at`,
      )
      .run(jobId, o.base, o.bonus, o.equityPerYear, o.signOn, o.relocation, o.ptoDays, o.startDate, o.deadline, o.notes, now);
  }

  offer(jobId: number): Offer | undefined {
    const r = this.db.prepare("select * from offers where job_id = ?").get(jobId) as Row | undefined;
    return r ? offerRow(r) : undefined;
  }

  saveStatedPay(jobId: number, p: { low: number; high: number | null }, now = new Date().toISOString()): void {
    this.db
      .prepare("insert into stated_pay (job_id, low, high, at) values (?, ?, ?, ?) on conflict (job_id) do update set low = excluded.low, high = excluded.high, at = excluded.at")
      .run(jobId, p.low, p.high, now);
  }

  statedPay(jobId: number): StatedPay | undefined {
    const r = this.db.prepare("select * from stated_pay where job_id = ?").get(jobId) as Row | undefined;
    return r ? { low: Number(r.low), high: r.high === null ? null : Number(r.high), at: String(r.at) } : undefined;
  }

  saveJobForm(jobId: number, form: JobForm, now = new Date().toISOString()): void {
    this.db
      .prepare("insert into job_forms (job_id, form, read_at) values (?, ?, ?) on conflict (job_id) do update set form = excluded.form, read_at = excluded.read_at")
      .run(jobId, JSON.stringify(form), now);
  }

  jobForm(jobId: number): { form: JobForm; readAt: string } | undefined {
    const r = this.db.prepare("select * from job_forms where job_id = ?").get(jobId) as Row | undefined;
    return r ? { form: parseJson<JobForm>(r.form, { fields: [], voluntary: 0 }), readAt: String(r.read_at) } : undefined;
  }

  removeStatedPay(jobId: number): boolean {
    return Number(this.db.prepare("delete from stated_pay where job_id = ?").run(jobId).changes) === 1;
  }

  /** Keeps what they told you about a job; null clears it. */
  saveSaid(jobId: number, v: SaidInput | null, now = new Date().toISOString()): void {
    if (!v) {
      this.db.prepare("delete from employer_said where job_id = ?").run(jobId);
      return;
    }
    this.db
      .prepare(
        `insert or replace into employer_said (job_id, name, contact, pay_low, pay_high, sponsorship, office_days, hear_by, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(jobId, v.name, v.contact, v.payLow, v.payHigh, v.sponsorship, v.officeDays, v.hearBy, now);
  }

  said(jobId: number): EmployerSaid | undefined {
    const r = this.db.prepare("select * from employer_said where job_id = ?").get(jobId) as Row | undefined;
    if (!r) return undefined;
    const num = (x: unknown) => (x === null || x === undefined ? null : Number(x));
    return {
      name: String(r.name),
      contact: String(r.contact),
      payLow: num(r.pay_low),
      payHigh: num(r.pay_high),
      sponsorship: (r.sponsorship as SponsorAnswer | null) ?? null,
      officeDays: num(r.office_days),
      hearBy: (r.hear_by as string | null) ?? null,
      updatedAt: String(r.updated_at),
    };
  }

  /** Titles of this employer's other roles (or its alias's) you were told are not sponsored. */
  sponsorRefusals(job: JobRecord, aliases?: Record<string, string>): string[] {
    const alias = aliasFor(job.company, aliases);
    const keys = new Set([employerKey(job.company), ...(alias ? [employerKey(alias)] : [])].filter((k) => k.length >= 2));
    const rows = this.db
      .prepare("select j.title, j.company from employer_said s join jobs j on j.id = s.job_id where s.sponsorship = 'no' and j.id != ? and j.dedupe_key != ? order by s.updated_at desc")
      .all(job.id, job.dedupeKey) as Row[];
    return rows.filter((r) => keys.has(employerKey(String(r.company)))).map((r) => String(r.title));
  }

  removeOffer(jobId: number): boolean {
    return Number(this.db.prepare("delete from offers where job_id = ?").run(jobId).changes) === 1;
  }

  /** Every offer with its job and stage, best usual-year pay first. */
  offers(): OfferRow[] {
    const rows = this.db
      .prepare(
        `select o.*, j.title, j.company, a.stage from offers o join jobs j on j.id = o.job_id left join applications a on a.job_id = o.job_id
         order by o.base + o.bonus + o.equity_per_year desc, o.job_id`,
      )
      .all() as Row[];
    return rows.map((r) => ({ ...offerRow(r), title: String(r.title), company: String(r.company), stage: (s(r.stage) as Stage | null) ?? null }));
  }

  /** Every interview with its job. A round still ahead (local time) on an application that ended reads as cancelled. */
  allInterviews(now = localStamp(new Date())): UpcomingInterview[] {
    const rows = this.db
      .prepare(
        `select i.*, j.title, j.company, i.outcome is null and i.at > ? and coalesce(a.stage, '') in ${ENDED} as off
         from interviews i join jobs j on j.id = i.job_id left join applications a on a.job_id = i.job_id order by i.at`,
      )
      .all(now) as Row[];
    return rows.map((r) => ({ ...interviewRow(r), ...(r.off ? { outcome: "cancelled" as const } : {}), title: String(r.title), company: String(r.company) }));
  }

  /** Contacts per normalised company name. */
  contactCounts(): Map<string, number> {
    const rows = this.db.prepare("select company_key, count(*) as n from contacts group by company_key").all() as Row[];
    return new Map(rows.map((r) => [String(r.company_key), Number(r.n)]));
  }

  /** Contacts per employer, with one of the names they were imported under. */
  contactEmployers(): { company: string; count: number }[] {
    const rows = this.db.prepare("select min(company) as company, count(*) as n from contacts group by company_key").all() as Row[];
    return rows.map((r) => ({ company: String(r.company), count: Number(r.n) }));
  }

  /** Company names of every job, open or closed, that came from the given listings. */
  companiesFrom(listingKeys: string[]): string[] {
    if (!listingKeys.length) return [];
    const rows = this.db.prepare(`select distinct company from jobs where listing_key in (${listingKeys.map(() => "?").join(", ")})`).all(...listingKeys) as Row[];
    return rows.map((r) => String(r.company));
  }

  /** Stored requirement reads of jobs that were not dismissed, newest job first. */
  requirementReads(): { jobId: number; title: string; company: string; dedupeKey: string; output: unknown }[] {
    const rows = this.db
      .prepare(
        `select j.id, j.title, j.company, j.dedupe_key, o.output from ai_outputs o join jobs j on j.id = o.job_id
         left join applications a on a.job_id = j.id where o.kind = 'requirements' and coalesce(a.stage, '') != 'dismissed' order by j.id desc`,
      )
      .all() as Row[];
    return rows.map((r) => ({
      jobId: Number(r.id),
      title: String(r.title),
      company: String(r.company),
      dedupeKey: String(r.dedupe_key),
      output: parseJson<unknown>(r.output, null),
    }));
  }

  /** Stored prep briefs of jobs still going, newest job first. */
  prepBriefs(): { jobId: number; company: string; output: unknown }[] {
    const rows = this.db
      .prepare(
        `select j.id, j.company, o.output from ai_outputs o join jobs j on j.id = o.job_id
         left join applications a on a.job_id = j.id where o.kind = 'prep' and coalesce(a.stage, '') not in ('dismissed', 'rejected', 'withdrawn', 'ghosted') order by j.id desc`,
      )
      .all() as Row[];
    return rows.map((r) => ({ jobId: Number(r.id), company: String(r.company), output: parseJson<unknown>(r.output, null) }));
  }

  contactTotal(): number {
    return Number((this.db.prepare("select count(*) as n from contacts").get() as Row).n);
  }

  /** Removes every imported contact; returns how many were removed. */
  removeContacts(): number {
    return Number(this.db.prepare("delete from contacts").run().changes);
  }

  /** Jobs first seen after a time, best first; used for "new since your last visit" and alerts. */
  newSince(since: string, minScore = 0): JobRecord[] {
    return (
      this.db
        .prepare(
          `select j.*, a.stage as stage from jobs j left join applications a on a.job_id = j.id
           where j.first_seen > ? and j.closed_at is null and j.duplicate_of is null and j.source != 'import' and coalesce(j.score, 0) >= ?
           order by j.score desc`,
        )
        .all(since, minScore) as Row[]
    ).map(toRecord);
  }

  // ---------- Queries ----------

  /** Changes whenever a job does, here, or anything in the database from another program. */
  private jobsStamp(): string {
    return `${this.jobWrites}:${(this.db.prepare("select data_version as v from pragma_data_version").get() as Row).v}`;
  }

  /**
   * Every open job, best first. Reading them all takes about a second, so the list is kept while pages
   * use it, never past a change to a job; stages change far more often and are read again each time.
   */
  private openJobs(): JobRecord[] {
    const stamp = this.jobsStamp();
    if (this.open?.stamp !== stamp) {
      const jobs = (this.db.prepare(`select j.* from jobs j where ${OPEN_JOBS}`).all() as Row[]).sort(byFitThenDate).map(toRecord);
      clearTimeout(this.open?.timer);
      this.open = { stamp, jobs, timer: setTimeout(() => (this.open = undefined), OPEN_KEPT_MS).unref() };
    }
    this.open.timer.refresh();
    const stages = new Map((this.db.prepare("select job_id, stage from applications").all() as Row[]).map((r) => [Number(r.job_id), String(r.stage) as Stage]));
    return this.open.jobs.map((j) => (stages.has(j.id) ? { ...j, stage: stages.get(j.id)! } : j));
  }

  listJobs(q: JobQuery = {}): JobRecord[] {
    const { minScore: least, stages, company } = q;
    // A few jobs are quicker to look up than the whole list is to read.
    const few = least !== undefined || company !== undefined || (!!stages?.length && !stages.includes("new"));
    if (!q.includeInactive && !q.text?.trim() && q.limit === undefined && (!few || this.open?.stamp === this.jobsStamp())) {
      const key = company === undefined ? undefined : companyKey(company);
      return this.openJobs().filter(
        (j) => (!stages?.length || stages.includes(j.stage ?? "new")) && (least === undefined || !j.score || !!j.stage || j.score.total >= least) && (key === undefined || companyKey(j.company) === key),
      );
    }
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (!q.includeInactive) where.push(OPEN_JOBS);
    if (q.stages?.length) {
      const named = q.stages.filter((st) => st !== "new");
      const parts: string[] = [];
      if (q.stages.includes("new")) parts.push("a.stage is null");
      if (named.length) {
        parts.push(`a.stage in (${named.map(() => "?").join(",")})`);
        params.push(...named);
      }
      where.push(`(${parts.join(" or ")})`);
    }
    if (company !== undefined) {
      const names = (this.db.prepare("select distinct company from jobs").all() as Row[]).map((r) => String(r.company)).filter((c) => companyKey(c) === companyKey(company));
      where.push("j.company in (select value from json_each(?))");
      params.push(JSON.stringify(names));
    }
    if (least !== undefined) {
      where.push("j.id in (select id from jobs where score >= ? union select id from jobs where score is null union select job_id from applications)");
      params.push(least);
    }
    if (q.text?.trim()) {
      for (const word of q.text.trim().split(/\s+/)) {
        where.push("(j.title like ? or j.company like ? or j.location_text like ?)");
        const like = `%${word}%`;
        params.push(like, like, like);
      }
    }
    const sql = `select j.*, a.stage as stage from jobs j left join applications a on a.job_id = j.id
      ${where.length ? `where ${where.join(" and ")}` : ""}`;
    // Sorted here: ordering in SQL copies every description through SQLite's sorter.
    const rows = (this.db.prepare(sql).all(...params) as Row[]).sort(byFitThenDate);
    return (q.limit === undefined ? rows : rows.slice(0, Math.max(1, q.limit))).map(toRecord);
  }

  /** Every job with a stage, open or not, newest change first: what the people pages show and change. */
  trackedJobs(): TrackedJob[] {
    const rows = this.db.prepare("select a.job_id, a.stage, a.updated_at, a.applied_at, j.title, j.company, j.location_text, j.url from applications a join jobs j on j.id = a.job_id order by a.updated_at desc").all() as Row[];
    return rows.map((r) => ({
      id: Number(r.job_id),
      stage: String(r.stage) as Stage,
      on: localDay(new Date(String(r.updated_at))),
      ...(r.applied_at ? { appliedOn: localDay(new Date(String(r.applied_at))) } : {}),
      title: String(r.title),
      company: String(r.company),
      location: String(r.location_text ?? ""),
      url: String(r.url ?? ""),
    }));
  }

  /** A job by its source and the ATS's own id; a merged duplicate resolves to the copy it points at. */
  jobByExternal(source: string, externalId: string): JobRecord | undefined {
    const r = this.db.prepare("select id, duplicate_of from jobs where source = ? and lower(external_id) = lower(?)").get(source, externalId) as Row | undefined;
    if (!r) return undefined;
    return this.getJob(Number(r.duplicate_of ?? r.id)) ?? this.getJob(Number(r.id));
  }

  getJob(id: number): JobRecord | undefined {
    const r = this.db.prepare("select j.*, a.stage as stage from jobs j left join applications a on a.job_id = j.id where j.id = ?").get(id) as Row | undefined;
    return r ? toRecord(r) : undefined;
  }

  /** Other postings of this opening: its copies, and earlier ones that closed. An open posting that is no copy is another opening. */
  relatedJobs(job: JobRecord): JobRecord[] {
    const shown = job.duplicateOf ?? job.id;
    // Three lookups by index; joined by "or" they would read every stored job.
    return (
      this.db
        .prepare(
          `select j.*, null as stage from jobs j where j.id != ? and j.id in (
             select id from jobs where id = ?
             union select id from jobs where duplicate_of = ? and closed_at is null
             union select id from jobs where dedupe_key = ? and (closed_at is not null or source = 'import' or ?))
           order by j.first_seen`,
        )
        .all(job.id, shown, shown, job.dedupeKey, job.source === "import" ? 1 : 0) as Row[]
    ).map(toRecord);
  }

  /** Other applications at the same employer (or its alias), excluding this job and its duplicates. */
  companyApplications(job: JobRecord, aliases?: Record<string, string>): CompanyApplication[] {
    const alias = aliasFor(job.company, aliases);
    const keys = new Set([employerKey(job.company), ...(alias ? [employerKey(alias)] : [])].filter((k) => k.length >= 2));
    if (!keys.size) return [];
    const rows = this.db
      .prepare(
        `select j.id, j.title, j.company, j.closed_at, a.stage, a.applied_at,
           (select max(e.at) from stage_events e where e.job_id = j.id and e.stage = 'rejected') as rejected_at
         from applications a cross join jobs j on j.id = a.job_id
         where j.id != ? and j.dedupe_key != ? and a.stage not in ('dismissed', 'saved')`,
      )
      .all(job.id, job.dedupeKey) as Row[];
    const reasons = this.rejections();
    return rows
      .filter((r) => keys.has(employerKey(String(r.company))))
      .map((r) => ({
        rejection: reasons.get(Number(r.id)),
        jobId: Number(r.id),
        title: String(r.title),
        stage: String(r.stage) as Stage,
        appliedAt: (r.applied_at as string | null) ?? null,
        rejectedAt: (r.rejected_at as string | null) ?? null,
        closed: r.closed_at !== null && r.closed_at !== undefined,
      }));
  }

  /** Every stored job at the employer named by these keys, closed ones included, with its application dates. */
  employerJobs(keys: ReadonlySet<string>): EmployerJob[] {
    const names = (this.db.prepare("select distinct company from jobs").all() as Row[]).map((r) => String(r.company)).filter((c) => keys.has(employerKey(c)));
    if (!names.length) return [];
    const rows = this.db
      .prepare(
        `select j.*, a.stage as stage, a.applied_at as applied_at,
           (select max(e.at) from stage_events e where e.job_id = j.id and e.stage = 'rejected') as rejected_at
         from jobs j left join applications a on a.job_id = j.id where j.company in (${names.map(() => "?").join(", ")})`,
      )
      .all(...names) as Row[];
    const reasons = this.rejections();
    return rows.map((r) => ({ job: toRecord(r), appliedAt: (r.applied_at as string | null) ?? null, rejectedAt: (r.rejected_at as string | null) ?? null, rejection: reasons.get(Number(r.id)) }));
  }

  /** When each listing was first read: the earliest first-seen time among its jobs. */
  listingSince(): Map<string, string> {
    const rows = this.db.prepare("select listing_key, min(first_seen) as since from jobs where listing_key is not null group by listing_key").all() as Row[];
    return new Map(rows.map((r) => [String(r.listing_key), String(r.since)]));
  }

  /** Tracked applications (not saved or dismissed) as employer key and dedupe key, for the inbox marker. */
  appliedEmployers(): { key: string; dedupeKey: string }[] {
    const rows = this.db
      .prepare("select j.company, j.dedupe_key from applications a cross join jobs j on j.id = a.job_id where a.stage not in ('dismissed', 'saved')")
      .all() as Row[];
    return rows.map((r) => ({ key: employerKey(String(r.company)), dedupeKey: String(r.dedupe_key) }));
  }

  /** Open postings merged into another copy. */
  duplicateCount(): number {
    return Number((this.db.prepare("select count(*) as n from jobs where duplicate_of is not null and closed_at is null and source != 'import'").get() as Row).n);
  }

  /** Open jobs that have not been scored yet. */
  unscoredIds(): number[] {
    return (this.db.prepare(`select j.id from jobs j where ${OPEN_JOBS} and j.score is null`).all() as Row[]).map((r) => Number(r.id));
  }

  counts(): { open: number; closed: number; duplicates: number; companies: number; newToday: number } {
    const r = this.db
      .prepare(
        `select
          sum(case when closed_at is null and duplicate_of is null then 1 else 0 end) as open,
          sum(case when closed_at is not null then 1 else 0 end) as closed,
          sum(case when closed_at is null and duplicate_of is not null then 1 else 0 end) as duplicates,
          count(distinct case when closed_at is null then lower(company) end) as companies,
          sum(case when closed_at is null and duplicate_of is null and first_seen >= ? then 1 else 0 end) as newToday
         from jobs where source != 'import'`,
      )
      .get(new Date(Date.now() - 86_400_000).toISOString()) as Row;
    return {
      open: Number(r.open ?? 0),
      closed: Number(r.closed ?? 0),
      duplicates: Number(r.duplicates ?? 0),
      companies: Number(r.companies ?? 0),
      newToday: Number(r.newToday ?? 0),
    };
  }

  // ---------- Pipeline ----------

  /**
   * Moves a job to a stage. `followUpDays` sets a follow-up date that many days (or the next working day) after moving to
   * "applied" when the application has none in the future yet.
   */
  setStage(jobId: number, stage: Stage | "new", note?: string, now = new Date().toISOString(), opts: { followUpDays?: number } = {}): void {
    this.tx(() => {
      const was = this.application(jobId)?.stage;
      if (stage === "new") {
        this.db.prepare("delete from applications where job_id = ?").run(jobId);
      } else {
        this.db
          .prepare(
            `insert into applications (job_id, stage, updated_at, applied_at) values (?, ?, ?, ?)
             on conflict (job_id) do update set stage = excluded.stage, updated_at = excluded.updated_at,
               applied_at = coalesce(applications.applied_at, excluded.applied_at)`,
          )
          .run(jobId, stage, now, stage === "applied" ? now : null);
      }
      this.db.prepare("insert into stage_events (job_id, stage, at, note) values (?, ?, ?, ?)").run(jobId, stage, now, note ?? null);
      // News answers the check-in planned before it: one already due, or any once the employer replied.
      if (was && was !== stage)
        this.db.prepare("update applications set next_action_at = null where job_id = ? and (? = 'applied' or next_action_at <= ?)").run(jobId, was, dayOf(now));
      // A reason belongs to a rejection; moving on from that stage (usually a mistake) drops it.
      if (stage !== "rejected") this.db.prepare("delete from rejections where job_id = ?").run(jobId);
      if (stage !== "new" && KEEP_STAGES.includes(stage)) this.keepPosting(jobId, now);
      // Back to before applying (a mistake, or a fresh start): the next send takes a new copy.
      if (stage === "new" || stage === "saved" || stage === "applying") this.db.prepare("delete from posting_snapshots where job_id = ?").run(jobId);
      if (stage === "applied" && opts.followUpDays && opts.followUpDays > 0) {
        const today = dayOf(now);
        const due = nextWorkday(addDays(today, opts.followUpDays));
        this.db
          .prepare("update applications set next_action_at = ? where job_id = ? and (next_action_at is null or next_action_at <= ?)")
          .run(due, jobId, today);
      }
    });
  }

  // ---------- Taking a move back ----------

  /** Everything a one-click move can change for a job, as text: compared to refuse a stale undo and read to restore. */
  moveCheckpoint(jobId: number): string {
    const row = (table: (typeof MOVE_TABLES)[number]) => this.db.prepare(`select * from ${table} where job_id = ?`).get(jobId) ?? null;
    const last = this.db.prepare("select max(id) as id from stage_events where job_id = ?").get(jobId) as Row;
    return JSON.stringify({ rows: MOVE_TABLES.map(row), lastEvent: Number(last.id ?? 0) });
  }

  /** Puts a job back to `before`, only while it still is exactly as `after` left it. */
  restoreCheckpoint(jobId: number, before: string, after: string): boolean {
    if (this.moveCheckpoint(jobId) !== after) return false;
    const { rows, lastEvent } = JSON.parse(before) as { rows: (Record<string, string | number | null> | null)[]; lastEvent: number };
    this.tx(() => {
      this.db.prepare("delete from stage_events where job_id = ? and id > ?").run(jobId, lastEvent);
      MOVE_TABLES.forEach((table, i) => {
        this.db.prepare(`delete from ${table} where job_id = ?`).run(jobId);
        const kept = rows[i];
        if (!kept) return;
        const columns = Object.keys(kept);
        this.db.prepare(`insert into ${table} (${columns.join(", ")}) values (${columns.map(() => "?").join(", ")})`).run(...Object.values(kept));
      });
    });
    return true;
  }

  // ---------- Why applications ended ----------

  saveRejection(jobId: number, r: Rejection, now = new Date().toISOString()): void {
    this.db
      .prepare(
        `insert into rejections (job_id, reason, quote, updated_at) values (?, ?, ?, ?)
         on conflict (job_id) do update set reason = excluded.reason, quote = excluded.quote, updated_at = excluded.updated_at`,
      )
      .run(jobId, r.reason, r.quote, now);
  }

  rejections(): Map<number, Rejection> {
    const rows = this.db.prepare("select job_id, reason, quote from rejections").all() as Row[];
    return new Map(rows.map((r) => [Number(r.job_id), { reason: String(r.reason) as RejectionReason, quote: String(r.quote) }]));
  }

  // ---------- Posting as applied ----------

  /** Keeps the posting text as it is now, unless a copy is already kept or there is no text. */
  private keepPosting(jobId: number, now: string): void {
    this.db
      .prepare(
        `insert or ignore into posting_snapshots (job_id, taken_at, title, location_text, description, source_workplace, source_salary)
         select id, ?, title, location_text, description, source_workplace, source_salary from jobs where id = ? and description != ''`,
      )
      .run(now, jobId);
  }

  postingSnapshot(jobId: number): PostingSnapshot | undefined {
    const r = this.db.prepare("select * from posting_snapshots where job_id = ?").get(jobId) as Row | undefined;
    if (!r) return undefined;
    return {
      takenAt: String(r.taken_at),
      title: String(r.title),
      locationText: String(r.location_text),
      description: String(r.description),
      workplace: (s(r.source_workplace) as Workplace | null) ?? undefined,
      salary: parseJson<Salary | undefined>(r.source_salary, undefined),
      seen: s(r.seen),
    };
  }

  markPostingSeen(jobId: number, signature: string): boolean {
    return Number(this.db.prepare("update posting_snapshots set seen = ? where job_id = ?").run(signature, jobId).changes) > 0;
  }

  /** The newest open listing that replaced a closed job. */
  repostOf(jobId: number): Repost | undefined {
    const r = this.db.prepare("select id, first_seen from jobs where repost_of = ? and closed_at is null order by id desc limit 1").get(jobId) as Row | undefined;
    return r ? { jobId: Number(r.id), firstSeen: String(r.first_seen) } : undefined;
  }

  /** Live applications with a kept posting, for spotting edits. */
  keptPostings(): { job: JobRecord; snapshot: PostingSnapshot; repost: Repost | undefined }[] {
    return this.listJobs({ includeInactive: true, stages: [...WATCH_STAGES] }).flatMap((job) => {
      const snapshot = this.postingSnapshot(job.id);
      return snapshot ? [{ job, snapshot, repost: this.repostOf(job.id) }] : [];
    });
  }

  /**
   * Records that the user chased an application and hides it until `nextDays` from now. The stage
   * and its last-change time stay, so the employer's silence keeps counting. One record per day;
   * false when the job is not at a stage worth chasing.
   */
  recordFollowUp(jobId: number, nextDays: number, now = new Date().toISOString()): boolean {
    const app = this.application(jobId);
    if (!app || !canFollowUp(app.stage)) return false;
    this.tx(() => {
      const last = this.db.prepare("select max(at) as at from stage_events where job_id = ? and note = ?").get(jobId, FOLLOW_UP_NOTE) as Row;
      if (!last.at || dayOf(String(last.at)) !== dayOf(now)) this.db.prepare("insert into stage_events (job_id, stage, at, note) values (?, ?, ?, ?)").run(jobId, app.stage, now, FOLLOW_UP_NOTE);
      this.updateApplication(jobId, { nextActionAt: nextWorkday(addDays(dayOf(now), nextDays)) });
    });
    return true;
  }

  /** Sets the follow-up date `days` from now; false when the job has no application. */
  snooze(jobId: number, days: number, now = new Date().toISOString()): boolean {
    const due = addDays(dayOf(now), days);
    return Number(this.db.prepare("update applications set next_action_at = ? where job_id = ?").run(due, jobId).changes) > 0;
  }

  /** Every application with its job facts and stage timeline, for analytics. */
  applicationHistories(): AppHistory[] {
    const rows = this.db
      .prepare(
        `select a.*, j.title, j.company, j.source, j.posted_at, j.score, j.visa, j.score_detail, s.name as contact_name, s.hear_by,
           case when a.stage = 'applied' then j.description end as applied_to,
           (select max(i.at) from interviews i where i.job_id = a.job_id and i.outcome is null) as round
         from applications a join jobs j on j.id = a.job_id left join employer_said s on s.job_id = a.job_id where a.stage != 'dismissed'`,
      )
      .all() as Row[];
    const events = new Map<number, AppHistory["events"]>();
    for (const e of this.db.prepare("select job_id, stage, at, note from stage_events order by at, id").all() as Row[]) {
      const id = Number(e.job_id);
      events.set(id, [...(events.get(id) ?? []), { stage: String(e.stage), at: String(e.at), note: s(e.note) }]);
    }
    const versions = new Map<number, string>();
    for (const v of this.db.prepare("select job_id, version from sent_materials where version is not null order by created_at desc, id desc").all() as Row[]) {
      versions.set(Number(v.job_id), String(v.version));
    }
    return rows.map((r) => {
      const { sponsor: sp, filings } = parseJson<ScoreResult | null>(r.score_detail, null) ?? {};
      return {
        jobId: Number(r.job_id),
        title: String(r.title),
        company: String(r.company),
        source: String(r.source),
        score: r.score === null ? null : Number(r.score),
        visa: parseJson<{ status: AppHistory["visa"] }>(r.visa, { status: "unknown" }).status,
        sponsorInitial: sp || filings ? (sp?.initial ?? 0) + (filings?.hires ?? 0) : null,
        stage: String(r.stage) as Stage,
        appliedAt: s(r.applied_at),
        updatedAt: String(r.updated_at),
        nextActionAt: s(r.next_action_at),
        round: s(r.round),
        events: events.get(Number(r.job_id)) ?? [],
        hearBy: s(r.hear_by),
        replyWithin: r.applied_to ? replyPromise(String(r.applied_to)) : undefined,
        contactName: s(r.contact_name) || undefined,
        listedAt: r.source === "import" ? null : s(r.posted_at),
        resumeVersion: versions.get(Number(r.job_id)) ?? null,
      };
    });
  }

  /** A line on the timeline at the current stage; the stage and its last change stay as they are. */
  addNote(jobId: number, note: string, now = new Date().toISOString()): boolean {
    const app = this.application(jobId);
    if (!app) return false;
    this.db.prepare("insert into stage_events (job_id, stage, at, note) values (?, ?, ?, ?)").run(jobId, app.stage, now, note);
    return true;
  }

  /** Applications with a follow-up date, soonest first, excluding finished ones. */
  followUps(): FollowUp[] {
    const rows = this.db
      .prepare(
        `select a.job_id, a.stage, a.next_action_at, j.title, j.company, coalesce(j.apply_url, j.url) as url
         from applications a join jobs j on j.id = a.job_id
         where a.next_action_at is not null and a.stage not in ${ENDED}
         order by a.next_action_at`,
      )
      .all() as Row[];
    return rows.map((r) => ({
      jobId: Number(r.job_id),
      title: String(r.title),
      company: String(r.company),
      stage: String(r.stage),
      date: String(r.next_action_at).slice(0, 10),
      url: String(r.url ?? ""),
    }));
  }

  application(jobId: number): { stage: Stage; updatedAt: string; appliedAt: string | null; nextActionAt: string | null; notes: string } | undefined {
    const r = this.db.prepare("select * from applications where job_id = ?").get(jobId) as Row | undefined;
    if (!r) return undefined;
    return {
      stage: String(r.stage) as Stage,
      updatedAt: String(r.updated_at),
      appliedAt: s(r.applied_at),
      nextActionAt: s(r.next_action_at),
      notes: String(r.notes ?? ""),
    };
  }

  updateApplication(jobId: number, fields: { notes?: string; nextActionAt?: string | null }): void {
    if (!this.application(jobId)) this.setStage(jobId, "saved");
    if (fields.notes !== undefined) this.db.prepare("update applications set notes = ? where job_id = ?").run(fields.notes, jobId);
    if (fields.nextActionAt !== undefined) this.db.prepare("update applications set next_action_at = ? where job_id = ?").run(fields.nextActionAt, jobId);
  }

  stageEvents(jobId: number): { stage: string; at: string; note: string | null }[] {
    return (this.db.prepare("select stage, at, note from stage_events where job_id = ? order by at, id").all(jobId) as Row[]).map((r) => ({
      stage: String(r.stage),
      at: String(r.at),
      note: s(r.note),
    }));
  }

  // ---------- Saved searches ----------

  listSearches(): SavedSearch[] {
    return (this.db.prepare("select * from searches order by name").all() as Row[]).map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      enabled: Number(r.enabled) === 1,
      spec: withDefaults(parseJson<Partial<SearchSpec>>(r.spec, {})),
    }));
  }

  getSearch(id: number): SavedSearch | undefined {
    return this.listSearches().find((x) => x.id === id);
  }

  saveSearch(input: { id?: number | undefined; name: string; enabled: boolean; spec: SearchSpec }): number {
    // A given id is kept, so a deleted search can come back as it was.
    const res = this.db
      .prepare("insert into searches (id, name, enabled, spec, created_at) values (?, ?, ?, ?, ?) on conflict (id) do update set name = excluded.name, enabled = excluded.enabled, spec = excluded.spec")
      .run(input.id ?? null, input.name, input.enabled ? 1 : 0, JSON.stringify(input.spec), new Date().toISOString());
    return input.id ?? Number(res.lastInsertRowid);
  }

  deleteSearch(id: number): void {
    this.db.prepare("delete from searches where id = ?").run(id);
  }

  // ---------- Fetch log ----------

  /** Services that asked for a pause, those whose pause has ended included. */
  pauses(): Pauses {
    return readPauses(this.meta("pauses"));
  }

  /** Leaves a service alone for a while after it refused a request for asking too often. */
  pauseService(service: string, askedMs?: number, now = Date.now()): Pause {
    const all = this.pauses();
    const pause = nextPause(all[service], askedMs, now);
    this.setMeta("pauses", JSON.stringify({ ...all, [service]: pause }));
    return pause;
  }

  /** The service answers again, so the next refusal starts from the shortest pause. */
  endPause(service: string): void {
    const { [service]: ended, ...rest } = this.pauses();
    if (ended) this.setMeta("pauses", JSON.stringify(rest));
  }

  startRun(listingKey: string, now = new Date().toISOString()): number {
    return Number(this.db.prepare("insert into fetch_runs (listing_key, started_at) values (?, ?)").run(listingKey, now).lastInsertRowid);
  }

  finishRun(id: number, outcome: { ok: boolean; stats?: UpsertStats; error?: string }): void {
    this.db
      .prepare("update fetch_runs set finished_at = ?, ok = ?, seen = ?, added = ?, closed = ?, error = ? where id = ?")
      .run(new Date().toISOString(), outcome.ok ? 1 : 0, outcome.stats?.seen ?? null, outcome.stats?.added ?? null, outcome.stats?.closed ?? null, outcome.error ?? null, id);
  }

  /** Latest run for exactly this listing key, or for any key when the key is "". */
  lastRun(listingKey: string, onlyOk = false): FetchRun | undefined {
    const where = [listingKey ? "listing_key = ?" : "1 = 1", onlyOk ? "ok = 1" : "1 = 1"].join(" and ");
    const stmt = this.db.prepare(`select * from fetch_runs where ${where} order by started_at desc, id desc limit 1`);
    const r = (listingKey ? stmt.get(listingKey) : stmt.get()) as Row | undefined;
    if (!r) return undefined;
    return {
      listingKey: String(r.listing_key),
      startedAt: String(r.started_at),
      finishedAt: s(r.finished_at),
      ok: r.ok === null ? null : Number(r.ok) === 1,
      seen: n(r.seen),
      added: n(r.added),
      closed: n(r.closed),
      error: s(r.error),
    };
  }

  /** The unbroken failures, and fetches that listed nothing, at the end of this listing's log. */
  runStreak(listingKey: string): RunStreak {
    const since = (cond: string, reset: string) =>
      this.db
        .prepare(`select count(*) as c, min(started_at) as since from fetch_runs where listing_key = ? and ${cond}
          and id > coalesce((select max(id) from fetch_runs where listing_key = ? and ${reset}), 0)`)
        .get(listingKey, listingKey) as Row;
    const failed = since("ok = 0", "ok = 1");
    const empty = since("ok = 1 and seen = 0", "ok = 1 and seen > 0");
    const failures = Number(failed.c);
    const lastFailed = failures
      ? (this.db.prepare("select error from fetch_runs where listing_key = ? and ok = 0 order by id desc limit 1").get(listingKey) as Row)
      : undefined;
    return {
      failures,
      failingSince: s(failed.since),
      error: lastFailed ? s(lastFailed.error) : null,
      emptyRuns: Number(empty.c),
      emptySince: s(empty.since),
    };
  }

  /** Every fetched job with the listing it came from, for the per-source yield view. */
  listingJobs(): ListingJob[] {
    const rows = this.db
      .prepare(
        `select j.id, j.listing_key, j.duplicate_of, j.first_seen, j.score, instr(j.score_detail, '"abroad":true') as abroad, a.stage
         from jobs j left join applications a on a.job_id = j.id where j.listing_key is not null and j.source != 'import'`,
      )
      .all() as Row[];
    return rows.map((r) => ({
      id: Number(r.id),
      listingKey: String(r.listing_key),
      duplicate: r.duplicate_of !== null,
      firstSeen: String(r.first_seen),
      score: n(r.score),
      abroad: Number(r.abroad ?? 0) > 0,
      stage: s(r.stage) as Stage | null,
    }));
  }

  openCountByListing(): Map<string, number> {
    const rows = this.db.prepare("select listing_key, count(*) as c from jobs where closed_at is null group by listing_key").all() as Row[];
    return new Map(rows.map((r) => [String(r.listing_key), Number(r.c)]));
  }
}
