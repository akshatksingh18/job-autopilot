// Domain types shared by sources, storage, matching and the web UI.

export const ATS_KINDS = ["greenhouse", "lever", "ashby", "smartrecruiters", "recruitee", "workable", "personio"] as const;
export type AtsKind = (typeof ATS_KINDS)[number];

export const FEED_KINDS = ["remotive", "arbeitnow", "hn", "weworkremotely", "moaijobs", "himalayas", "jobfound", "jobicy"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];
/** Names shown to the user; feed terms ask for the source to be named next to its jobs. */
export const FEED_NAMES: Record<FeedKind, string> = {
  remotive: "Remotive",
  arbeitnow: "Arbeitnow",
  hn: "Hacker News hiring thread",
  weworkremotely: "We Work Remotely",
  moaijobs: "MoAIJobs",
  himalayas: "Himalayas",
  jobfound: "Jobfound",
  jobicy: "Jobicy",
};

/** "import" marks an application brought in from a CSV; it is not an open posting. */
export type SourceKind = AtsKind | FeedKind | "import";

export type Workplace = "remote" | "hybrid" | "onsite";

export interface Salary {
  min?: number | undefined;
  max?: number | undefined;
  currency?: string | undefined;
  interval?: "year" | "month" | "hour" | undefined;
  /** "structured" when the source gave fields, "text" when parsed from the description. */
  origin: "structured" | "text";
}

/** One posting as a source adapter returns it, before enrichment and storage. */
export interface RawJob {
  source: SourceKind;
  externalId: string;
  company: string;
  title: string;
  url: string;
  applyUrl?: string | undefined;
  locationText: string;
  workplace?: Workplace | undefined;
  department?: string | undefined;
  employmentType?: string | undefined;
  /** Plain text; adapters convert HTML before returning. */
  descriptionText: string;
  /** ISO 8601 timestamp of first publication when the source gives one. */
  postedAt?: string | undefined;
  salary?: Salary | undefined;
  tags?: string[] | undefined;
}

/** Result of fetching one complete listing (a company board or one feed). */
export interface ListingResult {
  /** Stable key such as "greenhouse:acme" or "remotive"; used to close jobs that disappear. */
  listingKey: string;
  /** True when the listing is the full set of open jobs, so absent jobs can be marked closed. */
  complete: boolean;
  /** For partial listings: untracked jobs that left the feed are closed once they are this many days old. */
  expireDays?: number | undefined;
  /** For partial listings that hold everything posted since this moment: newer untracked jobs that left are closed too. */
  wholeSince?: string | undefined;
  jobs: RawJob[];
  /** The server's tag for this version of the list, to ask next time whether anything changed. */
  etag?: string | undefined;
  /** The server said nothing changed since the tag it was given, so `jobs` is empty. */
  unchanged?: boolean | undefined;
}

export const LEVELS = [
  "intern",
  "entry",
  "mid",
  "senior",
  "staff",
  "principal",
  "manager",
  "director",
  "unknown",
] as const;
export type Level = (typeof LEVELS)[number];

export type VisaStatus =
  | "clearance_required"
  | "citizenship_required"
  | "no_sponsorship"
  | "sponsors"
  | "unknown";

export interface VisaSignal {
  status: VisaStatus;
  /** Short quotes from the posting that produced the status. */
  evidence: string[];
  /** The posting mentions E-Verify (STEM OPT extensions need an E-Verify employer). */
  everify: boolean;
}

export type Country = "US" | "other" | "unknown";

/** Facts derived from a RawJob by deterministic rules. */
export interface Enrichment {
  remote: boolean;
  workplace: Workplace | undefined;
  seniority: Level;
  minYears: number | undefined;
  country: Country;
  visa: VisaSignal;
  salary: Salary | undefined;
}

export interface SkillSpec {
  name: string;
  aliases?: string[] | undefined;
  /** Relative importance, default 1. */
  weight?: number | undefined;
}

/** The user's own targeting profile; stored locally in data/profile.json, never committed. */
/** Details application forms ask for; used only to fill forms on this computer. */
export interface Contact {
  firstName?: string | undefined;
  lastName?: string | undefined;
  preferredName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  /** City, state or country as forms ask for it. */
  location?: string | undefined;
  linkedin?: string | undefined;
  github?: string | undefined;
  website?: string | undefined;
  /** Country of residence. */
  country?: string | undefined;
  school?: string | undefined;
  degree?: string | undefined;
  major?: string | undefined;
  /** Month of the latest or expected degree: "2026-05" or "May 2026". */
  graduationDate?: string | undefined;
  /** Spoken languages, comma separated. */
  languages?: string | undefined;
  currentCompany?: string | undefined;
  currentTitle?: string | undefined;
  /** When they could start: a date (YYYY-MM-DD) or words such as "Two weeks after an offer". */
  startDate?: string | undefined;
  noticePeriod?: string | undefined;
}

export const CONTACT_FIELDS = ["firstName", "lastName", "preferredName", "email", "phone", "location", "linkedin", "github", "website", "country", "school", "degree", "major", "graduationDate", "languages", "currentCompany", "currentTitle", "startDate", "noticePeriod"] as const;

export interface Profile {
  targetTitles: string[];
  skills: SkillSpec[];
  avoidKeywords: string[];
  /** Substrings that make an onsite or hybrid location acceptable, e.g. "New York", "NY". */
  locations: string[];
  remote: "only" | "ok" | "no";
  /** Countries where onsite work is possible; "US" enables the US location detector. */
  countries: string[];
  seniority: Level[];
  yearsExperience?: number | undefined;
  needsSponsorship: boolean;
  /** Prefer employers that mention E-Verify (STEM OPT). */
  prefersEVerify?: boolean | undefined;
  /** Annual minimum in USD. */
  minSalary?: number | undefined;
  /** The latest day you can start work, YYYY-MM-DD. */
  startBy?: string | undefined;
  /** Legally authorised to work in the target country today; undefined leaves the question to the user. */
  authorizedToWork?: boolean | undefined;
  contact?: Contact | undefined;
}

/** What the fit score takes from a Claude requirement read, with coverage already decided. */
export interface RequirementRead {
  must: { item: string; covered: boolean }[];
  nice: { item: string; covered: boolean }[];
  sponsorship: "offered" | "not offered" | "unclear";
  clearance: boolean;
}

export interface ScorePart {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
}

/** An employer's H-1B petition record from the USCIS H-1B Employer Data Hub, for one fiscal year. */
export interface SponsorYear {
  year: number;
  /** First decisions approving new employment (initial petitions, including cap-subject ones). */
  initial: number;
  /** Every other approval (extensions, amendments, people moving from another employer). */
  continuing: number;
  /** Those of `continuing` that brought someone from another employer; null when that year's file does not say. */
  transfers?: number | null | undefined;
  denials: number;
}

/** Sponsorship history matched to a job's company; `name` is the USCIS employer name it matched. */
export interface SponsorHistory {
  name: string;
  state: string | null;
  years: SponsorYear[];
  /** The newest fiscal year loaded for anyone. */
  latest?: number | undefined;
  /** How the company was matched: a configured alias, the exact normalised name, or a name prefix. */
  match?: "alias" | "exact" | "legal" | "prefix" | undefined;
}

/** An employer's certified visa wage filings (LCAs), newest year first. */
export interface FilingHistory {
  /** The name it files under most. */
  name: string;
  /** `hires` counts filings that bring someone in; `placed` those that put them at another company's site. */
  years: { year: number; n: number; hires: number; placed: number }[];
  titles: string[];
  states: string[];
  match?: SponsorHistory["match"];
}

/** Compact copy of the latest filing year kept with a score. */
export interface FilingSnapshot {
  name: string;
  year: number;
  n: number;
  hires: number;
}

/** Compact copy of the sponsor history kept with a score, for lists and filters. */
export interface SponsorSnapshot {
  name: string;
  year: number;
  initial: number;
  continuing: number;
}

export interface ScoreResult {
  total: number;
  parts: ScorePart[];
  flags: string[];
  /** True when a hard blocker applies (for example no sponsorship while the profile needs it). */
  blocked: boolean;
  /** Why the job is a hard mismatch, whether or not the cap lowered the total. */
  mismatch?: string | undefined;
  /** Outside the user's countries. The score is the same as anywhere, but lists and alerts leave the job out until a country is picked. */
  abroad?: true | undefined;
  /** The total without the years cap, when asking for a few more years is all that holds a good match back. */
  stretch?: number | undefined;
  /** Latest H-1B year matched to the company, when employer data is loaded and a match exists. */
  sponsor?: SponsorSnapshot | undefined;
  /** The latest year of visa wage filings matched to the company, when they are loaded and match. */
  filings?: FilingSnapshot | undefined;
  /** The employer's certified LCA wages for similar titles, when LCA data is loaded and matches. */
  pay?: PayBenchmark | undefined;
}

export interface PayBenchmark {
  /** Employer name as filed. */
  employer: string;
  /** Fiscal years the filings come from, newest first. */
  years: number[];
  /** A state code when enough filings are in the posting's state, else "all states". */
  scope: string;
  /** Similar-title filings behind the figures (0 when none match the title). */
  n: number;
  /** All the employer's certified filings in those years. */
  total: number;
  p25: number;
  p50: number;
  p75: number;
  /** Median prevailing wage of the similar filings. */
  pw: number | null;
  /** Most common prevailing-wage level ("I" to "IV"). */
  level: string | null;
  /** Most filed titles among the similar filings (or all filings when none are similar). */
  titles: string[];
  posted?: { lo: number; hi: number } | undefined;
  verdict: "below" | "within" | "above" | "unstated";
}

export interface SearchSpec {
  /** Any of these must appear in the title or description; empty means no filter. */
  keywords: string[];
  /** Any of these must appear in the title; empty means no filter. */
  titleKeywords: string[];
  /** None of these may appear in the title. */
  exclude: string[];
  remoteOnly: boolean;
  maxAgeDays: number | null;
  minScore: number;
  hideBlocked: boolean;
  /** Only jobs whose posting says it sponsors or whose employer has recent H-1B approvals or visa filings for new hires. */
  sponsorEvidence: boolean;
  /** Only jobs whose stated application deadline is close and not past. */
  closingSoon: boolean;
  capExempt: boolean;
  /** Hide jobs that need more days a week at the workplace; null means no filter. */
  maxOfficeDays: number | null;
  /** Hide jobs stating more travel than this share of time (unstated passes); null means no filter. */
  maxTravel: number | null;
  /** Hide jobs that state on-call duty or night, weekend or shift work. */
  hideOnCall: boolean;
  /** Hide jobs whose posted USD pay tops out below this a year (unstated pay passes). */
  minPay: number | null;
  /** Hide jobs the score caps as a hard mismatch. */
  hideMismatch: boolean;
  /** Hide contract, temporary, part-time, internship, unpaid and commission-only jobs (unstated passes). */
  permanentOnly: boolean;
  /** Words as typed in the Jobs filter box, read by the same rules; empty means no filter. */
  plain: string;
  /** A country the job's stated place must be in; empty means any. */
  country: string;
  sources: SourceKind[];
}

export interface SavedSearch {
  id: number;
  name: string;
  enabled: boolean;
  spec: SearchSpec;
}

export const STAGES = [
  "saved",
  "applying",
  "applied",
  "screening",
  "interviewing",
  "offer",
  "accepted",
  "rejected",
  "withdrawn",
  "ghosted",
  "dismissed",
] as const;
export type Stage = (typeof STAGES)[number];

/** Stored job with derived fields, as read back from the database. */
export interface JobRecord {
  id: number;
  source: SourceKind;
  externalId: string;
  listingKey: string | null;
  company: string;
  title: string;
  url: string;
  applyUrl: string | null;
  locationText: string;
  remote: boolean;
  workplace: Workplace | null;
  department: string | null;
  employmentType: string | null;
  description: string;
  postedAt: string | null;
  firstSeen: string;
  lastSeen: string;
  closedAt: string | null;
  salary: Salary | null;
  seniority: Level;
  minYears: number | null;
  country: Country;
  visa: VisaSignal;
  dedupeKey: string;
  duplicateOf: number | null;
  repostOf: number | null;
  repostCount: number;
  score: ScoreResult | null;
  stage: Stage | null;
}
