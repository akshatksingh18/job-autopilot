// Local web UI. Binds to 127.0.0.1 only, checks Host (DNS rebinding) and Origin plus a per-process
// token on every POST, and renders posting text as escaped text, never as HTML.

import { closeout } from "../core/closeout.ts";
import { askedNote, decision, toldNote } from "../core/decision.ts";
import type { AppHistory } from "../core/insights.ts";
import { parsePeopleToday, peopleWeekText, type PeopleToday } from "../core/peopletoday.ts";
import { PEOPLE_BODY_LIMIT, PEOPLE_PATH, PeoplePages, refusal, type PeopleOptions } from "../people.ts";
import { DECIDE_DAYS, newRound, putOffOn, readPutOff, readRound, roundState } from "../core/decide.ts";
import { ANSWER_LIMIT, briefQuestions, comesBack, isRating, newPractised, practiceOrder, practiceQuestions, QUESTION_LIMIT, readAnswer } from "../core/practice.ts";
import { practiceFeedback, readFeedback } from "../ai/practice.ts";
import { decidePage } from "./decide.ts";
import { practiceLink, practicePage } from "./practice.ts";
import { isReferralAsk, parseContactsAny, readContacts, referralAskNote, type ContactRow } from "../core/contacts.ts";
import { copiedElsewhere } from "../core/duplicates.ts";
import { preApplyChecks, SENT, type Check } from "../core/preapply.ts";
import { addDays, dayOf, dayText, localDay, nextWorkday } from "../core/day.ts";
import { jobDeadline } from "../core/deadline.ts";
import { postingChanges } from "../core/snapshot.ts";
import { parseApplications } from "../core/applications.ts";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { backupData, backupName, fullCopies } from "../backup.ts";
import { personalCopies } from "../personalcopy.ts";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import type { Config } from "../config.ts";
import { reusedSentences } from "../ai/wording.ts";
import { dataDir, PROJECT_ROOT, normalizeProfile, paths, saveConfig, saveProfile, saveResume } from "../config.ts";
import { parseResume, resumeFormat, type ResumeDoc } from "../core/resume-doc.ts";
import { buildTailored, latexAvailable, latexCompiler, sourceDirOf, tailoredFile, type LatexCompiler } from "../core/tailor-build.ts";
import { cliRunner, type AiRunner } from "../ai/claude.ts";
import { coverage, KIT_KINDS, kitInputHash, LETTER_LIMIT, nextInterview, ONE_OFF_KINDS, prepExtra, readRequirements, runKit, splitQuestions, type AnswersDraft, type CoverDraft, type KitKind, type Requirements, type TailorDraft } from "../ai/kit.ts";
import type { AtsKind, JobRecord, Profile, SearchSpec, SourceKind, Stage } from "../core/types.ts";
import { ATS_KINDS, CONTACT_FIELDS, FEED_KINDS, FEED_NAMES, LEVELS, STAGES } from "../core/types.ts";
import { DEFAULT_SPEC, inboxSort, matches, blockedLast, sortJobs } from "../core/search.ts";
import { atEnd, splitList } from "../core/text.ts";
import { suggestExclusions } from "../core/tuning.ts";
import { FEED_SOURCES, watchChecker, WATCH_LIMIT } from "../core/watch.ts";
import { muteChecker, setMuted, withoutMuted } from "../core/muted.ts";
import { skillGaps } from "../core/skillgaps.ts";
import type { Store, TopFiler } from "../db/store.ts";
import { REFRESH_RUNNING, REFRESH_STATE, refresh, type RefreshSummary } from "../refresh.ts";
import { boardsWanted, FIND_LIMIT, findBoards, followedNames, followFind, lookUpCompany, openFinds, turnedDown, unfollowedFilers, withClues, worthFollowing } from "../boardfinder.ts";
import { listingKey, refusedText, sourceName, validToken } from "../sources/ats.ts";
import { employerKey } from "../sources/h1b.ts";
import { companyHistory } from "../core/history.ts";
import { parseSaid } from "../core/recruiter.ts";
import { keywordCheck, wordingGaps } from "../core/keywords.ts";
import { newerQuarterLikely, placesStaff } from "../core/filings.ts";
import { downloadH1b, downloadIePermits, downloadLca, downloadUkSponsors, importH1bFiles, importLcaFiles, listH1bFiles, listLcaFiles, type H1bImportResult } from "../employers.ts";
import { payBenchmark } from "../core/pay.ts";
import { fillAnswers, fillContact, heardFrom, jobRefFromUrl, workAuth, type FillPack } from "../core/apply.ts";
import { boardProblem } from "../core/boardhealth.ts";
import { digestDue, digestNotice, digestSince, withoutNews, type Digest } from "../core/digest.ts";
import { desktopNotifier, matchNotice, type Notifier } from "../notify.ts";
import { computeInsights } from "../core/insights.ts";
import { buildReview } from "../core/review.ts";
import { sourceYields, type WatchedSource } from "../core/sourceyield.ts";
import { followUpsIcs, toCsv } from "../core/export.ts";
import { askedBefore, parseQuestions, questionBank, questionKey } from "../core/debrief.ts";
import { MAX_STORIES, storiesForJob, storiesForQuestion, storiesText, storyInput, storyStarters, type Story } from "../core/stories.ts";
import { endings, isRejectionReason, readRejection } from "../core/outcomes.ts";
import { aliasFor } from "../db/store.ts";
import { companyKeys, companyView, postingPattern } from "../core/company.ts";
import { unanswered } from "../core/commonquestions.ts";
import { readForm } from "../core/formread.ts";
import { contactReady, FOUND_NAMES, missingFromProfile } from "../core/resumecontact.ts";
import { fetchJobForm, publishesForm } from "../sources/jobform.ts";
import { cleanQuestions, askedBy, openQuestions, pageKey, SHOWN_LIMIT } from "../core/formquestions.ts";
import { parseOffer, stageAfterOffer, type OfferRow, counterPlan, offerInput } from "../core/offers.ts";
import { parseStatedPay, payAdvice, rangeText } from "../core/salary.ts";
import { CALL_NOTE_LIMIT, CALL_NOTE_PREFIX, callQuestions, findCalls } from "../core/callsheet.ts";
import { MAX_REFEREES, parseReferee, refereeStates } from "../core/referees.ts";
import { availabilityOptions, availabilityText, clashes, freeTimes, inZone, zoneName } from "../core/availability.ts";
import { INTERVIEW_KINDS, INTERVIEW_OUTCOMES, interviewWhen, localStamp, parseInterview, whenLabel, stageAfterScheduling, type Interview, type InterviewInput, type InterviewOutcome } from "../core/interviews.ts";
import { MAIL_STAGES, matchApplications, readMail } from "../core/mail.ts";
import { isZone } from "../core/zones.ts";
import {
  companyPage,
  materialsPage,
  type FormView,
  AI_MODELS,
  SENT_KINDS,
  errorPage,
  importPreviewPage,
  mailPreviewPage,
  STAGE_LABELS,
  referencesPage,
  callPage,
  callsPage,
  searchesPage,
  sourcesPage,
  type SourcesData,
  type SponsorRecord,
} from "./views.ts";
import { inIreland } from "./postingextras.ts";
import { applyOrder } from "../core/applylist.ts";
import { addToQueue, afterRestart, going, readQueue, setState, stopWaiting, type TailorEntry } from "../core/tailorqueue.ts";
import { applyProgress, applyRunPage, type ApplyRunData } from "./applyrun.ts";
import { html } from "./html.ts";
import { pageLinks, withShell, type PageContext } from "./layout.ts";
import { addJobPage, jobPane, jobsPage, LIST_STEP, MOST_SHOWN, type JobsView } from "./jobs.ts";
import { jobPage } from "./job.ts";
import { todayPage } from "./today.ts";
import { guidePage } from "./guide.ts";
import { currentGuide, TICKS, tickInFile } from "../guidefile.ts";
import { searchGuide, ticksOn, withTick } from "../core/guide.ts";
import { backupPage, findPage, peopleSettingsPage, profilePage } from "./settings.ts";
import { parseAside, setAside, type TodayItem } from "../core/todayqueue.ts";
import { applicationRows, digestFrom, openItems, recentDigest, senderName as nameOf } from "../today.ts";
import { askPage, lookedAt, type AskTurn } from "./ask.ts";
import { chatPrompt, chatRunner, type ChatRunner } from "../ai/chat.ts";
import { isChangeTool, madeChanges, makeChange, planChange, undoChange, type Change } from "../ai/changes.ts";
import { goalStreak } from "../core/streak.ts";
import { setupSteps } from "../core/setup.ts";
import type { IePermitsFound } from "../sources/iepermits.ts";
import type { UkSponsorFound } from "../sources/uksponsors.ts";
import { countryCounts, visaRoute } from "../core/countries.ts";
import { LIKELY_FIT, heldBack, likelyFit, reaches } from "../core/fitwords.ts";
import { FEED_MIN_INTERVAL_HOURS, feedDefaults } from "../sources/feeds.ts";
import { pausedNow } from "../core/pauses.ts";
import { checkDue, cutShortNote, missedNote, readRunning, readState } from "../core/refreshstate.ts";
import { countriesOf, COUNTRY_NAMES } from "../core/places.ts";
import { isPassReason, passNote, passReasonOf, passTallies } from "../core/passreasons.ts";
import { applicationsPage, needYou } from "./applications.ts";
import { companiesPage } from "./companies.ts";
import { progressPage } from "./progress.ts";
import { comparePage, COMPARE_MOST } from "./compare.ts";
import { market, titleIdeas } from "../core/market.ts";
import { marketPay } from "../core/marketpay.ts";
import { plainMatcher, readPlain, widerSearches, withoutFilter, type PlainKey } from "../core/plainsearch.ts";
import { onePerRole, otherPlaces, sameRoles } from "../core/roles.ts";
import { otherJobs } from "../core/similar.ts";
import { stillOpen } from "../core/stillopen.ts";
import { askedWords, findAnything } from "../core/find.ts";

/** How far back the weekly goal streak looks. */
const STREAK_WEEKS = 52;
/** Bars on Progress. */
const WEEKS_SHOWN = 12;

/** The one-tap filters on Jobs, each the words it writes into the filter box. */
const QUICK: { key: PlainKey; label: string; words: string }[] = [
  { key: "age", label: "Posted this week", words: "this week" },
  { key: "remote", label: "Remote", words: "remote" },
  { key: "hybrid", label: "Hybrid", words: "hybrid" },
  { key: "payStated", label: "Pay stated", words: "pay stated" },
  { key: "sponsor", label: "Signs of sponsorship", words: "sponsors visas" },
  { key: "stretch", label: "Worth a stretch", words: "worth a stretch" },
];

/** Whether a process with this number runs on this computer. */
function processRuns(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export interface AppState {
  store: Store;
  config: Config;
  profile: Profile;
  /** The resume kept in the app (data/resume.md); used when `config.resume.file` is not set. */
  resume: string;
  /** When false, config and profile edits stay in memory (tests). */
  persist: boolean;
  /** Replaces the Claude Code CLI runner (tests). */
  ai?: AiRunner | undefined;
  /** Replaces the CLI that answers questions (tests). */
  chat?: ChatRunner | undefined;
  /** Replaces the LaTeX compiler for tailored resumes (tests). */
  latex?: LatexCompiler | undefined;
  /** Where tailored resumes are written; defaults to data/tailored. */
  tailoredDir?: string | undefined;
  /** Replaces the desktop notifier (tests). */
  notifier?: Notifier | undefined;
  /** Where this app is served, opened when a notification is clicked. */
  baseUrl?: string | undefined;
  /** Replaces how the people folder's server is started (tests). */
  people?: PeopleOptions | undefined;
}

/** A form that cannot be saved as it was filled in; thrown by its route, before anything is written. */
class Refused extends Error {
  nav: PageContext["nav"];
  constructor(nav: PageContext["nav"], why: string) {
    super(why);
    this.nav = nav;
  }
}

interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  form: URLSearchParams;
  json?: unknown;
}

/** Pages whose address differs from their name in the menu. */
const MENU_NAMES: Record<string, string> = { "/jobs": "/", "/applications": "/pipeline", "/progress": "/insights", "/settings": "/profile", "/job-sources": "/sources" };

const STATIC: Record<string, { type: string; file: string }> = {
  "/static/app.css": { type: "text/css; charset=utf-8", file: "app.css" },
  "/static/shell.css": { type: "text/css; charset=utf-8", file: "shell.css" },
  "/static/menu.js": { type: "text/javascript; charset=utf-8", file: "menu.js" },
  "/static/app.js": { type: "text/javascript; charset=utf-8", file: "app.js" },
};

const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  // Not "no-referrer": under it browsers send `Origin: null` with the app's own form posts.
  "referrer-policy": "same-origin",
  "cache-control": "no-store",
};

/** How long an answer from the people pages is used, how long before asking again when none came, and how long a page waits. */
const PEOPLE_FRESH_MS = 5_000;
const PEOPLE_RETRY_MS = 60_000;
const PEOPLE_WAIT_MS = 1200;

export interface App {
  server: Server;
  csrf: string;
  refreshNow: () => Promise<RefreshSummary | undefined>;
  /** Checks the sources when the last check is `hours` old, or sooner after one without internet. */
  refreshIfDue: (hours: number, now?: number) => Promise<RefreshSummary | undefined>;
  /** Shows the daily digest notification when it is due; returns whether one was shown. */
  digestTick: (now?: Date) => Promise<boolean>;
  /** Carries on with resumes that were waiting to be tailored when the app last stopped. */
  resumeTailoring: () => Promise<void>;
}

/** Where an answer-bank form goes back to: the job page it was on, else the Materials page. */
function backFrom(form: URLSearchParams, fallback: string): string {
  const job = form.get("job") ?? "";
  return /^\d+$/.test(job) ? `/job/${job}#kit` : fallback;
}

/** The boards and feeds a refresh currently fetches. */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function watchedSources(config: Config): WatchedSource[] {
  return [
    ...config.boards.map((b) => ({ key: listingKey(b), name: b.company ?? b.token })),
    ...FEED_KINDS.filter((kind) => config.feeds[kind]?.enabled).map((kind) => ({ key: kind, name: FEED_NAMES[kind] })),
  ];
}

/** A whole number typed into an optional field, held to 0..max; null when left empty. */
function optionalNumber(value: string | null, max: number): number | null {
  const n = Number(value);
  return value?.trim() && Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : null;
}

export function createApp(state: AppState): App {
  const csrf = randomBytes(18).toString("base64url");
  let refreshing: Promise<RefreshSummary> | undefined;
  let flash: string | undefined;
  let refused: string | undefined;
  /** The last one-click change, kept until it is undone or another takes its place. */
  let lastMove: { id: number; back: string; message: string; restore: () => boolean } | undefined;
  let moves = 0;
  /** The chat with Claude, kept only while the app runs. Each suggestion keeps the checked change behind it. */
  let chat: (AskTurn & { changes: Change[] })[] = [];
  let turns = 0;
  let h1bBusy = false;
  /** How often scoring every job was asked for, and whether the last one is still going. */
  let scoringAsked = 0;
  let rescoring = false;
  const kitBusy = new Set<number>();
  const staticCache = new Map<string, string>();

  /** Up to three stories for each job with an interview ahead, by job id. */
  const storiesAhead = (digest: Digest): Map<number, Story[]> => {
    const stories = state.store.stories();
    return new Map(
      digest.interviewsSoon.flatMap((i): [number, Story[]][] => {
        const job = stories.length && i.kind !== "assessment" ? state.store.getJob(i.jobId) : undefined;
        return job ? [[i.jobId, storiesForJob(stories, job, state.profile).matches.slice(0, 3).map((m) => m.story)]] : [];
      }),
    );
  };

  const refreshNow = async (): Promise<RefreshSummary | undefined> => {
    if (refreshing) return refreshing;
    const before = scoringAsked;
    refreshing = refresh(state.store, state.config, state.profile, { log: (l) => console.log(`[refresh] ${l}`), resume: resumeText() });
    try {
      const summary = await refreshing;
      // The profile or resume was changed meanwhile, and the check scored by what it started with.
      if (scoringAsked !== before) rescoreAll();
      flash = `Refresh done: ${summary.added} new (${summary.newMatches.length} scoring ${state.config.alertScore}+), ${summary.closed} closed${summary.failed ? `, ${summary.failed} failed${summary.network * 2 > summary.failed ? " because the internet connection was slow" : ""} (see Job sources)` : ""}.`;
      const notice = state.config.notify ? matchNotice(summary.newMatches, state.baseUrl) : undefined;
      if (notice) await (state.notifier ?? desktopNotifier)(notice).catch((err: Error) => console.log(`[notify] ${err.message}`));
      return summary;
    } catch (err) {
      flash = `Refresh failed: ${(err as Error).message}`;
      return undefined;
    } finally {
      counted = undefined;
      refreshing = undefined;
    }
  };

  const peopleOn = () => !!state.config.people.folder;
  /** The job a question is asked from, when it was asked on a job's page. */
  const jobAsked = (from: string | null) => {
    const id = /^\/job\/(\d{1,12})$/.exec(from ?? "")?.[1];
    return id ? state.store.getJob(Number(id)) : undefined;
  };
  const askBack = (form: URLSearchParams) => {
    const job = jobAsked(form.get("from"));
    return job ? `/ask?from=/job/${job.id}` : "/ask";
  };
  const guideOn = () => state.config.guide.files.length > 0;
  const guideNow = () => currentGuide(state.store, state.config);
  let people: { folder: string; pages: PeoplePages } | undefined;
  const peoplePages = (): PeoplePages | undefined => {
    const folder = state.config.people.folder;
    if (!folder) return undefined;
    if (people?.folder !== folder) people = { folder, pages: new PeoplePages(folder, state.people) };
    return people.pages;
  };
  /** What the people pages last said is due: kept in memory only, since it names people. */
  let peopleNow: { until: number; value: PeopleToday } | undefined;
  let peopleAsk: Promise<void> | undefined;
  /** The contacts last taken over, so an unchanged list isn't written again. */
  let contactsTaken = "";
  /** The people pages' list is the whole list. No answer, or an empty one, changes nothing. */
  const takeContacts = (doc: unknown): void => {
    const text = JSON.stringify((doc as { contacts?: unknown } | undefined)?.contacts ?? null);
    if (text === contactsTaken) return;
    let rows: ContactRow[];
    try {
      rows = readContacts(doc).rows;
    } catch {
      return;
    }
    if (!rows.length) return;
    state.store.importContacts(rows, "exchange", { replace: true });
    contactsTaken = text;
  };
  /** Asks again when the last answer is old, and waits a moment for it; a slow or missing answer never holds a page up. */
  const askPeople = async (): Promise<void> => {
    const pages = peoplePages();
    if (!pages) return void (peopleNow = undefined);
    if (peopleNow && Date.now() < peopleNow.until) return;
    peopleAsk ??= Promise.all([pages.read("api/today"), pages.read("api/contacts")])
      .then(([v, known]) => {
        takeContacts(known);
        peopleNow = { until: Date.now() + (v === undefined ? PEOPLE_RETRY_MS : PEOPLE_FRESH_MS), value: parsePeopleToday(v) };
        counted = undefined;
      })
      .finally(() => (peopleAsk = undefined));
    await Promise.race([peopleAsk, new Promise((r) => setTimeout(r, PEOPLE_WAIT_MS).unref())]);
  };
  /** Applications in each of the last weeks, this week first. */
  const weeksOf = () => buildReview(state.store.applicationHistories(), { goal: state.config.weeklyGoal, weeks: STREAK_WEEKS }).weeks.map((w) => w.applied);
  const asideNow = () => parseAside(state.store.meta("today_aside"));
  const queueFrom = (digest: Digest): TodayItem[] => openItems(state.store, digest, state.profile, peopleNow?.value);
  const todayDigest = (days: number) => recentDigest(state.store, state.config, state.profile, days);
  const seenSince = () => {
    let seenAt = state.store.meta("inbox_seen_at");
    if (!seenAt) state.store.setMeta("inbox_seen_at", (seenAt = new Date().toISOString()));
    return seenAt;
  };
  /** Without titles or skills to score against, every job counts as a likely fit. */
  const anyFits = () => !(state.profile.targetTitles.length || state.profile.skills.length);
  const fitsUser = (j: JobRecord, anywhere = false) => likelyFit(j, anywhere) || anyFits();
  /** The least score `fitsUser` can take. */
  const leastFit = () => (anyFits() ? 0 : LIKELY_FIT);
  /** What a check that failed in large part, or never ended, left out. */
  const checkNote = () => (refreshing ? undefined : cutShortNote(readRunning(state.store.meta(REFRESH_RUNNING)), processRuns)) ?? missedNote(readState(state.store.meta(REFRESH_STATE)));
  const isUnseen = (seenAt: string) => (j: JobRecord) => j.firstSeen > seenAt && !j.stage && !j.score?.blocked;

  /** The numbers beside the menu, recounted after any change and at least once a minute. */
  let counted: { at: number; counts: PageContext["counts"] } | undefined;
  const menuCounts = (): PageContext["counts"] => {
    if (!counted || Date.now() - counted.at > 60_000) {
      const histories = state.store.applicationHistories();
      const queue = queueFrom(todayDigest(1));
      counted = {
        at: Date.now(),
        counts: {
          today: queue.length,
          jobs: onePerRole(withoutMuted(state.store.listJobs({ stages: ["new"], minScore: leastFit() }), state.config).filter(isUnseen(seenSince())).filter((j) => fitsUser(j))).length,
          applications: needYou(applicationRows(state.store, state.config, state.profile, histories), !!currentDecision(histories)).length,
          people: peopleNow?.value.due.length ?? 0,
        },
      };
    }
    return counted.counts;
  };

  /** What the menu needs. A waiting message stays for the next page that can show it. */
  const frame = (nav: PageContext["nav"]): PageContext => ({ csrf, nav, refreshing: !!refreshing, counts: menuCounts(), people: peopleOn(), guide: guideOn(), ask: state.config.ai.enabled });
  const page = (nav: PageContext["nav"]): PageContext => {
    // Undo is offered only beside the message about that very change.
    const ctx: PageContext = { ...frame(nav), flash, refused: refused === flash, undo: lastMove && lastMove.message === flash ? lastMove.id : undefined };
    flash = undefined;
    return ctx;
  };

  const send = (res: ServerResponse, status: number, body: string, type = "text/html; charset=utf-8") => {
    res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type });
    res.end(body);
  };
  const sendJson = (res: ServerResponse, status: number, body: unknown) => send(res, status, JSON.stringify(body), "application/json; charset=utf-8");
  const fillToken = () => {
    let t = state.store.meta("fill_token");
    if (!t) state.store.setMeta("fill_token", (t = randomBytes(24).toString("base64url")));
    return t;
  };
  const tokenOk = (req: IncomingMessage) => {
    const given = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1] ?? "";
    const want = fillToken();
    return given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want));
  };
  /** A form that could not be saved: the page says why and puts back what was typed. */
  const refuse = (why: string) => {
    flash = refused = why;
  };
  const redirect = (res: ServerResponse, to: string) => {
    const safe = to.startsWith("/") && !to.startsWith("//") ? to : "/";
    res.writeHead(303, { ...SECURITY_HEADERS, location: safe });
    res.end();
  };
  const fromPeople = (res: ServerResponse): void => {
    flash = "Your contacts fill themselves from People, so there is nothing to add or remove here.";
    redirect(res, "/companies#contacts");
  };

  const persistConfig = () => state.persist && saveConfig(state.config);
  /** Makes a one-click change to a job, says what happened and remembers how to take it back. */
  const undoable = (jobId: number, back: string, message: string, change: () => unknown, also: number[] = []): boolean => {
    const job = state.store.getJob(jobId);
    return undoableAll([jobId, ...also], back, job ? `${message}: ${job.title} at ${also.length ? `${job.company}, in ${also.length + 1} places` : atEnd(job.company)}.` : `${message}.`, change);
  };
  /** Says what a change did and remembers how to take it back; `restore` answers whether it could. */
  const canTakeBack = (back: string, message: string, restore: () => boolean) => {
    flash = message;
    lastMove = { id: ++moves, back, message, restore };
  };
  const undoableAll = (ids: number[], back: string, message: string, change: () => unknown): boolean => {
    const start = ids.map((id) => ({ id, before: state.store.moveCheckpoint(id) }));
    if (change() === false) return false;
    const undo = start.map((o) => ({ ...o, after: state.store.moveCheckpoint(o.id) }));
    canTakeBack(back, message, () => undo.map((u) => state.store.restoreCheckpoint(u.id, u.before, u.after)).some(Boolean));
    return true;
  };
  /** Marks every application that likely gets no answer, as one change. */
  const closeSilent = (back: string) => {
    const ids = withoutNews(state.store.applicationHistories(), state.config.staleDays).stale.map((h) => h.jobId);
    if (!ids.length) return void (flash = "No application has been silent that long.");
    undoableAll(ids, back, `${ids.length} application${ids.length === 1 ? "" : "s"} marked ${STAGE_LABELS.ghosted.toLowerCase()}.`, () => ids.forEach((id) => state.store.setStage(id, "ghosted")));
  };
  /** The master resume, read fresh from its file (when one is set) whenever the file changes. */
  let resumeCache: { file: string; mtime: number; doc: ResumeDoc } | undefined;
  const resumeDoc = (): ResumeDoc => {
    const file = state.config.resume.file;
    if (!file) return parseResume(state.resume, "text");
    try {
      const mtime = statSync(file).mtimeMs;
      if (resumeCache?.file !== file || resumeCache.mtime !== mtime) resumeCache = { file, mtime, doc: parseResume(readFileSync(file, "utf8"), resumeFormat(file)) };
      return resumeCache.doc;
    } catch {
      return parseResume("", "text");
    }
  };
  const resumeText = () => resumeDoc().text;
  /** The PDF kept beside the master resume's file, such as resume.pdf next to resume.tex. */
  const usualPdf = () => {
    const file = state.config.resume.file;
    const pdf = file && join(dirname(file), `${basename(file, extname(file))}.pdf`);
    return pdf && existsSync(pdf) ? { pdf, old: existsSync(file) && statSync(file).mtimeMs - statSync(pdf).mtimeMs > 60_000 } : undefined;
  };
  /** Contact details the resume has and the profile lacks, by name. */
  const inResume = () => Object.keys(missingFromProfile(state.profile.contact, resumeText())).map((k) => FOUND_NAMES[k as keyof typeof FOUND_NAMES]);
  const resumeSourceInfo = (latex: boolean) => {
    const file = state.config.resume.file;
    const doc = resumeDoc();
    return {
      file,
      found: file ? existsSync(file) : true,
      format: doc.format,
      groups: doc.groups.length,
      bullets: doc.groups.reduce((n, g) => n + g.items.length, 0),
      skillLists: doc.skills.length,
      text: doc.text,
      latexCommand: state.config.resume.latexCommand,
      latex,
    };
  };
  const tailoredDir = (jobId: number) => join(state.tailoredDir ?? paths.tailored(), String(jobId));
  // Asked at the start by the real app, since the first answer takes over a second and Resume and answers waits for it.
  let latexOk = state.persist ? latexAvailable(state.config.resume.latexCommand) : undefined;
  const senderName = () => nameOf(state.profile);
  /** How many imported contacts work at a company, through its employer alias too. */
  const knowsFn = () => {
    const counts = state.store.contactCounts();
    return (company: string) => {
      const alias = aliasFor(company, state.config.employerAliases);
      return (alias ? counts.get(employerKey(alias)) : undefined) ?? counts.get(employerKey(company)) ?? 0;
    };
  };
  /** The untriaged postings of a job's role in other places. */
  const placesOf = (job: JobRecord): JobRecord[] =>
    job.stage ? [] : otherPlaces(job, withoutMuted(state.store.listJobs({ stages: ["new"], company: job.company }), state.config));
  /** How many other roles at a job's employer (or its alias) are already tracked as applications. */
  const appliedFn = () => {
    const rows = state.store.appliedEmployers();
    return (job: JobRecord) => {
      const alias = aliasFor(job.company, state.config.employerAliases);
      const keys = new Set([employerKey(job.company), ...(alias ? [employerKey(alias)] : [])].filter((k) => k.length >= 2));
      return rows.filter((r) => keys.has(r.key) && r.dedupeKey !== job.dedupeKey).length;
    };
  };
  /** Your history with a job's employer, including what you were told there. */
  const historyFor = (job: JobRecord) => {
    const aliases = state.config.employerAliases;
    return companyHistory(state.store.companyApplications(job, aliases), Date.now(), "other roles", state.store.sponsorRefusals(job, aliases));
  };
  /** What the user should look at before applying to a job. */
  const changesFor = (job: JobRecord) => {
    const snapshot = state.store.postingSnapshot(job.id);
    return snapshot ? postingChanges(snapshot, job, state.store.repostOf(job.id)) : undefined;
  };

  /** The posting's skills against the resume that would be sent: this job's tailored one while it is current. */
  const keywordsFor = (job: JobRecord) => {
    const doc = resumeDoc();
    const made = state.store.kitOutputs(job.id).tailor;
    const draft = made?.output as TailorDraft | undefined;
    const tailored = !!made && !!draft?.text && made.inputHash === kitInputHash("tailor", job, { model: made.model, resume: doc.text, bank: state.store.answerBank() });
    const resume = tailored ? draft!.text : doc.text;
    return resume.trim() ? { ...keywordCheck(job, state.profile, resume), tailored } : null;
  };

  /** Open roles being gone for (saved, started or untriaged strong matches) against the master resume. */
  const wording = () =>
    wordingGaps(
      withoutMuted(state.store.listJobs({ stages: ["new", "saved", "applying"], minScore: state.config.alertScore }), state.config)
        .filter((j) => !j.score?.blocked && (j.stage === "saved" || j.stage === "applying" || reaches(j, state.config.alertScore))),
      state.profile,
      resumeText(),
    );

  /** What a form can be filled with, for the extension and for reading a form ahead. */
  const fillFacts = (job: JobRecord | undefined) => ({
    contact: fillContact(state.profile.contact, localDay()),
    yearsExperience: state.profile.yearsExperience ?? null,
    heard: heardFrom(!!job, !!job && [job, ...state.store.relatedJobs(job)].some((j) => state.store.stageEvents(j.id).some((e) => isReferralAsk(e.note)))),
    workAuth: workAuth(state.profile, job),
    answers: fillAnswers(state.store.answerBank(), job ? (state.store.kitOutputs(job.id).answers?.output as AnswersDraft | undefined)?.answers : undefined),
  });

  const formView = (job: JobRecord): FormView => {
    const kept = state.store.jobForm(job.id);
    return { readable: publishesForm(job) && !job.closedAt, fields: kept && readForm(kept.form, fillFacts(job)), voluntary: kept?.form.voluntary ?? 0, readAt: kept?.readAt };
  };

  /** The same job under another company name or title, open or already applied to. */
  const copiesOf = (job: JobRecord): JobRecord[] => {
    const sent = state.store.listJobs({ stages: SENT, includeInactive: true });
    // Other postings of the role are shown and warned about on their own.
    const known = new Set([...sent, ...state.store.relatedJobs(job)].map((j) => j.id));
    return copiedElsewhere(job, [...sent, ...state.store.listJobs({}).filter((j) => !known.has(j.id))]);
  };

  const checksFor = (job: JobRecord, copies = copiesOf(job)): Check[] => {
    const aliases = state.config.employerAliases;
    const earlier = state.store.relatedJobs(job).flatMap((r) => state.store.application(r.id) ?? []);
    const others = state.store.companyApplications(job, aliases);
    return preApplyChecks(job, {
      application: state.store.application(job.id),
      earlier,
      copies: copies.map((c) => ({ company: c.company, title: c.title, application: state.store.application(c.id) })),
      sentAt: [...earlier, ...others].flatMap((a) => a.appliedAt ?? []),
      rejectedAt: others.flatMap((a) => a.rejectedAt ?? []),
      historyNotes: historyFor(job).notes,
      refused: state.profile.needsSponsorship && state.store.said(job.id)?.sponsorship === "no",
      promised: state.store.said(job.id)?.sponsorship === "yes",
      people: state.store.contactsAt(job.company, aliases).length,
      offeredBy: state.store.referralOffer(job.id)?.name,
      asked: state.store.stageEvents(job.id).some((e) => isReferralAsk(e.note)),
      unsaid: keywordsFor(job)?.missing,
      startBy: state.profile.startBy,
      needsSponsorship: state.profile.needsSponsorship,
      places: placesPeople(job.company),
    });
  };
  /** The employer's newest filing year when most of it places people elsewhere; looked up only for someone who needs a visa. */
  const placesPeople = (company: string) => {
    const year = state.profile.needsSponsorship && state.store.lcaLoaded() ? state.store.filingHistory(company, state.config.employerAliases)?.years[0] : undefined;
    return year && placesStaff(year) ? year : undefined;
  };

  /** Tailors the resume to one job and keeps the result; throws with the reason when it cannot. */
  const tailorFor = async (job: JobRecord): Promise<void> => {
    const run = state.ai ?? cliRunner(state.config.ai);
    const doc = resumeDoc();
    const model = state.config.ai.model;
    const req = state.store.kitOutputs(job.id).requirements?.output as Requirements | undefined;
    const r = await runKit("tailor", job, { run, model, profile: state.profile, resume: doc.text, bank: state.store.answerBank(), doc }, { req });
    const compile = doc.format === "tex" ? (state.latex ?? latexCompiler(state.config.resume.latexCommand, sourceDirOf(state.config.resume.file))) : null;
    const output = await buildTailored(doc, r.output as TailorDraft, tailoredDir(job.id), compile);
    state.store.saveKitOutput(job.id, { kind: "tailor", inputHash: r.inputHash, model, output });
  };

  const tailorQueue = () => readQueue(state.store.meta("tailor_queue"));
  const saveQueue = (q: TailorEntry[]) => state.store.setMeta("tailor_queue", JSON.stringify(q));
  let tailoring = false;
  let closed = false;
  /** Works through the waiting resumes one at a time. Two failures in a row end it: the cause is then rarely the job. */
  const runTailoring = async (): Promise<void> => {
    if (tailoring) return;
    tailoring = true;
    let failures = 0;
    try {
      while (!closed) {
        const waiting = tailorQueue().filter((e) => e.state === "waiting");
        if (!waiting.length) break;
        if (!state.config.ai.enabled || failures >= 2) {
          saveQueue(stopWaiting(tailorQueue()));
          break;
        }
        const next = waiting.find((e) => !kitBusy.has(e.id));
        if (!next) {
          await new Promise((r) => setTimeout(r, 2000).unref());
          continue;
        }
        kitBusy.add(next.id);
        saveQueue(setState(tailorQueue(), next.id, "running"));
        let why: string | undefined;
        try {
          const job = state.store.getJob(next.id);
          if (!job) throw new Error("This job is no longer kept.");
          await tailorFor(job);
          failures = 0;
        } catch (err) {
          why = (err as Error).message.slice(0, 300) || "No reason given.";
          failures++;
        } finally {
          kitBusy.delete(next.id);
        }
        if (!closed) saveQueue(setState(tailorQueue(), next.id, why ? "failed" : "done", why));
      }
    } catch (err) {
      if (!closed) console.error(err);
    } finally {
      tailoring = false;
    }
  };
  const resumeTailoring = async (): Promise<void> => {
    if (!going(tailorQueue())) return;
    saveQueue(afterRestart(tailorQueue()));
    await runTailoring();
  };
  const hasTailored = (id: number) => (["pdf", "source"] as const).some((kind) => existsSync(tailoredFile(tailoredDir(id), resumeDoc().format, kind)));
  const cannotTailor = () =>
    !state.config.ai.enabled
      ? { text: "Claude drafts are off, so your usual resume is used.", href: "/materials", label: "Turn them on" }
      : !resumeDoc().groups.length
        ? { text: "There is no resume with bullet points to tailor yet.", href: "/materials#resume", label: "Add your resume" }
        : undefined;
  /** Adds an interview or assessment and moves the job along, bringing a ghosted application back; what to tell the user. */
  const addRound = (id: number, round: InterviewInput): string => {
    const added = state.store.addInterview(id, round);
    const stage = state.store.application(id)?.stage;
    const next = stageAfterScheduling(round.kind, stage === "ghosted" ? "applied" : stage);
    if (next) state.store.setStage(id, next, scheduledNote(round));
    return `${round.kind === "assessment" ? "Assessment" : "Interview"} added${next ? ` and the job moved to ${next === "screening" ? "Screening" : "Interviewing"}` : ""}. It is in the calendar export on Applications.${overlapNote(added)}`;
  };
  const overlapNote = (id: number): string => {
    const over = clashes(state.store.allInterviews(), localStamp(new Date())).get(id) ?? [];
    return over.length ? ` Check the time: it overlaps with ${over.map((i) => `${i.company} (${interviewWhen(i.at)})`).join(", ")}.` : "";
  };
  const changeRound = (jobId: number, id: number, round: InterviewInput): string =>
    state.store.updateInterview(jobId, id, round) ? `Saved: ${INTERVIEW_KINDS[round.kind]}, ${whenLabel(round)}. The calendar export has it too.${overlapNote(id)}` : "";
  /** Rounds still ahead, which an employer's email may move or call off. */
  const openRounds = () => state.store.upcomingInterviews(localStamp(new Date()), "9999").filter((i) => i.kind !== "assessment");
  const applyList = () => applyOrder(state.store.listJobs({ stages: ["saved", "applying"] }));
  /** Undecided likely fits, best first, one line for a role posted in several places. */
  const undecided = () => {
    const open = withoutMuted(state.store.listJobs({}), state.config).filter((j) => !j.stage);
    return { jobs: blockedLast(onePerRole(open.filter((j) => fitsUser(j)), sameRoles(open))) };
  };
  const putOffNow = () => readPutOff(state.store.meta("decide_later"), localDay());
  /** Something worked out from the whole database, kept until the database, the settings, the resume or the day changes. */
  const kept = new Map<string, { key: string; value: unknown }>();
  const keep = <T>(name: string, make: () => T): T => {
    const key = JSON.stringify([state.store.stamp(), localDay(), state.profile, state.config, resumeText().length]);
    const have = kept.get(name);
    if (have?.key === key) return have.value as T;
    const value = make();
    kept.set(name, { key, value });
    return value;
  };
  /** The undecided likely fits that nothing rules out and that were not put off. */
  const undecidedIds = () =>
    keep("undecided", () => {
      const later = putOffNow();
      return undecided().jobs.filter((j) => !j.score?.blocked && !(j.id in later)).map((j) => j.id);
    });
  /** The application just sent, for the page that follows it. */
  const justSent = (asked: string | null): ApplyRunData["sent"] => {
    const job = asked && /^\d+$/.test(asked) ? state.store.getJob(Number(asked)) : undefined;
    const app = job && state.store.application(job.id);
    if (!job || app?.stage !== "applied") return undefined;
    return {
      job,
      checkIn: app.nextActionAt && dayText(app.nextActionAt),
      people: state.store.contactsAt(job.company, state.config.employerAliases),
      offeredBy: state.store.referralOffer(job.id)?.name,
      asked: state.store.stageEvents(job.id).some((e) => isReferralAsk(e.note)),
    };
  };
  const applyRun = (asked: string | null, sent: string | null = null): ApplyRunData => {
    const list = applyList();
    const job = list.find((j) => j.id === Number(asked)) ?? list[0];
    const kit = job && kitData(job);
    const facts = fillFacts(job);
    const usual = usualPdf();
    return {
      sent: justSent(sent),
      list,
      job,
      checks: job ? checksFor(job) : [],
      contact: facts.contact,
      inResume: inResume(),
      answers: facts.answers,
      open: job ? (formView(job).fields ?? []).filter((f) => f.state === "answer").map((f) => f.label) : [],
      files: kit?.tailorFiles ?? { pdf: false, source: false },
      usual: usual && (usual.old ? "old" : "current"),
      stale: !!kit?.stale.includes("tailor"),
      tailored: new Set(list.flatMap((j) => (hasTailored(j.id) ? [j.id] : []))),
      queue: tailorQueue(),
      cannotTailor: cannotTailor(),
    };
  };
  let practiceBusy = false;
  /** Every question there is to practise, in order, and what became of each. */
  const practiceNow = (asked: string | null) => {
    const job = asked && /^\d+$/.test(asked) ? state.store.getJob(Number(asked)) : undefined;
    const done = state.store.practised();
    const prep = state.store.prepBriefs().map((b) => ({ jobId: b.jobId, company: b.company, questions: briefQuestions(b.output) }));
    const mine = [...prep.filter((b) => b.jobId === job?.id), ...prep.filter((b) => b.jobId !== job?.id)];
    const all = practiceQuestions({ asked: questionBank(state.store.allInterviews()), prep: mine, own: [...done.values()], job, profile: state.profile });
    return { job, done, all, list: practiceOrder(all, done, localDay(), job?.id) };
  };
  const watchedNames = (): string[] => followedNames(state.store, state.config);
  const watchIgnored = (): string[] => turnedDown(state.store);
  const toWatch = () => worthFollowing(state.store, state.config);
  const scoring = () => ({ employerAliases: state.config.employerAliases, resume: resumeText() });
  const rescore = (ids: number[]) => state.store.rescoreAll(state.profile, { ...scoring(), ids });
  /** Scores every job by the profile and resume as they are now, which takes seconds: the app goes on answering. */
  const rescoreAll = (): void => {
    const mine = ++scoringAsked;
    // Closed before it is done, the app picks it up at the next start.
    state.store.setMeta("scores_outdated", "1");
    rescoring = true;
    void state.store
      .rescoreInTurns(state.profile, { ...scoring(), goOn: () => mine === scoringAsked && !closed })
      .catch((err: Error) => void (closed || console.log(`[scores] ${err.message}`)))
      .finally(() => {
        // One asked for later has taken over.
        if (mine === scoringAsked) rescoring = false;
        counted = undefined;
      });
  };
  // Scoring rules changed since the last run: stored scores would otherwise wait for a refresh.
  if (state.store.scoresOutdated) rescoreAll();
  const ignoredTerms = (): string[] => splitList(state.store.meta("tuning_ignored") ?? "");
  const titlesIgnored = (): string[] => splitList(state.store.meta("titles_ignored") ?? "");
  const exclusions = () =>
    suggestExclusions({
      dismissed: state.store.listJobs({ includeInactive: true, stages: ["dismissed"] }),
      kept: state.store.listJobs({ includeInactive: true, stages: STAGES.filter((s) => s !== "dismissed") }),
      open: state.store.listJobs({ stages: ["new"] }),
      profile: state.profile,
      searches: state.store.listSearches(),
      ignored: ignoredTerms(),
    });

  /** Undefined until the list is loaded. Remembered per company, as a page of jobs asks about many. */
  const employerLookup = <T>(loadedAt: string, find: (company: string) => T | null) => {
    const known = new Map<string, T | null>();
    let last: string | undefined;
    return (company: string): T | null | undefined => {
      const at = state.store.meta(loadedAt);
      if (!at) return undefined;
      if (at !== last) known.clear();
      last = at;
      let found = known.get(company);
      if (found === undefined) known.set(company, (found = find(company)));
      return found;
    };
  };
  const ukSponsor = employerLookup<UkSponsorFound>("uk_sponsors_at", (c) => state.store.ukSponsor(c, state.config.employerAliases));
  const iePermits = employerLookup<IePermitsFound>("ie_permits_at", (c) => state.store.iePermits(c, state.config.employerAliases));

  const h1bTask = (label: string, run: () => Promise<H1bImportResult> | H1bImportResult) => {
    if (h1bBusy) return;
    h1bBusy = true;
    void (async () => {
      try {
        const r = await run();
        const errors = r.files.filter((f) => f.error);
        if (r.years.length) rescoreAll();
        flash = `${label}: ${r.years.length ? `loaded FY${r.years.join(", FY")} (${r.employers} employers); jobs are being scored again` : "nothing loaded"}${errors.length ? `. Problems: ${errors.map((f) => `${f.file}: ${f.error}`).join("; ")}` : ""}.`;
      } catch (err) {
        flash = `${label} failed: ${(err as Error).message}`;
      } finally {
        h1bBusy = false;
      }
    })();
  };

  /** What the government files say about an employer. */
  const sponsorRecord = (company: string): SponsorRecord => {
    const aliases = state.config.employerAliases;
    const history = state.store.h1bLoaded() ? state.store.sponsorHistory(company, aliases) : undefined;
    const filings = state.store.lcaLoaded() ? state.store.filingHistory(company, aliases) : undefined;
    const unmatched = !history && !filings && (history === null || filings === null);
    return { history, filings, similar: unmatched ? state.store.similarEmployers(company) : [], alias: aliasFor(company, aliases) };
  };

  /** Employers filing visas for the user's titles that none of these companies is. Reads a whole year, so it is kept until titles, companies or filings change. */
  let filersKept: { key: string; value: TopFiler[] } | undefined;
  const filersFor = (companies: string[]): TopFiler[] => {
    const key = JSON.stringify([state.profile.targetTitles, companies.length, state.config.employerAliases, state.store.lcaQuarters(), state.store.lcaSummary()]);
    if (filersKept?.key !== key) filersKept = { key, value: unfollowedFilers(state.store, state.config, state.profile, companies) };
    return filersKept.value;
  };
  /** How far a search for many boards has come. */
  let looking: { done: number; of: number; found: number } | undefined;

  const payFor = (job: JobRecord) => (state.store.lcaLoaded() ? (payBenchmark(job, state.store.lcaGroups(job.company, state.config.employerAliases)) ?? null) : undefined);

  /** The counter plan for a job's offer: its pay benchmark and the user's other offers. */
  const counterFor = (job: JobRecord) => {
    const offer = state.store.offer(job.id);
    if (!offer) return undefined;
    const others = state.store.offers().filter((r) => r.jobId !== job.id).map((r) => ({ company: r.company, offer: r }));
    const said = state.store.said(job.id);
    return { offer, plan: counterPlan(offer, payFor(job), others, state.store.statedPay(job.id), said?.payHigh ?? said?.payLow) };
  };

  const adviceFor = (job: JobRecord) => payAdvice(job, payFor(job), state.profile.minSalary, state.store.said(job.id));

  /** The figure to repeat if asked again, else the suggestion; null when there is neither. */
  const payLine = (job: JobRecord): string | null => {
    const told = state.store.statedPay(job.id);
    if (told) return `${rangeText(told.low, told.high)} (what you told them)`;
    const { range, currency } = adviceFor(job);
    return range ? `${rangeText(range.low, range.high, currency)} (suggested)` : null;
  };

  /** Questions recorded from earlier interviews that bear on this job's next one. */
  const askedFor = (job: JobRecord) => {
    const aliases = state.config.employerAliases;
    const keys = companyKeys(job.company, aliasFor(job.company, aliases));
    const same = (name: string) => [...companyKeys(name, aliasFor(name, aliases))].some((k) => keys.has(k));
    return askedBefore(state.store.allInterviews(), same, nextInterview(state.store.interviews(job.id), localStamp(new Date()))?.kind);
  };
  const askedLines = (job: JobRecord) => {
    const a = askedFor(job);
    return [...a.here, ...a.sameKind].slice(0, 15).map((q) => q.question);
  };

  const mailCandidates = () =>
    state.store
      .applicationHistories()
      .filter((h) => MAIL_STAGES.includes(h.stage))
      .map((h) => ({ jobId: h.jobId, title: h.title, company: h.company, stage: h.stage }));
  const scheduledNote = (i: InterviewInput) =>
    `${INTERVIEW_KINDS[i.kind]}${i.kind === "assessment" ? " due" : " interview scheduled for"} ${interviewWhen(i.at)}.`;

  /** Open offers with a decision date, and what else is still running. */
  const currentDecision = (histories: AppHistory[]) => decision(state.store.offers(), histories, state.store.allInterviews(), localDay());

  /** Free times to offer and overlapping rounds, from every recorded interview. */
  const scheduleFor = (query: URLSearchParams) => {
    const all = state.store.allInterviews();
    const options = availabilityOptions(query);
    const own = freeTimes(all, localDay(), options);
    const free = options.zone ? inZone(own, options.zone) : own;
    const zone = query.get("zone");
    return {
      options,
      zone: isZone(zone) ? zone : undefined,
      text: availabilityText(free, free[0] ? zoneName(free[0].day, options.zone) : ""),
      asked: query.has("days"),
      clashes: clashes(all, localStamp(new Date())),
    };
  };

  const kitData = (job: JobRecord) => {
    const outputs = state.store.kitOutputs(job.id);
    const doc = resumeDoc();
    const k = { model: state.config.ai.model, resume: doc.text, bank: state.store.answerBank(), ownLetter: state.store.ownLetter() };
    const cover = outputs.cover?.output as CoverDraft | undefined;
    const stale = KIT_KINDS.filter((kind) => !ONE_OFF_KINDS.includes(kind) && outputs[kind] && outputs[kind].inputHash !== kitInputHash(kind, job, { ...k, model: outputs[kind].model }, kind === "prep" ? prepExtra(askedLines(job), storiesText(state.store.stories())) : ""));
    const req = outputs.requirements?.output as Requirements | undefined;
    return {
      aiEnabled: state.config.ai.enabled,
      hasResume: !!doc.text.trim(),
      canTailor: doc.groups.length > 0,
      tailorFiles: {
        pdf: existsSync(tailoredFile(tailoredDir(job.id), doc.format, "pdf")),
        source: existsSync(tailoredFile(tailoredDir(job.id), doc.format, "source")),
      },
      outputs,
      stale,
      coverage: req ? coverage(req, state.profile, doc.text) : [],
      keywords: keywordsFor(job),
      ownLetter: !!k.ownLetter,
      reused: cover ? reusedSentences({ company: job.company, text: cover.text }, state.store.sentNotes(job.id), k.ownLetter) : [],
      sent: state.store.sentMaterials(job.id),
      versions: state.store.resumeVersions().map((v) => v.name),
      pastInterviews: state.store.interviews(job.id).filter((i) => i.at <= localStamp(new Date()) && i.outcome !== "cancelled" && i.kind !== "assessment"),
    };
  };

  const searchCounts = (jobs: JobRecord[], roles = sameRoles(jobs)) =>
    state.store.listSearches().map((search) => ({ search, count: onePerRole(jobs.filter((j) => matches(j, search.spec)), roles).length }));

  /** Untriaged jobs a saved search shows now. */
  const matchCount = (id: number) => searchCounts(withoutMuted(state.store.listJobs({ stages: ["new"] }), state.config)).find((s) => s.search.id === id)?.count ?? 0;

  const routes: { method: string; re: RegExp; fn: (c: Ctx, m: RegExpMatchArray) => void | Promise<void> }[] = [
    {
      method: "GET",
      re: /^\/$/,
      fn: ({ res, url }) => {
        const asked = url.searchParams.get("view");
        const view: JobsView = asked === "know" || asked === "visa" || asked === "all" || asked === "dismissed" ? asked : "new";
        const text = url.searchParams.get("q") ?? "";
        const country = url.searchParams.get("country") ?? "";
        const sort = inboxSort(url.searchParams.get("sort"));
        const sid = Number(url.searchParams.get("search"));
        const most = Math.min(MOST_SHOWN, Math.max(LIST_STEP, Math.trunc(Number(url.searchParams.get("show"))) || 0));
        const activeSearch = sid ? state.store.getSearch(sid) : undefined;
        const spec = activeSearch?.spec ?? { ...DEFAULT_SPEC, hideBlocked: false };
        const knows = knowsFn();
        const seenAt = seenSince();
        const inView = (v: JobsView) => (j: JobRecord) =>
          v === "dismissed" ? j.stage === "dismissed" : v === "all" ? j.stage !== "dismissed" : !j.stage && (v === "new" || (v === "know" ? knows(j.company) > 0 : j.visa.status === "sponsors"));
        // A tab the user made has its own rules, and asking for a stretch is asking past the fit.
        const likelyOnly = view === "new" && !activeSearch;
        const open = state.store.listJobs({});
        const passed = state.store.listJobs({ includeInactive: true, stages: ["dismissed"] });
        const pool = view === "dismissed" ? passed : open;
        const asks = readPlain(text);
        const fits = text.trim() ? plainMatcher(asks) : undefined;
        const found = pool.filter((j) => inView(view)(j) && (!fits || fits(j)) && matches(j, spec));
        // Jobs abroad wait until a country is picked or named.
        const anywhere = !!country || asks.elsewhere;
        const homeFirst = view === "know" || view === "visa";
        const shows = (j: JobRecord, any = anywhere) => (homeFirst ? any || !j.score?.abroad : !likelyOnly || !!asks.stretch || fitsUser(j, any));
        const inCountry = (j: JobRecord) => !country || countriesOf(j.locationText).includes(country);
        const matching = found.filter((j) => shows(j));
        // Jobs the user passed on stay reachable even after their company was hidden.
        const listed = view === "dismissed" ? matching : withoutMuted(matching, state.config);
        const inPlace = listed.filter(inCountry);
        const jobs = asks.stretch && sort === "fit" ? inPlace.sort((a, b) => (b.score?.stretch ?? 0) - (a.score?.stretch ?? 0)) : inPlace;
        const all = withoutMuted(open, state.config);
        // A role posted in several places takes one line; a job you already track keeps its own.
        const roles = sameRoles(all.filter((j) => !j.stage));
        const shown = view === "dismissed" ? jobs : onePerRole(view === "new" && sort === "fit" ? blockedLast(jobs) : sortJobs(jobs, sort), roles);
        const reasons = new Map(passed.flatMap((j) => {
          const r = passReasonOf(state.store.stageEvents(j.id).at(-1)?.note);
          return r ? [[j.id, r] as const] : [];
        }));
        const size = (v: JobsView) => onePerRole(all.filter((j) => inView(v)(j) && (v === "new" ? fitsUser(j) : (v !== "know" && v !== "visa") || !j.score?.abroad)), roles).length;
        const places = view === "dismissed" ? listed : withoutMuted(found.filter((j) => shows(j, true)), state.config);
        const weaker = likelyOnly ? onePerRole(withoutMuted(found.filter((j) => !shows(j) && inCountry(j) && (anywhere || !j.score?.abroad)), state.config), roles) : [];
        const abroad = onePerRole(places.filter((j) => !shows(j)), roles).length;
        // Nothing found: count what the same words find in the postings themselves.
        const wider = shown.length || weaker.length || abroad ? [] : widerSearches(text).map((w) => {
          const inText = plainMatcher(readPlain(w.text));
          const there = pool.filter((j) => inView(view)(j) && inText(j) && matches(j, { ...spec, plain: "" }) && shows(j) && inCountry(j));
          return { ...w, count: onePerRole(view === "dismissed" ? there : withoutMuted(there, state.config), roles).length };
        }).filter((w) => w.count).sort((a, b) => b.count - a.count).slice(0, 2);
        const unseen = onePerRole(all.filter(isUnseen(seenAt)), roles);
        send(
          res,
          200,
          jobsPage(page("inbox"), {
            jobs: (view === "dismissed" ? sortJobs(jobs, sort) : shown).slice(0, most),
            most,
            roles,
            total: shown.length,
            views: { new: size("new"), know: size("know"), visa: size("visa"), all: size("all"), dismissed: passed.length },
            hiddenByCompany: matching.length - listed.length,
            sort,
            country,
            countries: countryCounts(places),
            route: state.profile.needsSponsorship || country ? visaRoute(country) : undefined,
            searches: keep("search-counts", () => searchCounts(all.filter((j) => !j.stage), roles)),
            activeSearch,
            view,
            text,
            read: asks.read,
            quick: QUICK.filter((c) => c.key !== "sponsor" || state.profile.needsSponsorship).map((c) => {
              const on = asks.taken.some((t) => t.key === c.key);
              return { ...c, on, text: on ? withoutFilter(text, c.key) : [text.trim(), c.words].filter(Boolean).join(", ") };
            }),
            duplicates: state.store.duplicateCount(),
            weaker: weaker.length,
            heldBack: heldBack(weaker),
            wider,
            abroad,
            lastRefresh: state.store.lastRun("", true)?.startedAt,
            missed: checkNote(),
            rescoring,
            seenAt,
            newSinceSeen: unseen.filter((j) => fitsUser(j)).length,
            unseen: unseen.length,
            knows,
            ukSponsor,
            iePermits,
            appliedHere: appliedFn(),
            needsSponsorship: state.profile.needsSponsorship,
            startBy: state.profile.startBy,
            passed: passTallies(reasons.values()),
            passReason: (id) => reasons.get(id),
          }),
        );
      },
    },
    {
      method: "GET",
      re: /^\/job\/(\d+)\/pane$/,
      fn: ({ res, url }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, "Job not found.", "text/plain; charset=utf-8");
        const back = url.searchParams.get("back") ?? "/";
        // The pane carries no message: the page it belongs to shows those.
        const ctx: PageContext = { csrf, nav: "job", refreshing: !!refreshing };
        send(res, 200, jobPane(ctx, { job, needsSponsorship: state.profile.needsSponsorship, knows: knowsFn()(job.company), places: placesOf(job), back: back.startsWith("/?") ? back : "/" }).value);
      },
    },
    {
      method: "GET",
      re: /^\/jobs\/add$/,
      // A link may fill the form in, as the people pages do for a role the app doesn't have.
      fn: ({ res, url }) => {
        const given = (k: string) => (url.searchParams.get(k) ?? "").slice(0, 2000);
        send(res, 200, addJobPage(page("inbox"), { title: given("title"), company: given("company"), location: given("location"), url: given("url"), text: "", referrer: given("referrer"), referrerUrl: given("referrerUrl") }));
      },
    },
    {
      method: "POST",
      re: /^\/jobs\/add$/,
      fn: ({ res, form }) => {
        const field = (k: string, max: number) => (form.get(k) ?? "").trim().slice(0, max);
        const given = { title: field("title", 300), company: field("company", 200), location: field("location", 200), url: field("url", 2000), text: field("text", 100_000), referrer: field("referrer", 120), referrerUrl: field("referrerUrl", 2000) };
        const link = (u: string) => !u || /^https?:\/\//i.test(u);
        const bad = !given.title || !given.company ? "Give the job a title and a company." : !link(given.url) || !link(given.referrerUrl) ? "Links should start with http:// or https://." : given.referrerUrl && !given.referrer ? "Say who offered the referral, or leave their link out." : "";
        if (bad) return send(res, 400, addJobPage(page("inbox"), given, bad));
        const { jobId, known } = state.store.addPastedJob({ title: given.title, company: given.company, locationText: given.location, url: given.url, descriptionText: given.text });
        if (given.referrer) state.store.saveReferralOffer(jobId, { name: given.referrer, url: given.referrerUrl || null });
        rescore([jobId]);
        flash = known ? "You already have this job. Here it is." : "Added and saved.";
        redirect(res, `/job/${jobId}`);
      },
    },
    {
      method: "GET",
      re: /^\/job\/(\d+)$/,
      fn: ({ res, url }, m) => {
        void askPeople().catch(() => {}); // for the next page: this one doesn't wait
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const copies = copiesOf(job);
        send(
          res,
          200,
          jobPage(page("job"), {
            referrer: state.store.referralOffer(job.id),
            needsSponsorship: state.profile.needsSponsorship,
            prefersEVerify: state.profile.prefersEVerify,
            startBy: state.profile.startBy,
            job,
            muted: muteChecker(state.config)(job.company),
            application: state.store.application(job.id),
            events: state.store.stageEvents(job.id),
            related: state.store.relatedJobs(job),
            sponsor: sponsorRecord(job.company),
            pay: payFor(job),
            uk: ukSponsor(job.company),
            ie: iePermits(job.company),
            kit: kitData(job),
            interviews: state.store.interviews(job.id),
            schedule: scheduleFor(url.searchParams),
            asked: askedFor(job),
            stories: state.store.stories(),
            jobStories: storiesForJob(state.store.stories(), job, state.profile),
            offer: state.store.offer(job.id),
            rejection: state.store.rejections().get(job.id),
            counter: counterFor(job)?.plan,
            payAdvice: adviceFor(job),
            statedPay: state.store.statedPay(job.id),
            history: historyFor(job),
            said: state.store.said(job.id),
            checks: checksFor(job, copies),
            copies,
            changes: changesFor(job),
            keptDescription: state.store.postingSnapshot(job.id)?.description,
            contacts: state.store.contactsAt(job.company, state.config.employerAliases),
            contactTotal: state.store.contactTotal(),
            referees: refereeStates(state.store.referees(), state.store.refereeUses()),
            form: formView(job),
            formAsked: askedBy(openQuestions(state.store.formQuestions(), state.store.answerBank()), [job, ...state.store.relatedJobs(job)]),
            senderName: senderName(),
            stillOpen: stillOpen(job, job.source === "import" ? undefined : postingPattern(state.store.employerJobs(companyKeys(job.company, undefined)).map((r) => r.job), state.store.listingSince())),
            others: otherJobs(job, withoutMuted(state.store.listJobs({}), state.config)),
            unwatchedFeed: FEED_SOURCES.includes(job.source) && !watchChecker(watchedNames(), state.config.employerAliases)(job.company),
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/rejection$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        if (state.store.application(id)?.stage !== "rejected") throw new Refused("job", "Set the stage to Rejected first.");
        const chosen = form.get("reason") ?? "";
        const message = (form.get("message") ?? "").trim();
        const read = readRejection(message);
        if (chosen === "auto" ? !message : !isRejectionReason(chosen)) {
          throw new Refused("job", "Pick a reason, or paste the message to read it from.");
        }
        // With a chosen reason the sentence is kept only when it says the same thing.
        const rejection = isRejectionReason(chosen) ? { reason: chosen, quote: read.reason === chosen ? read.quote : "" } : read;
        state.store.saveRejection(id, rejection);
        redirect(res, `/job/${id}#ending`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/posting-seen$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        const signature = form.get("signature") ?? "";
        if (!/^[0-9a-f]{40}$/.test(signature) || !state.store.markPostingSeen(id, signature)) {
          return send(res, 404, errorPage(page("job"), 404, "No kept posting for this job."));
        }
        redirect(res, form.get("back") === "/today" ? "/today" : `/job/${id}`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/kit\/(requirements|tailor|cover|answers|prep|thanks|negotiate)$/,
      fn: async ({ res, form }, m) => {
        const id = Number(m[1]);
        const kind = m[2] as KitKind;
        const job = state.store.getJob(id);
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const back = `/job/${id}#${kind === "negotiate" ? "negotiate" : "kit"}`;
        if (!state.config.ai.enabled) {
          flash = "Claude drafts are off; turn them on under Settings, Resume and answers.";
          return redirect(res, back);
        }
        if (kitBusy.has(id)) {
          flash = "A draft for this job is already running.";
          return redirect(res, back);
        }
        kitBusy.add(id);
        if (kind === "tailor") {
          await tailorFor(job)
            .catch((err: Error) => (flash = `Draft failed: ${err.message}`))
            .finally(() => kitBusy.delete(id));
          return redirect(res, back);
        }
        try {
          const run = state.ai ?? cliRunner(state.config.ai);
          const req = state.store.kitOutputs(id).requirements?.output as Requirements | undefined;
          const interviews = state.store.interviews(id);
          const doc = resumeDoc();
          const r = await runKit(kind, job, { run, model: state.config.ai.model, profile: state.profile, resume: doc.text, bank: state.store.answerBank(), doc, ownLetter: state.store.ownLetter() }, {
            req,
            questions: splitQuestions(form.get("questions") ?? ""),
            next: nextInterview(interviews, localStamp(new Date())),
            asked: kind === "prep" ? askedLines(job) : [],
            stories: kind === "prep" ? storiesText(state.store.stories()) : "",
            interview: interviews.find((i) => i.id === Number(form.get("interview"))),
            negotiate: kind === "negotiate" ? (() => {
              const c = counterFor(job);
              return c && { offer: offerInput(c.offer), plan: c.plan, priorities: (form.get("priorities") ?? "").trim().slice(0, 1000) };
            })() : undefined,
          });
          state.store.saveKitOutput(id, { kind, inputHash: r.inputHash, model: state.config.ai.model, output: r.output });
          if (kind === "requirements") rescore([id]);
        } catch (err) {
          flash = `Draft failed: ${(err as Error).message}`;
        } finally {
          kitBusy.delete(id);
        }
        redirect(res, back);
      },
    },
    {
      method: "GET",
      re: /^\/job\/(\d+)\/tailored\/(pdf|source)$/,
      fn: ({ res }, m) => {
        const id = Number(m[1]);
        const job = state.store.getJob(id);
        const doc = resumeDoc();
        const file = tailoredFile(tailoredDir(id), doc.format, m[2] === "pdf" ? "pdf" : "source");
        if (!job || !existsSync(file)) return send(res, 404, errorPage(page("job"), 404, "No tailored resume for this job yet."));
        const ext = extname(file);
        const name = `Resume - ${job.company} - ${job.title}`.replace(/[^\w .,()&-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
        const type = ext === ".pdf" ? "application/pdf" : ext === ".tex" ? "application/x-tex; charset=utf-8" : "text/markdown; charset=utf-8";
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": type, "content-disposition": `attachment; filename="${name}${ext}"` });
        res.end(readFileSync(file));
      },
    },
    {
      method: "GET",
      re: /^\/resume\/pdf$/,
      fn: ({ res }) => {
        const usual = usualPdf();
        if (!usual) return send(res, 404, errorPage(page("pipeline"), 404, "There is no PDF beside your resume file."));
        const name = `Resume ${senderName() ?? ""}`.replace(/[^\w .-]+/g, " ").trim();
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"` });
        res.end(readFileSync(usual.pdf));
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/tailored\/version$/,
      fn: ({ res }, m) => {
        const id = Number(m[1]);
        const job = state.store.getJob(id);
        const draft = state.store.kitOutputs(id).tailor?.output as TailorDraft | undefined;
        if (!job || !draft?.text) return send(res, 404, errorPage(page("job"), 404, "No tailored resume for this job yet."));
        const name = `${job.company} · ${job.title}`.replace(/\s+/g, " ").slice(0, 60);
        const existing = state.store.resumeVersions().find((v) => v.name === name);
        state.store.saveResumeVersion({ id: existing?.id, name, content: draft.text });
        flash = `Saved resume version "${name}".`;
        redirect(res, `/job/${id}#kit`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/sent$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        if (!state.store.getJob(id)) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const kind = form.get("kind") ?? "";
        const content = (form.get("content") ?? "").replace(/\r\n/g, "\n").trim();
        if (!(SENT_KINDS as readonly string[]).includes(kind)) throw new Refused("job", "Unknown material type.");
        if (!content || content.length > 100_000) throw new Refused("job", "Nothing to record, or it is over 100,000 characters.");
        const versionName = form.get("version") ?? "";
        const version = state.store.resumeVersions().some((v) => v.name === versionName) ? versionName : null;
        state.store.recordSent(id, kind, content, undefined, version);
        const what = kind === "other" ? "material" : kind;
        if (form.has("markApplied")) state.store.setStage(id, "applied", `Recorded ${what} as sent`, undefined, { followUpDays: state.config.followUpDays });
        flash = `Recorded the ${what} as sent.`;
        redirect(res, `/job/${id}#kit`);
      },
    },
    {
      method: "GET",
      re: /^\/materials$/,
      fn: async ({ res, req }) =>
        send(
          res,
          200,
          materialsPage(page("materials"), {
            fillToken: fillToken(),
            appUrl: `http://${req.headers.host ?? "127.0.0.1"}`,
            ai: state.config.ai,
            resume: state.resume,
            resumeSource: resumeSourceInfo(await (latexOk ??= latexAvailable(state.config.resume.latexCommand))),
            bank: state.store.answerBank(),
            asked: openQuestions(state.store.formQuestions(), state.store.answerBank()).slice(0, SHOWN_LIMIT),
            common: unanswered(state.store.answerBank()),
            askedDismissed: state.store.formQuestions().filter((q) => q.dismissed).length,
            versions: state.store.resumeVersions(),
            ownLetter: state.store.ownLetter(),
            stories: state.store.stories(),
            starters: storyStarters(resumeDoc().groups, state.store.stories()),
            profile: state.profile,
          }),
        ),
    },
    {
      method: "POST",
      re: /^\/materials\/fill-token$/,
      fn: ({ res }) => {
        state.store.setMeta("fill_token", randomBytes(24).toString("base64url"));
        flash = "Made a new pairing token; enter it in the extension's options.";
        redirect(res, "/materials");
      },
    },
    {
      method: "POST",
      re: /^\/api\/fill\/log$/,
      fn: ({ req, res, json }) => {
        if (!tokenOk(req)) return sendJson(res, 401, { error: "Pairing token missing or wrong; copy it from Settings, Resume and answers." });
        const body = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
        const filled = typeof body.filled === "number" && Number.isFinite(body.filled) ? Math.max(0, Math.min(500, Math.round(body.filled))) : 0;
        const address = typeof body.url === "string" ? body.url : "";
        const ref = jobRefFromUrl(address);
        const job = ref ? state.store.jobByExternal(ref.source, ref.externalId) : undefined;
        const from = pageKey(address);
        const asked = from ? cleanQuestions(body.questions) : [];
        if (asked.length) state.store.recordFormQuestions(asked, { page: from!, company: job?.company ?? null });
        const waiting = new Set(openQuestions(state.store.formQuestions(), state.store.answerBank()).map((q) => q.key));
        const listed = asked.filter((q) => waiting.has(q.key)).length;
        const reply = (answer: Record<string, unknown>) => sendJson(res, 200, listed ? { ...answer, questions: listed } : answer);
        if (!job || filled === 0) return reply({ recorded: false });
        // Filling a form means the application is under way; later stages are left alone.
        if (job.stage && job.stage !== "saved") return reply({ recorded: false, stage: job.stage });
        state.store.setStage(job.id, "applying", `Form filled with the extension (${filled} field${filled === 1 ? "" : "s"}); not submitted by the app.`);
        reply({ recorded: true, stage: "applying" });
      },
    },
    {
      method: "GET",
      re: /^\/api\/fill$/,
      fn: ({ req, res, url }) => {
        if (!tokenOk(req)) return sendJson(res, 401, { error: "Pairing token missing or wrong; copy it from Settings, Resume and answers." });
        const ref = jobRefFromUrl(url.searchParams.get("url") ?? "");
        const job = ref ? state.store.jobByExternal(ref.source, ref.externalId) : undefined;
        const pack: FillPack = {
          ...fillFacts(job),
          job: job ? { id: job.id, title: job.title, company: job.company, link: `http://${req.headers.host}/job/${job.id}` } : null,
          checks: job ? checksFor(job) : [],
          pay: job ? payLine(job) : null,
        };
        sendJson(res, 200, pack);
      },
    },
    {
      method: "POST",
      re: /^\/materials\/ai$/,
      fn: ({ res, form }) => {
        const model = form.get("model") ?? "";
        state.config.ai.enabled = form.has("enabled");
        if ((AI_MODELS as readonly string[]).includes(model)) state.config.ai.model = model;
        persistConfig();
        flash = state.config.ai.enabled ? `Claude drafts are on (${state.config.ai.model}).` : "Claude drafts are off.";
        redirect(res, "/materials");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/resume$/,
      fn: ({ res, form }) => {
        const text = (form.get("resume") ?? "").replace(/\r\n/g, "\n");
        if (text.length > 200_000) throw new Refused("materials", "The resume is over 200,000 characters.");
        state.resume = text;
        if (state.persist) saveResume(text);
        rescoreAll();
        flash = "Resume saved. Your jobs are being scored by it.";
        redirect(res, "/materials");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/letter$/,
      fn: ({ res, form }) => {
        const text = (form.get("letter") ?? "").replace(/\r\n/g, "\n");
        if (text.length > LETTER_LIMIT) throw new Refused("materials", `The letter is over ${LETTER_LIMIT.toLocaleString("en-US")} characters.`);
        state.store.saveOwnLetter(text);
        flash = text.trim() ? "Letter saved; new cover notes follow it." : "No letter kept; cover notes are written from your resume and answers.";
        redirect(res, "/materials#letter");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/resume-source$/,
      fn: ({ res, form }) => {
        if (form.get("source") === "file") {
          const file = (form.get("file") ?? "").trim().replace(/^"|"$/g, "");
          if (!isAbsolute(file) || !/\.(tex|md|txt)$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) {
            throw new Refused("materials", "Give the full path of an existing .tex, .md or .txt resume file.");
          }
          state.config.resume.file = file;
        } else state.config.resume.file = null;
        resumeCache = undefined;
        persistConfig();
        rescoreAll();
        flash = `${state.config.resume.file ? "Reading your resume from its file now." : "Using the resume kept here."} Your jobs are being scored by it.`;
        redirect(res, "/materials");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/version$/,
      fn: ({ res, form }) => {
        const id = Number(form.get("id")) || undefined;
        if (id && form.get("delete") === "1") {
          state.store.deleteResumeVersion(id);
          flash = "Version deleted; sent records keep its name.";
          return redirect(res, "/materials");
        }
        const name = (form.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
        let content = (form.get("content") ?? "").replace(/\r\n/g, "\n");
        if (!id && !content.trim()) content = resumeText();
        if (!name) throw new Refused("materials", "A version name is required.");
        if (content.length > 200_000) throw new Refused("materials", "The version is over 200,000 characters.");
        if (state.store.resumeVersions().some((v) => v.name === name && v.id !== id)) {
          throw new Refused("materials", "Another version already has that name.");
        }
        state.store.saveResumeVersion({ id, name, content });
        flash = `Saved resume version "${name}".`;
        redirect(res, "/materials");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/answer$/,
      fn: ({ res, form }) => {
        const id = Number(form.get("id")) || undefined;
        if (id && form.get("delete") === "1") {
          state.store.deleteAnswer(id);
          flash = "Answer deleted.";
          return redirect(res, "/materials");
        }
        const question = (form.get("question") ?? "").trim().slice(0, 500);
        const answer = (form.get("answer") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
        if (!question) throw new Refused("materials", "A question is required.");
        state.store.saveAnswer({ id, question, answer });
        flash = "Answer bank saved.";
        redirect(res, backFrom(form, "/materials#answers"));
      },
    },
    {
      method: "POST",
      re: /^\/materials\/story$/,
      fn: ({ res, form }) => {
        const id = Number(form.get("id")) || undefined;
        if (id && form.get("delete") === "1") {
          state.store.deleteStory(id);
          flash = "Story deleted.";
          return redirect(res, "/materials#stories");
        }
        const input = storyInput(form.get("title") ?? "", form.get("body") ?? "", form.getAll("theme"));
        if (typeof input === "string") throw new Refused("materials", input);
        if (!id && state.store.stories().length >= MAX_STORIES) throw new Refused("materials", `No more than ${MAX_STORIES} stories are kept.`);
        flash = state.store.saveStory({ ...input, id }) ? "Story saved." : "That story is no longer there.";
        redirect(res, "/materials#stories");
      },
    },
    {
      method: "POST",
      re: /^\/materials\/question$/,
      fn: ({ res, form }) => {
        if (form.get("restore") === "1") state.store.restoreFormQuestions();
        else state.store.dismissFormQuestion(form.get("key") ?? "");
        redirect(res, backFrom(form, "/materials#asked"));
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/stage$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        const stage = form.get("stage") ?? "";
        const job = state.store.getJob(id);
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        if (stage !== "new" && !(STAGES as readonly string[]).includes(stage)) throw new Refused("job", "Unknown stage.");
        const back = form.get("back") ?? `/job/${id}`;
        const why = form.get("why");
        const note = stage === "dismissed" && isPassReason(why) ? passNote(why) : form.get("note")?.trim() || undefined;
        const also = stage === "dismissed" && form.get("places") ? placesOf(job).map((j) => j.id) : [];
        undoable(
          id,
          back,
          stage === "new" ? "Back in Jobs" : stage === "dismissed" ? "Moved to Not for me" : STAGE_LABELS[stage as Stage],
          () => {
            for (const one of [id, ...also]) state.store.setStage(one, stage as Stage | "new", note, undefined, { followUpDays: state.config.followUpDays });
          },
          also,
        );
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/form$/,
      fn: async ({ res }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        try {
          const form = await fetchJobForm(job, { userAgent: state.config.fetch.userAgent });
          state.store.saveJobForm(job.id, form);
          const open = cleanQuestions(readForm(form, fillFacts(job)).filter((f) => f.state === "answer").map((f) => f.label));
          if (open.length) state.store.recordFormQuestions(open, { page: `${job.source}:${job.externalId}`, company: job.company });
        } catch (e) {
          flash = `The form's questions could not be read: ${(e as Error).message}. You can still paste them below.`;
        }
        redirect(res, `/job/${job.id}#form`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/notes$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        if (!state.store.getJob(id)) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const date = form.get("nextActionAt") ?? "";
        state.store.updateApplication(id, {
          notes: (form.get("notes") ?? "").slice(0, 20_000),
          nextActionAt: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
        });
        flash = "Notes saved.";
        redirect(res, `/job/${id}`);
      },
    },
    {
      method: "POST",
      re: /^\/mail\/read$/,
      fn: ({ res, form }) => {
        const message = (form.get("message") ?? "").trim();
        if (!message) {
          flash = "Paste the email to read it.";
          return redirect(res, "/pipeline#mail");
        }
        const matches = matchApplications(message, mailCandidates());
        send(res, 200, mailPreviewPage(page("pipeline"), message, readMail(message), matches, openRounds()));
      },
    },
    {
      method: "POST",
      re: /^\/mail\/apply$/,
      fn: ({ res, form }) => {
        // The list of the other applications wins over the suggested ones when it was used.
        const id = Number(form.get("other") || form.get("job"));
        const app = mailCandidates().find((a) => a.jobId === id);
        // The page with these choices came from a pasted message, so it is made again rather than gone back to.
        const again = (why: string) => {
          const message = (form.get("message") ?? "").trim();
          refuse(why);
          send(res, 400, mailPreviewPage(page("pipeline"), message, readMail(message), matchApplications(message, mailCandidates()), openRounds(), form));
        };
        if (!app) return again("Pick the application the email is about.");
        const record = form.get("record") ?? "";
        if (record === "rejected") {
          state.store.setStage(id, "rejected", "Read from their email.");
          state.store.saveRejection(id, readRejection(form.get("message") ?? ""));
          flash = "Marked rejected.";
        } else if (record === "applied") {
          if (app.stage !== "saved" && app.stage !== "applying") {
            flash = `Nothing changed: this application is already at ${STAGE_LABELS[app.stage]}.`;
          } else {
            state.store.setStage(id, "applied", "They confirmed receiving it.", undefined, { followUpDays: state.config.followUpDays });
            flash = "Marked applied.";
          }
        } else if (record === "assessment" || record === "interview") {
          const test = record === "assessment";
          const parsed = parseInterview(test ? new URLSearchParams({ date: form.get("date") ?? "", time: form.get("time") ?? "", zone: form.get("zone") ?? "", kind: record, minutes: "60" }) : form);
          if (typeof parsed === "string") return again(test ? "Enter the date and time the assessment is due." : parsed);
          flash = state.store.interviews(id).some((i) => (i.kind === "assessment") === test && i.at === parsed.at) ? `That ${record} is already recorded.` : addRound(id, parsed);
        } else if (/^(?:move|cancel)-\d+$/.test(record)) {
          const round = state.store.interviews(id).find((i) => i.id === Number(record.split("-")[1]));
          if (!round) return again("That interview is on another application. Pick that application, or another thing to record.");
          if (record.startsWith("cancel")) {
            state.store.setInterviewOutcome(id, round.id, "cancelled");
            flash = "Marked cancelled.";
          } else {
            const parsed = parseInterview(form);
            if (typeof parsed === "string") return again(parsed);
            const told = readMail(form.get("message") ?? "").round;
            const { zone: _, ...kept } = round;
            flash = changeRound(id, round.id, { ...kept, at: parsed.at, ...(parsed.zone ? { zone: parsed.zone } : {}), minutes: told?.minutes ?? round.minutes, location: parsed.location || round.location });
          }
        } else {
          return again("Pick what to record.");
        }
        redirect(res, `/job/${id}`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/interviews$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const parsed = parseInterview(form);
        if (typeof parsed === "string") {
          refuse(parsed);
          return redirect(res, `/job/${job.id}#interviews`);
        }
        flash = addRound(job.id, parsed);
        redirect(res, `/job/${job.id}#interviews`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/interviews\/(\d+)$/,
      fn: ({ res, form }, m) => {
        const jobId = Number(m[1]);
        const id = Number(m[2]);
        if (form.get("action") === "remove") {
          if (!state.store.removeInterview(jobId, id)) return send(res, 404, errorPage(page("job"), 404, "Interview not found."));
          flash = "Interview removed.";
        } else if (form.get("action") === "change") {
          const parsed = parseInterview(form);
          if (typeof parsed === "string") {
            refuse(parsed);
            return redirect(res, `/job/${jobId}#interviews`);
          }
          flash = changeRound(jobId, id, parsed);
          if (!flash) return send(res, 404, errorPage(page("job"), 404, "Interview not found."));
        } else if (form.get("action") === "questions") {
          const questions = parseQuestions(form.get("asked") ?? "");
          if (!state.store.setInterviewQuestions(jobId, id, questions)) return send(res, 404, errorPage(page("job"), 404, "Interview not found."));
          flash = questions.length ? `Saved ${questions.length} question${questions.length === 1 ? "" : "s"}.` : "Questions cleared.";
        } else {
          const outcome = form.get("outcome") ?? "";
          if (outcome !== "" && !(outcome in INTERVIEW_OUTCOMES)) throw new Refused("job", "Unknown outcome.");
          if (!state.store.setInterviewOutcome(jobId, id, (outcome || null) as InterviewOutcome | null)) return send(res, 404, errorPage(page("job"), 404, "Interview not found."));
          flash = outcome ? `Marked ${INTERVIEW_OUTCOMES[outcome as InterviewOutcome].toLowerCase()}.` : "Outcome cleared.";
        }
        redirect(res, `/job/${jobId}#interviews`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/stated-pay$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        if (form.get("action") === "remove") {
          flash = state.store.removeStatedPay(job.id) ? "Pay figure removed." : "There was no pay figure to remove.";
          return redirect(res, `/job/${job.id}#pay-ask`);
        }
        const parsed = parseStatedPay(form.get("told") ?? "");
        if (typeof parsed === "string") refuse(parsed);
        else {
          state.store.saveStatedPay(job.id, parsed);
          flash = `Recorded that you told them ${rangeText(parsed.low, parsed.high)}.`;
        }
        redirect(res, `/job/${job.id}#pay-ask`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/told$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const parsed = parseSaid(form);
        if (typeof parsed === "string") refuse(parsed);
        else {
          state.store.saveSaid(job.id, parsed);
          flash = parsed ? "Saved what they told you." : "Cleared what they told you.";
        }
        redirect(res, form.get("back") === "call" ? `/call/${job.id}` : `/job/${job.id}#told`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/offer$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        if (form.get("action") === "remove") {
          flash = state.store.removeOffer(job.id) ? "Offer removed." : "There was no offer to remove.";
          return redirect(res, `/job/${job.id}#offer`);
        }
        const parsed = parseOffer(form);
        if (typeof parsed === "string") {
          refuse(parsed);
          return redirect(res, `/job/${job.id}#offer`);
        }
        const isNew = !state.store.offer(job.id);
        state.store.saveOffer(job.id, parsed);
        const next = stageAfterOffer(state.store.application(job.id)?.stage);
        if (next) state.store.setStage(job.id, next, "Offer recorded.");
        flash = `${isNew ? "Offer saved" : "Offer updated"}${next ? " and the job moved to Offer" : ""}. Compare offers on Applications.`;
        redirect(res, `/job/${job.id}#offer`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/decision$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        const d = currentDecision(state.store.applicationHistories());
        const own = form.get("kind") === "asked" ? d?.offers.find((x) => x.offer.jobId === id) : undefined;
        const other = form.get("kind") === "told" ? d?.others.find((r) => r.history.jobId === id) : undefined;
        const note = own && !own.askedAt ? askedNote(own.offer.deadline!, own.until) : other && !other.toldAt ? toldNote(d!.deadline) : undefined;
        flash = note && state.store.addNote(id, note) ? "Noted on the timeline." : "Nothing was noted.";
        redirect(res, "/pipeline#decide");
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/followed-up$/,
      fn: ({ res, form }, m) => {
        const back = form.get("back") === "/pipeline" ? "/pipeline" : "/today";
        const days = state.config.followUpDays || 7;
        const id = Number(m[1]);
        const message = `Follow-up recorded, back on ${dayText(nextWorkday(addDays(localDay(), days)))}`;
        if (!undoable(id, back, message, () => !!state.store.recordFollowUp(id, days))) flash = "That job is not at a stage to follow up on.";
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/snooze$/,
      fn: ({ res, form }, m) => {
        const days = Number(form.get("days"));
        if (![3, 7, 14].includes(days)) throw new Refused("today", "Snooze for 3, 7 or 14 days.");
        const id = Number(m[1]);
        if (!undoable(id, "/today", `Snoozed for ${days} days`, () => !!state.store.snooze(id, days))) flash = "That job is not in your applications.";
        redirect(res, "/today");
      },
    },
    {
      method: "POST",
      re: /^\/undo$/,
      fn: ({ res, form }) => {
        const move = lastMove;
        if (!move || form.get("move") !== String(move.id)) {
          flash = "Nothing was undone: only the latest one-click change can be taken back.";
          return redirect(res, "/");
        }
        lastMove = undefined;
        flash = move.restore() ? `Undone. ${move.message}` : "It has changed since, so nothing was undone.";
        redirect(res, move.back);
      },
    },
    {
      method: "POST",
      re: /^\/goal$/,
      fn: ({ res, form }) => {
        const n = Number(form.get("weeklyGoal"));
        if (!Number.isInteger(n) || n < 0 || n > 200) {
          refuse("The weekly goal is a whole number from 0 (no goal) to 200.");
        } else {
          state.config.weeklyGoal = n;
          persistConfig();
          flash = n ? `Weekly goal: ${n} applications.` : "Weekly goal turned off.";
        }
        redirect(res, "/today");
      },
    },
    {
      method: "GET",
      re: /^\/today$/,
      fn: async ({ res, url }) => {
        await askPeople();
        const days = [1, 3, 7].includes(Number(url.searchParams.get("days"))) ? Number(url.searchParams.get("days")) : 1;
        const digest = todayDigest(days);
        const queue = queueFrom(days === 1 ? digest : todayDigest(1));
        const look = queue[0]?.look;
        const ctx = page("today");
        send(
          res,
          200,
          todayPage(ctx, {
            digest,
            // The queue always covers the past day; the full lists cover the period picked there.
            queue,
            days,
            listsOpen: url.searchParams.has("days"),
            senderName: senderName(),
            toTell: storiesAhead(digest),
            streak: goalStreak(weeksOf(), state.config.weeklyGoal),
            waiting: undecidedIds().filter((id) => !queue.some((i) => i.jobId === id)).length,
            checked: !!state.store.lastRun("", true),
            missed: checkNote(),
            peopleWeek: peopleWeekText(peopleNow?.value),
            guide: guideNow(),
            onceOpen: url.searchParams.get("list") === "once",
            needsSponsorship: state.profile.needsSponsorship,
            knows: look ? knowsFn()(look.company) : 0,
            places: look ? placesOf(look).length : 0,
            inResume: inResume(),
            toApply: applyList().length,
            setup: setupSteps({
              contact: contactReady(state.profile.contact),
              titles: state.profile.targetTitles.length,
              resume: !!resumeText().trim(),
              sources: watchedSources(state.config).length,
              needsSponsorship: state.profile.needsSponsorship,
              sponsorData: state.store.h1bLoaded(),
              people: state.store.contactTotal() > 0,
              peopleHref: peopleOn() ? "/people/#data" : undefined,
              answers: state.store.answerBank().length,
              alerts: state.config.notify,
            }),
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/today\/done$/,
      fn: ({ res, form }) => {
        const key = form.get("key") ?? "";
        const how = form.get("how") === "later" ? "later" : "done";
        const item = queueFrom(todayDigest(1)).find((i) => i.key === key);
        if (!item) {
          flash = "That was already off the list.";
          return redirect(res, "/today");
        }
        const id = item.jobId;
        const kind = how === "later" ? "aside" : item.done.kind;
        if (id !== undefined && kind === "applied") {
          undoable(id, "/today", STAGE_LABELS.applied, () => state.store.setStage(id, "applied", undefined, undefined, { followUpDays: state.config.followUpDays }));
        } else if (id !== undefined && kind === "no-response") {
          undoable(id, "/today", STAGE_LABELS.ghosted, () => state.store.setStage(id, "ghosted"));
        } else if (kind === "all-no-response") {
          closeSilent("/today");
        } else if (id !== undefined && kind === "followed-up") {
          undoable(id, "/today", "Follow-up recorded", () => !!state.store.recordFollowUp(id, state.config.followUpDays || 7));
        } else {
          const before = state.store.meta("today_aside") ?? "{}";
          state.store.setMeta("today_aside", JSON.stringify(setAside(asideNow(), key, how, localDay())));
          const after = state.store.meta("today_aside");
          flash = how === "later" ? `Back in 3 days: ${item.title}.` : `Done: ${item.title}.`;
          lastMove = {
            id: ++moves,
            back: "/today",
            message: flash,
            restore: () => {
              if (state.store.meta("today_aside") !== after) return false;
              state.store.setMeta("today_aside", before);
              return true;
            },
          };
        }
        redirect(res, "/today");
      },
    },
    {
      method: "GET",
      re: /^\/ask$/,
      fn: ({ res, url }) => {
        if (!state.config.ai.enabled) return send(res, 404, errorPage(page("ask"), 404, html`Claude is turned off. Turn it on under <a href="/materials">Resume and answers</a>.`));
        const job = jobAsked(url.searchParams.get("from"));
        send(res, 200, askPage(page("ask"), { turns: chat, outside: madeChanges(state.store).filter((c) => c.outside), job: job && { id: job.id, name: `${job.title} at ${job.company}` } }));
      },
    },
    {
      method: "POST",
      re: /^\/ask$/,
      fn: async ({ res, form }) => {
        const question = (form.get("q") ?? "").trim().slice(0, 2000);
        const back = askBack(form);
        if (!state.config.ai.enabled || !question) return redirect(res, back);
        if (chat.some((t) => t.answer === undefined)) {
          flash = "Claude is still answering your last question.";
          return redirect(res, back);
        }
        const earlier = chat.flatMap((t) => (t.failed ? [] : [{ question: t.question, answer: t.answer! }]));
        const turn: (typeof chat)[number] = { id: ++turns, question, looked: [], suggestions: [], changes: [] };
        chat = [...chat, turn].slice(-30);
        try {
          const reply = await (state.chat ?? chatRunner(state.config.ai))(chatPrompt(question, earlier, jobAsked(form.get("from"))?.id));
          // Read again from what Claude asked for, never taken from what it says.
          for (const use of reply.used) {
            const change = isChangeTool(use.name) ? planChange(state.store, use.name, use.input) : undefined;
            if (!change || typeof change === "string" || turn.changes.length >= 10 || turn.changes.some((c) => c.ask === change.ask)) continue;
            turn.changes.push(change);
            turn.suggestions.push({ jobId: change.jobId, ask: change.ask, done: change.done, state: "open" });
          }
          turn.looked = lookedAt(reply.used.map((u) => u.name));
          turn.answer = reply.text;
        } catch (e) {
          turn.failed = true;
          turn.answer = e instanceof Error ? e.message : "Claude could not answer.";
        }
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/ask\/do$/,
      fn: ({ res, form }) => {
        const turn = chat.find((t) => String(t.id) === form.get("turn"));
        const n = Number(form.get("n"));
        const s = turn?.suggestions[n];
        const change = turn?.changes[n];
        const what = form.get("do");
        if (s && change && s.state === "open") {
          if (what === "yes") {
            s.change = makeChange(state.store, state.config, change, false).id;
            s.state = "done";
          } else if (what === "no") s.state = "no";
        } else if (s && s.state === "done" && what === "undo") {
          if (undoChange(state.store, s.change)?.undone) s.state = "undone";
          else flash = "That job has changed since, so nothing was undone.";
        }
        redirect(res, askBack(form));
      },
    },
    {
      method: "POST",
      re: /^\/ask\/undo$/,
      fn: ({ res, form }) => {
        const r = undoChange(state.store, Number(form.get("change")));
        flash = r?.undone ? `Taken back: ${r.change.done}` : "That job has changed since, so nothing was undone.";
        redirect(res, askBack(form));
      },
    },
    {
      method: "POST",
      re: /^\/ask\/new$/,
      fn: ({ res, form }) => {
        chat = chat.filter((t) => t.answer === undefined);
        redirect(res, askBack(form));
      },
    },
    {
      method: "GET",
      re: /^\/guide$/,
      fn: ({ res, url }) => {
        if (!guideOn()) return send(res, 404, errorPage(page("inbox"), 404, "No guide is set. Name its files under guide.files in the app's config.json."));
        const query = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
        const guide = guideNow();
        const shown = guide ? searchGuide(guide.sections, query) : [];
        send(res, 200, guidePage(page("guide"), { guide, shown, section: shown.find((x) => x.id === url.searchParams.get("section")) ?? shown[0], query }));
      },
    },
    {
      method: "POST",
      re: /^\/checklist$/,
      fn: ({ res, form }) => {
        const key = form.get("key") ?? "";
        const on = form.get("on") === "1";
        const once = form.get("kind") === "once";
        const guide = guideNow();
        if (!(once ? guide?.once : guide?.daily)?.some((i) => i.key === key)) flash = "That is no longer on the list in your guide file.";
        else if (!once) state.store.setMeta(TICKS, withTick(ticksOn(state.store.meta(TICKS), localDay()), key, on, localDay()));
        else {
          try {
            if (!tickInFile(state.config.guide.files[0]!, key, on)) flash = "Your guide file could not be changed.";
          } catch {
            flash = "Your guide file could not be changed. It may be open in another program.";
          }
        }
        redirect(res, `/today${once ? "?list=once" : ""}#checklist`);
      },
    },
    {
      method: "GET",
      re: /^\/find$/,
      fn: ({ req, res, url }) => {
        const query = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
        const hits = findAnything(query, { jobs: () => state.store.listJobs({ includeInactive: true, text: askedWords(query).join(" ") || query }), pages: pageLinks(peopleOn(), guideOn(), state.config.ai.enabled), people: query ? state.store.connections() : [], stageLabel: (st) => STAGE_LABELS[st] });
        if (/\bapplication\/json\b/.test(req.headers.accept ?? "")) return sendJson(res, 200, hits.slice(0, 6));
        send(res, 200, findPage(page("find"), query, hits));
      },
    },
    {
      method: "GET",
      re: /^\/call$/,
      fn: ({ res, url }) => {
        const query = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
        const rows = findCalls(state.store.applicationHistories(), query);
        send(res, 200, callsPage(page("call"), query, rows.slice(0, 30), rows.length));
      },
    },
    {
      method: "GET",
      re: /^\/call\/(\d+)$/,
      fn: ({ res }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("call"), 404, "Job not found."));
        const aliases = state.config.employerAliases;
        send(
          res,
          200,
          callPage(page("call"), {
            job,
            application: state.store.application(job.id),
            questions: callQuestions(job, state.profile, state.store.said(job.id)),
            said: state.store.said(job.id),
            advice: adviceFor(job),
            statedPay: state.store.statedPay(job.id),
            freeTimes: scheduleFor(new URLSearchParams()).text,
            interviews: state.store.interviews(job.id),
            people: state.store.contactsAt(job.company, aliases),
            history: historyFor(job),
            stories: storiesForJob(state.store.stories(), job, state.profile).matches.slice(0, 3).map((x) => x.story),
            referees: refereeStates(state.store.referees(), state.store.refereeUses()).filter((s) => s.referee.status === "agreed"),
            notes: state.store.stageEvents(job.id).flatMap((e) => (e.note?.startsWith(CALL_NOTE_PREFIX) ? [{ at: e.at, note: e.note }] : [])),
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/call\/(\d+)\/note$/,
      fn: ({ res, form }, m) => {
        const id = Number(m[1]);
        const note = (form.get("note") ?? "").replace(/\s+/g, " ").trim().slice(0, CALL_NOTE_LIMIT);
        flash = note && state.store.addNote(id, `${CALL_NOTE_PREFIX}${note}`) ? "Call noted on the timeline." : "Nothing was noted.";
        redirect(res, `/call/${id}`);
      },
    },
    {
      method: "GET",
      re: /^\/references$/,
      fn: ({ res }) => send(res, 200, referencesPage(page("pipeline"), refereeStates(state.store.referees(), state.store.refereeUses()))),
    },
    {
      method: "POST",
      re: /^\/references$/,
      fn: ({ res, form }) => {
        const id = form.has("id") ? Number(form.get("id")) : undefined;
        const parsed = parseReferee(form);
        if (typeof parsed === "string") refuse(parsed);
        else if (id === undefined && state.store.referees().length >= MAX_REFEREES) refuse(`The list holds ${MAX_REFEREES} references.`);
        else flash = state.store.saveReferee(parsed, id) ? `Saved ${parsed.name}.` : "That reference is no longer on the list.";
        redirect(res, "/references");
      },
    },
    {
      method: "POST",
      re: /^\/references\/(\d+)\/remove$/,
      fn: ({ res }, m) => {
        flash = state.store.removeReferee(Number(m[1])) ? "Reference removed." : "That reference was not on the list.";
        redirect(res, "/references");
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/reference$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const referee = state.store.referees().find((r) => r.id === Number(form.get("referee")));
        if (!referee) flash = "Pick a reference from your list.";
        else if (form.get("action") === "remove") flash = state.store.removeRefereeUse(referee.id, job.id) ? `No longer recorded for ${referee.name}.` : "Nothing to undo.";
        else if (referee.status !== "agreed") flash = `${referee.name} has not agreed yet.`;
        else flash = state.store.addRefereeUse(referee.id, job.id, localDay()) ? `Recorded that you gave ${referee.name} as a reference.` : "Already recorded.";
        redirect(res, `/job/${job.id}#references`);
      },
    },
    {
      method: "GET",
      re: /^\/pipeline$/,
      fn: ({ res, url }) => {
        const pay = (o: OfferRow) => {
          if (!state.store.lcaLoaded()) return undefined;
          const job = state.store.getJob(o.jobId);
          return job ? (payBenchmark(job, state.store.lcaGroups(job.company, state.config.employerAliases)) ?? null) : undefined;
        };
        const offers = state.store.offers().map((o) => ({ offer: o, pay: pay(o) }));
        const histories = state.store.applicationHistories();
        const rows = applicationRows(state.store, state.config, state.profile, histories);
        send(
          res,
          200,
          applicationsPage(page("pipeline"), {
            rows,
            board: url.searchParams.get("view") === "board",
            toSave: rows.some((r) => ["saved", "applying", "applied", "screening", "interviewing", "offer"].includes(r.job.stage!))
              ? []
              : sortJobs(onePerRole(withoutMuted(state.store.listJobs({ minScore: leastFit() }), state.config).filter((j) => !j.stage && j.score && fitsUser(j))), "fit").slice(0, 5),
            offers,
            closing: closeout(histories),
            decision: currentDecision(histories),
            contacts: new Map(histories.flatMap((h) => (h.contactName ? [[h.jobId, h.contactName] as const] : []))),
            senderName: senderName(),
            startBy: state.profile.startBy,
          }),
        );
      },
    },
    {
      method: "GET",
      re: /^\/apply$/,
      fn: ({ res, url }) => send(res, 200, applyRunPage(page("pipeline"), applyRun(url.searchParams.get("job"), url.searchParams.get("sent")))),
    },
    {
      // Not through page(): a waiting message belongs to the next page opened, not to this look.
      method: "GET",
      re: /^\/apply\/progress$/,
      fn: ({ res, url }) => send(res, 200, applyProgress(frame("pipeline"), applyRun(url.searchParams.get("job")))),
    },
    {
      method: "POST",
      re: /^\/apply\/tailor$/,
      fn: ({ res, form }) => {
        const list = applyList();
        const one = list.find((j) => j.id === Number(form.get("job")));
        const at = one ?? list.find((j) => j.id === Number(form.get("at")));
        const why = cannotTailor();
        if (form.has("stop")) {
          saveQueue(stopWaiting(tailorQueue()));
          flash = "Stopping after the resume being tailored now.";
        } else if (why) flash = why.text;
        else {
          const asked = one ? [one] : form.get("job") ? [] : list.filter((j) => !j.score?.blocked && !hasTailored(j.id));
          saveQueue(addToQueue(tailorQueue(), asked.map((j) => j.id)));
          void runTailoring();
        }
        redirect(res, at ? `/apply?job=${at.id}` : "/apply");
      },
    },
    {
      method: "GET",
      re: /^\/compare$/,
      fn: ({ res, url }) => {
        const choices = state.store
          .listJobs({ includeInactive: true, stages: ["saved", "applying"] })
          .filter((j) => !j.closedAt);
        const asked = new Set(url.searchParams.getAll("job").map(Number));
        const picked = choices.filter((j) => asked.has(j.id));
        const chosen = (asked.size ? picked : choices).slice(0, COMPARE_MOST);
        send(res, 200, comparePage(page("pipeline"), { choices, chosen, needsSponsorship: state.profile.needsSponsorship, knows: knowsFn() }));
      },
    },
    {
      method: "GET",
      re: /^\/searches$/,
      fn: ({ res, url }) => {
        const all = state.store.listJobs({ stages: ["new"] });
        const edit = Number(url.searchParams.get("edit"));
        const tuning = { suggestions: exclusions(), ignored: ignoredTerms().length };
        send(res, 200, searchesPage(page("searches"), searchCounts(withoutMuted(all, state.config)), edit ? state.store.getSearch(edit) : undefined, DEFAULT_SPEC, tuning, state.config.mutedCompanies));
      },
    },
    {
      method: "POST",
      re: /^\/searches\/suggest$/,
      fn: ({ res, form }) => {
        const action = form.get("action");
        const back = form.get("back") === "/decide" ? "/decide" : "/searches";
        if (action === "reset") {
          state.store.setMeta("tuning_ignored", "");
          return redirect(res, "/searches");
        }
        // Only a term that is currently suggested can be applied.
        const found = exclusions().find((s) => s.term === form.get("term"));
        if (!found) return redirect(res, back);
        if (action === "ignore") {
          state.store.setMeta("tuning_ignored", [...ignoredTerms(), found.term].join(", "));
        } else if (action === "avoid") {
          state.profile = { ...state.profile, avoidKeywords: [...state.profile.avoidKeywords, found.term] };
          if (state.persist) saveProfile(state.profile);
          rescoreAll();
          flash = `Added "${found.term}" to avoid keywords. Your jobs are being scored again.`;
        } else if (action === "exclude") {
          const id = Number(form.get("searchId"));
          const search = found.searches.some((s) => s.id === id) ? state.store.getSearch(id) : undefined;
          if (!search) throw new Refused("searches", "Pick a saved search.");
          state.store.saveSearch({ ...search, spec: { ...search.spec, exclude: [...search.spec.exclude, found.term] } });
          flash = `"${found.term}" is now excluded from ${search.name}.`;
        } else {
          throw new Refused("searches", "Unknown action.");
        }
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/searches\/keep$/,
      fn: ({ res, form }) => {
        const name = (form.get("name") ?? "").trim().slice(0, 80);
        const text = (form.get("q") ?? "").trim();
        const country = COUNTRY_NAMES.find((c) => c === form.get("country")) ?? "";
        if (!name || (!text && !country)) throw new Refused("inbox", "Give the tab a name and at least one filter.");
        // Made while another tab was open, it narrows that tab, as the list on screen did.
        const from = state.store.getSearch(Number(form.get("search")) || 0)?.spec ?? { ...DEFAULT_SPEC, hideBlocked: false };
        const plain = [from.plain, text].filter(Boolean).join(", ");
        if (plain.length > 300) throw new Refused("inbox", "That filter is too long to keep. Shorten it and try again.");
        try {
          const id = state.store.saveSearch({ name, enabled: true, spec: { ...from, plain, country: country || from.country } });
          flash = `Kept as the tab "${name}".`;
          redirect(res, `/?search=${id}`);
        } catch {
          throw new Refused("inbox", "You already have a tab with that name.");
        }
      },
    },
    {
      method: "POST",
      re: /^\/searches\/save$/,
      fn: ({ res, form }) => {
        const name = (form.get("name") ?? "").trim().slice(0, 80);
        if (!name) throw new Refused("searches", "A search needs a name.");
        const maxAge = Number(form.get("maxAgeDays"));
        const sources = form.getAll("sources").filter((s): s is SourceKind => [...ATS_KINDS, ...FEED_KINDS].includes(s as never));
        const spec: SearchSpec = {
          keywords: splitList(form.get("keywords")),
          titleKeywords: splitList(form.get("titleKeywords")),
          exclude: splitList(form.get("exclude")),
          remoteOnly: form.has("remoteOnly"),
          maxAgeDays: form.get("maxAgeDays") && Number.isFinite(maxAge) ? Math.max(0, maxAge) : null,
          minScore: Math.max(0, Math.min(100, Number(form.get("minScore")) || 0)),
          hideBlocked: form.has("hideBlocked"),
          sponsorEvidence: form.has("sponsorEvidence"),
          closingSoon: form.has("closingSoon"),
          capExempt: form.has("capExempt"),
          maxOfficeDays: optionalNumber(form.get("maxOfficeDays"), 5),
          maxTravel: optionalNumber(form.get("maxTravel"), 100),
          hideOnCall: form.has("hideOnCall"),
          minPay: optionalNumber(form.get("minPay"), 10_000_000) || null,
          hideMismatch: form.has("hideMismatch"),
          permanentOnly: form.has("permanentOnly"),
          plain: (form.get("plain") ?? "").trim().slice(0, 300),
          country: COUNTRY_NAMES.find((c) => c === form.get("country")) ?? "",
          sources,
        };
        const before = state.store.getSearch(Number(form.get("id")) || 0);
        const had = before && matchCount(before.id);
        let id: number;
        try {
          id = state.store.saveSearch({ id: before?.id, name, enabled: form.has("enabled"), spec });
        } catch {
          throw new Refused("searches", "A search with that name already exists.");
        }
        const count = matchCount(id);
        const after = JSON.stringify(state.store.getSearch(id));
        canTakeBack("/searches", `Saved "${name}": ${plural(count, "match", "matches")}${had === undefined ? "" : had === count ? ", as before" : ` now, ${had} before`}.`, () => {
          if (JSON.stringify(state.store.getSearch(id)) !== after) return false;
          if (before) state.store.saveSearch(before);
          else state.store.deleteSearch(id);
          return true;
        });
        redirect(res, "/searches");
      },
    },
    {
      method: "POST",
      re: /^\/searches\/(\d+)\/delete$/,
      fn: ({ res }, m) => {
        const gone = state.store.getSearch(Number(m[1]));
        if (gone) {
          state.store.deleteSearch(gone.id);
          canTakeBack("/searches", `Deleted the search "${gone.name}".`, () => {
            // Its name may be taken by a newer search.
            if (state.store.listSearches().some((s) => s.name === gone.name)) return false;
            state.store.saveSearch(gone);
            return true;
          });
        }
        redirect(res, "/searches");
      },
    },
    {
      method: "GET",
      re: /^\/sources$/,
      fn: async ({ res, url }) => {
        const open = state.store.openCountByListing();
        const boardRuns = state.config.boards.map((board) => {
          const key = listingKey(board);
          const problem = boardProblem(key, board.company ?? board.token, state.store.runStreak(key));
          return { board, key, open: open.get(key) ?? 0, last: state.store.lastRun(key), problem };
        });
        const feedRuns = FEED_KINDS.map((kind) => ({ kind, name: FEED_NAMES[kind], hours: FEED_MIN_INTERVAL_HOURS[kind], enabled: !!state.config.feeds[kind]?.enabled, last: state.store.lastRun(kind) }));
        const pauses = state.store.pauses();
        const paused = Object.keys(pauses).filter((s) => pausedNow(pauses, s)).map((s) => ({ service: sourceName(s), until: pauses[s]!.until }));
        const q = (url.searchParams.get("discover") ?? "").trim().slice(0, 80);
        let discovered: SourcesData["discovered"];
        if (q) discovered = { query: q, ...(await lookUpCompany(state.store, q, { userAgent: state.config.fetch.userAgent })) };
        const h1b = { years: state.store.h1bYears(), files: listH1bFiles(), busy: h1bBusy };
        const quarters = state.store.lcaQuarters();
        const lca = { years: state.store.lcaSummary().map((y) => ({ ...y, quarters: quarters[y.year] ?? [] })), files: listLcaFiles(), newer: newerQuarterLikely(quarters) };
        send(res, 200, sourcesPage(page("sources"), { missed: checkNote(), paused, config: state.config, boardRuns, feedRuns, discovered, h1b, lca, uk: state.store.ukSponsorsLoaded(), ie: state.store.iePermitsLoaded() }));
      },
    },
    {
      method: "POST",
      re: /^\/boards\/add$/,
      fn: ({ res, form }) => {
        const ats = form.get("ats") ?? "";
        const token = (form.get("token") ?? "").trim();
        if (!ATS_KINDS.includes(ats as AtsKind) || !validToken(ats as AtsKind, token)) {
          throw new Refused("sources", "Pick an ATS and a board token made of letters, digits, dots, dashes or underscores (Recruitee: lowercase letters, digits and dashes).");
        }
        const key = listingKey({ ats: ats as AtsKind, token });
        if (!state.config.boards.some((b) => listingKey(b) === key)) {
          state.config.boards.push({ ats: ats as AtsKind, token, company: (form.get("company") ?? "").trim().slice(0, 80) || undefined });
          persistConfig();
          flash = `Watching ${key}. Press Refresh now to fetch it.`;
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/boards\/remove$/,
      fn: ({ res, form }) => {
        const key = form.get("key") ?? "";
        const at = state.config.boards.findIndex((b) => listingKey(b) === key);
        const [board] = at < 0 ? [] : state.config.boards.splice(at, 1);
        if (board) {
          persistConfig();
          canTakeBack("/sources", `No longer watching ${atEnd(board.company ?? board.token)}. The jobs it brought in stay.`, () => {
            if (state.config.boards.some((b) => listingKey(b) === key)) return false;
            state.config.boards.splice(at, 0, board);
            persistConfig();
            return true;
          });
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/feeds\/switch$/,
      fn: ({ res, form }) => {
        const kind = FEED_KINDS.find((k) => k === form.get("kind"));
        if (!kind) throw new Refused("sources", "No such feed.");
        const enabled = form.get("on") === "1";
        state.config = { ...state.config, feeds: { ...state.config.feeds, [kind]: { ...(state.config.feeds[kind] ?? feedDefaults(kind, state.profile.countries)), enabled } } };
        persistConfig();
        flash = enabled ? `${FEED_NAMES[kind]} is on. Press Refresh now to fetch it.` : `${FEED_NAMES[kind]} is off. The jobs it brought in stay.`;
        redirect(res, "/sources#feeds");
      },
    },
    {
      method: "POST",
      re: /^\/company\/mute$/,
      fn: ({ res, form }) => {
        const name = (form.get("name") ?? "").replace(/\s+/g, " ").trim();
        if (!name || name.length > 200) throw new Refused("companies", "Give a company name of up to 200 characters.");
        const back = form.get("back") ?? "/searches#hidden";
        const hide = form.get("hide") === "1";
        const before = state.config.mutedCompanies;
        const setTo = (mutedCompanies: string[]) => {
          state.config = { ...state.config, mutedCompanies };
          persistConfig();
          return true;
        };
        setTo(setMuted(state.config, name, hide));
        canTakeBack(back, hide ? `${name} is hidden.` : `${name} is shown again.`, () => setTo(before));
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/alias$/,
      fn: ({ res, form }, match) => {
        const job = state.store.getJob(Number(match[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "No such job."));
        const employer = (form.get("employer") ?? "").replace(/\s+/g, " ").trim();
        if (employer.length > 200) throw new Refused("job", "Employer name is too long.");
        const aliases = { ...state.config.employerAliases };
        for (const k of Object.keys(aliases)) if (k.toLowerCase() === job.company.toLowerCase()) delete aliases[k];
        if (employer) aliases[job.company] = employer;
        state.config = { ...state.config, employerAliases: aliases };
        persistConfig();
        // Only this company's jobs are matched under the new name.
        rescore([job.id, ...state.store.employerJobs(companyKeys(job.company, undefined)).map((x) => x.job.id)]);
        redirect(res, `/job/${job.id}`);
      },
    },
    {
      method: "GET",
      re: /^\/insights$/,
      fn: ({ res }) => {
        const histories = state.store.applicationHistories();
        const insights = computeInsights(histories, { staleDays: state.config.staleDays });
        const yields = keep("yields", () => sourceYields(watchedSources(state.config), state.store.listingJobs(), histories, { alertScore: state.config.alertScore }));
        const reads = state.store.requirementReads().map((r) => ({ ...r, requirements: readRequirements(r.output) }));
        const goal = state.config.weeklyGoal;
        const weeks = weeksOf();
        const seen = keep("market", () => {
          const open = withoutMuted(state.store.listJobs({}), state.config);
          return { pay: marketPay(open, state.profile.minSalary), market: market(open, state.profile), titles: titleIdeas(open, state.profile, titlesIgnored()) };
        });
        send(
          res,
          200,
          progressPage(page("insights"), {
            insights: { ...insights, stale: withoutNews(histories, state.config.staleDays).stale },
            staleDays: state.config.staleDays,
            gaps: skillGaps(reads, state.profile, resumeText()),
            yields: { rows: yields, alertScore: state.config.alertScore },
            questions: questionBank(state.store.allInterviews()),
            ended: endings(histories, state.store.rejections()),
            wording: keep("wording", wording),
            stories: state.store.stories(),
            review: buildReview(histories, { goal }),
            goal,
            streak: goalStreak(weeks, goal),
            weeks: weeks.slice(0, WEEKS_SHOWN).reverse(),
            ...seen,
            titlesIgnored: titlesIgnored().length,
            minSalary: state.profile.minSalary,
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/insights\/no-response$/,
      fn: ({ res }) => {
        closeSilent("/insights");
        redirect(res, "/insights");
      },
    },
    {
      method: "POST",
      re: /^\/insights\/title$/,
      fn: ({ res, form }) => {
        const action = form.get("action");
        if (action === "reset") state.store.setMeta("titles_ignored", "");
        else {
          // Only a title that is offered right now can be taken.
          const idea = titleIdeas(withoutMuted(state.store.listJobs({}), state.config), state.profile, titlesIgnored()).find((t) => t.title === form.get("title"));
          if (idea && action === "ignore") state.store.setMeta("titles_ignored", [...titlesIgnored(), idea.title].join(", "));
          else if (idea && action === "add") {
            state.profile = normalizeProfile({ ...state.profile, targetTitles: [...state.profile.targetTitles, idea.title] });
            if (state.persist) saveProfile(state.profile);
            rescoreAll();
            flash = `Now looking for "${idea.title}" too. Your jobs are being scored again. You can take it out in Settings.`;
          }
        }
        redirect(res, "/insights#market");
      },
    },
    {
      method: "GET",
      re: /^\/export\/follow-ups\.ics$/,
      fn: ({ res }) => {
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="job-follow-ups.ics"' });
        const applyBy = state.store.listJobs({ stages: ["saved", "applying"] }).flatMap((j) => {
          const d = jobDeadline(j);
          return d ? [{ jobId: j.id, title: j.title, company: j.company, date: d.date, url: j.url }] : [];
        });
        const decideBy = state.store.offers().flatMap((o) => (o.deadline && o.stage === "offer" ? [{ jobId: o.jobId, title: o.title, company: o.company, date: o.deadline, url: state.store.getJob(o.jobId)?.url ?? "" }] : []));
        res.end(followUpsIcs(state.store.followUps(), Date.now(), state.store.allInterviews(), applyBy, decideBy));
      },
    },
    {
      method: "GET",
      re: /^\/export\/applications\.csv$/,
      fn: ({ res }) => {
        const rows = state.store
          .applicationHistories()
          .sort((a, b) => (b.appliedAt ?? b.updatedAt).localeCompare(a.appliedAt ?? a.updatedAt))
          .map((h) => [h.company, h.title, h.stage, h.appliedAt ? dayOf(h.appliedAt) : "", dayOf(h.updatedAt), h.nextActionAt ?? "", h.score ?? "", h.source, h.visa, h.jobId]);
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="applications.csv"' });
        res.end(toCsv(["company", "title", "stage", "applied", "updated", "follow_up", "score", "source", "visa_signal", "job_id"], rows));
      },
    },
    {
      method: "GET",
      re: /^\/company$/,
      fn: ({ res, url }) => {
        const name = (url.searchParams.get("name") ?? "").trim().slice(0, 200);
        const aliases = state.config.employerAliases;
        const alias = aliasFor(name, aliases);
        const keys = companyKeys(name, alias);
        const rows = state.store.employerJobs(keys);
        const contacts = state.store.contactsAt(name, aliases);
        if (!rows.length && !contacts.length) return send(res, 404, errorPage(page("companies"), 404, "Nothing is stored for that company."));
        const ids = new Set(rows.map((x) => x.job.id));
        send(
          res,
          200,
          companyPage(page("companies"), {
            name,
            view: companyView(
              rows,
              state.store.listingSince(),
              Date.now(),
              rows.filter((r) => state.store.said(r.job.id)?.sponsorship === "no").map((r) => r.job.title),
            ),
            allRoles: url.searchParams.get("roles") === "all",
            needsSponsorship: state.profile.needsSponsorship,
            muted: muteChecker(state.config)(name),
            contacts,
            interviews: state.store.allInterviews().filter((i) => ids.has(i.jobId)),
            sponsor: sponsorRecord(name),
            uk: rows.some((r) => !r.job.closedAt && countriesOf(r.job.locationText).includes("United Kingdom")) ? { found: ukSponsor(name) } : undefined,
            ie: rows.some((r) => !r.job.closedAt && inIreland(r.job.locationText)) ? { found: iePermits(name) } : undefined,
            watched: watchChecker(watchedNames(), aliases)(name),
          }),
        );
      },
    },
    {
      method: "GET",
      re: /^\/companies$/,
      fn: async ({ res, url }) => {
        await askPeople();
        const companies = state.store.companySummaries();
        const byFresh = url.searchParams.get("sort") === "new";
        if (byFresh) companies.sort((a, b) => b.fresh - a.fresh || b.best - a.best);
        const h1bLoaded = state.store.h1bLoaded();
        const seen = companies.map((c) => employerKey(c.company)).filter((k) => k.length >= 3);
        const watched = (key: string) => seen.some((k) => key === k || key.startsWith(`${k} `));
        const leaders = h1bLoaded ? state.store.topSponsors({ naicsPrefixes: ["51", "54"], limit: 120 }).filter((l) => !watched(l.key)).slice(0, 40) : [];
        const filers = state.store.lcaLoaded() ? filersFor(companies.map((c) => c.company)) : undefined;
        const suggested = toWatch();
        const finds = state.store.boardFinds();
        const boards = { found: openFinds(finds, state.config), none: new Set(finds.filter((f) => !f.board).map((f) => f.key)), waiting: boardsWanted(state.store, state.config, suggested, filers ?? []).length, looking };
        send(res, 200, companiesPage(page("companies"), { filers: filers?.slice(0, 40), boards, companies, needsSponsorship: state.profile.needsSponsorship, leaders, h1bLoaded, knows: knowsFn(), contactTotal: state.store.contactTotal(), watch: suggested.slice(0, WATCH_LIMIT), watchIgnored: watchIgnored().length, targets: peopleNow?.value.targets, byFresh, all: url.searchParams.has("all") }));
      },
    },
    {
      method: "POST",
      re: /^\/companies\/boards\/find$/,
      fn: ({ res }) => {
        if (!looking) {
          const filers = state.store.lcaLoaded() ? filersFor(state.store.companySummaries().map((c) => c.company)) : [];
          const next = boardsWanted(state.store, state.config, toWatch(), filers).slice(0, FIND_LIMIT);
          const now = (looking = { done: 0, of: next.length, found: 0 });
          void findBoards(state.store, state.config, state.profile, withClues(state.store, state.config, next), {
            onStep: (done, f) => {
              now.done = done;
              if (f.board) now.found++;
            },
          })
            .then(
              (r) => void (flash = [`Looked up ${plural(r.asked, "employer")} and found ${plural(r.found, "job board")}.`, refusedText(r.refused)].filter(Boolean).join(" ")),
              (err: Error) => void (flash = `The search for job boards stopped: ${err.message}`),
            )
            .finally(() => void (looking = undefined));
        }
        redirect(res, "/companies#sponsors");
      },
    },
    {
      method: "POST",
      re: /^\/companies\/boards$/,
      fn: ({ res, form }) => {
        const refuse = form.get("refuse");
        const found = openFinds(state.store.boardFinds(), state.config);
        if (refuse) {
          const f = found.find((x) => x.key === refuse);
          if (f) state.store.refuseBoardFind(f.key);
          if (f) flash = `${f.board.company} won't be offered for ${f.name} again.`;
        } else {
          const keys = new Set(form.getAll("follow"));
          const picked = found.filter((f) => keys.has(f.key));
          for (const f of picked) followFind(state.store, state.config, f);
          if (picked.length) {
            persistConfig();
            flash = `Following ${plural(picked.length, "more company", "more companies")}. Their jobs come in with the next check, or press Refresh now.`;
          } else flash = "Tick at least one board to follow it.";
        }
        redirect(res, "/companies#sponsors");
      },
    },
    {
      method: "POST",
      re: /^\/companies\/watch$/,
      fn: ({ res, form }) => {
        if (form.get("action") === "reset") state.store.setMeta("watch_ignored", "");
        else {
          // Only an employer that is currently suggested can be turned down.
          const found = toWatch().find((s) => s.key === form.get("key"));
          if (found) state.store.setMeta("watch_ignored", [...watchIgnored(), found.key].join(", "));
        }
        redirect(res, "/companies");
      },
    },
    {
      method: "POST",
      re: /^\/applications\/import$/,
      fn: ({ res, form }) => {
        const csv = form.get("csv") ?? "";
        const parsed = parseApplications(csv);
        if (!parsed.headerFound || (!parsed.rows.length && !parsed.skipped.length)) {
          refuse("No applications found: it needs a header row with a company column and a job title column, then one row per application.");
          return redirect(res, "/pipeline");
        }
        const confirmed = form.get("confirm") === "yes";
        const outcomes = state.store.importApplications(parsed.rows, { dryRun: !confirmed });
        if (!confirmed) return send(res, 200, importPreviewPage(page("pipeline"), csv, outcomes, parsed));
        const added = outcomes.filter((o) => o.result !== "tracked").length;
        flash = `Imported ${added} application${added === 1 ? "" : "s"}; ${outcomes.length - added} already in your applications, ${parsed.skipped.length} rows skipped.`;
        redirect(res, "/pipeline");
      },
    },
    {
      method: "POST",
      re: /^\/contacts\/import$/,
      fn: ({ res, form }) => {
        if (peopleOn()) return fromPeople(res);
        let parsed: ReturnType<typeof parseContactsAny>;
        try {
          parsed = parseContactsAny(form.get("csv") ?? "");
        } catch (e) {
          refuse(`No contacts imported: ${(e as Error).message}.`);
          return redirect(res, "/companies#contacts");
        }
        const { rows, skipped } = parsed;
        if (!rows.length) {
          refuse("No contacts found: the CSV needs a header row with a name (or first and last name) column and a company column.");
          return redirect(res, "/companies#contacts");
        }
        const replace = parsed.exchange || form.get("replace") === "yes";
        if (!replace && state.store.contactSource() === "exchange") {
          refuse("Your contacts came from another tool's export, which is the whole list. Tick \"Replace all contacts\" to switch to this CSV instead.");
          return redirect(res, "/companies#contacts");
        }
        const r = state.store.importContacts(rows, parsed.exchange ? "exchange" : "csv", { replace });
        flash = `Contacts: ${r.added} added, ${r.updated} updated${r.removed ? `, ${r.removed} removed` : ""}${skipped ? `, ${skipped} rows without a name or company skipped` : ""}.`;
        redirect(res, "/companies#contacts");
      },
    },
    {
      method: "POST",
      re: /^\/contacts\/remove$/,
      fn: ({ res, form }) => {
        if (peopleOn()) return fromPeople(res);
        if (form.get("confirm") !== "yes") {
          flash = "Tick the box to confirm removing your contacts.";
          return redirect(res, "/companies#contacts");
        }
        flash = `Removed ${state.store.removeContacts()} contacts.`;
        redirect(res, "/companies#contacts");
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/referral$/,
      fn: ({ res, form }, m) => {
        const job = state.store.getJob(Number(m[1]));
        if (!job) return send(res, 404, errorPage(page("job"), 404, "Job not found."));
        const contact = form.get("offer")
          ? state.store.referralOffer(job.id)
          : state.store.contactsAt(job.company, state.config.employerAliases).find((c) => c.id === Number(form.get("contact")));
        if (!contact) throw new Refused("job", "That contact is not listed at this company.");
        const app = state.store.application(job.id);
        state.store.setStage(job.id, app?.stage ?? "saved", referralAskNote(contact.name));
        const due = nextWorkday(addDays(localDay(), 5));
        if (!app?.nextActionAt) state.store.updateApplication(job.id, { nextActionAt: due });
        flash = `Noted on the timeline; follow-up set for ${dayText(due)} if none was set.`;
        redirect(res, `/job/${job.id}`);
      },
    },
    {
      method: "POST",
      re: /^\/job\/(\d+)\/referrer$/,
      fn: ({ res }, m) => {
        const id = Number(m[1]);
        const offer = state.store.referralOffer(id);
        if (offer) {
          state.store.removeReferralOffer(id);
          flash = `${offer.name}'s offer is off this job.`;
          lastMove = {
            id: ++moves,
            back: `/job/${id}#people`,
            message: flash,
            restore: () => {
              if (state.store.referralOffer(id)) return false;
              state.store.saveReferralOffer(id, offer, offer.addedAt);
              return true;
            },
          };
        }
        redirect(res, `/job/${id}#people`);
      },
    },
    {
      method: "GET",
      re: /^\/decide$/,
      fn: ({ res }) => {
        const later = putOffNow();
        const off = (id: number) => id in later;
        const waiting = undecided().jobs;
        const get = (id: number) => state.store.getJob(id);
        const make = () => {
          const r = newRound(waiting, off, localDay());
          const text = JSON.stringify(r);
          if (text !== state.store.meta("decide_round")) state.store.setMeta("decide_round", text);
          return r;
        };
        const old = readRound(state.store.meta("decide_round"));
        // Yesterday's round is not picked up again: today's best may be others.
        let round = old?.day === localDay() ? old : make();
        let now = roundState(round, get, off);
        // Until the first choice it follows the scores, so a better job that came in since is not missed.
        const untouched = now.of === now.left.length;
        if (untouched && waiting.some((j) => !off(j.id))) now = roundState((round = make()), get, off);
        const inRound = new Set(round.ids);
        const job = now.left[0];
        send(
          res,
          200,
          decidePage(page("inbox"), {
            round: now,
            waiting: waiting.filter((j) => !inRound.has(j.id) && !off(j.id)).length,
            needsSponsorship: state.profile.needsSponsorship,
            knows: knowsFn(),
            places: job ? placesOf(job) : [],
            suggestions: now.left.length ? [] : exclusions(),
            toApply: applyList().length,
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/decide\/more$/,
      fn: ({ res }) => {
        const later = putOffNow();
        state.store.setMeta("decide_round", JSON.stringify(newRound(undecided().jobs, (id) => id in later, localDay())));
        redirect(res, "/decide");
      },
    },
    {
      method: "POST",
      re: /^\/decide\/later$/,
      fn: ({ res, form }) => {
        const job = state.store.getJob(Number(form.get("job")));
        if (!job) return send(res, 404, errorPage(page("inbox"), 404, "Job not found."));
        const before = state.store.meta("decide_later") ?? "{}";
        const after = JSON.stringify(putOffOn(putOffNow(), job.id, localDay()));
        state.store.setMeta("decide_later", after);
        flash = `Back in ${DECIDE_DAYS} days: ${job.title} at ${atEnd(job.company)}.`;
        lastMove = {
          id: ++moves,
          back: "/decide",
          message: flash,
          restore: () => {
            if (state.store.meta("decide_later") !== after) return false;
            state.store.setMeta("decide_later", before);
            return true;
          },
        };
        redirect(res, "/decide");
      },
    },
    {
      method: "GET",
      re: /^\/practice$/,
      fn: ({ res, url }) => {
        const p = practiceNow(url.searchParams.get("job"));
        const question = p.all.find((q) => q.key === url.searchParams.get("q")) ?? p.list[0];
        const mine = question && p.done.get(question.key);
        send(
          res,
          200,
          practicePage(page("pipeline"), {
            question,
            next: question && p.list[(p.list.findIndex((q) => q.key === question.key) + 1) % Math.max(1, p.list.length)],
            list: p.list,
            done: p.done,
            today: localDay(),
            checked: url.searchParams.has("checked"),
            notes: question ? readAnswer(question.question, mine?.answer ?? "") : [],
            feedback: readFeedback(mine?.feedback),
            claude: state.config.ai.enabled,
            stories: question ? storiesForQuestion(question.question, state.store.stories()) : [],
            job: p.job,
            ahead: todayDigest(1).interviewsSoon.filter((i, at, all) => i.kind !== "assessment" && all.findIndex((x) => x.jobId === i.jobId && x.kind !== "assessment") === at),
            hidden: [...p.done.values()].filter((x) => x.hidden).length,
          }),
        );
      },
    },
    {
      method: "POST",
      re: /^\/practice$/,
      fn: async ({ res, form }) => {
        const p = practiceNow(form.get("job"));
        const what = form.get("do") ?? "";
        const job = p.job?.id;
        if (what === "show") {
          for (const x of p.done.values()) if (x.hidden) state.store.savePractice({ ...x, hidden: false });
          return redirect(res, "/practice");
        }
        if (what === "add") {
          const text = (form.get("question") ?? "").replace(/\s+/g, " ").trim().slice(0, QUESTION_LIMIT);
          const key = questionKey(text);
          if (!key) throw new Refused("pipeline", "Write the question first.");
          state.store.savePractice({ ...(p.done.get(key) ?? newPractised(key, text)), own: true, hidden: false });
          return redirect(res, practiceLink({ q: key, job }));
        }
        const question = p.all.find((q) => q.key === form.get("q"));
        if (!question) return send(res, 404, errorPage(page("pipeline"), 404, "That question is no longer in the list."));
        const mine = p.done.get(question.key) ?? newPractised(question.key, question.question);
        if (what === "hide") {
          state.store.savePractice({ ...mine, hidden: true });
          flash = "That question won't come up again. You can bring it back below the list.";
          return redirect(res, practiceLink({ job }));
        }
        const answer = (form.get("answer") ?? "").replace(/\r\n/g, "\n").trim().slice(0, ANSWER_LIMIT);
        // What Claude said belongs to the wording it read.
        const saved = { ...mine, answer, feedback: answer === mine.answer ? mine.feedback : null };
        if (isRating(what)) {
          const today = localDay();
          state.store.savePractice({ ...saved, rating: what, times: mine.times + 1, practisedAt: today, ...comesBack(what, mine.streak, today) });
          return redirect(res, practiceLink({ job }));
        }
        if (what !== "check" && what !== "claude") throw new Refused("pipeline", "Unknown action.");
        state.store.savePractice(saved);
        const back = `${practiceLink({ q: question.key, job, checked: true })}#question`;
        if (what === "claude" && answer) {
          if (!state.config.ai.enabled) flash = "Claude is off; turn it on under Resume and answers.";
          else if (practiceBusy) flash = "Claude is still reading your last answer.";
          else {
            practiceBusy = true;
            const about = p.job && question.jobId === p.job.id ? p.job : undefined;
            try {
              const feedback = await practiceFeedback(state.ai ?? cliRunner(state.config.ai), {
                question: question.question,
                answer,
                resume: resumeText(),
                stories: storiesText(state.store.stories()),
                job: about && { title: about.title, company: about.company, description: about.description },
              });
              // The answer may have been changed in another tab while Claude read it.
              const now = state.store.practised().get(question.key);
              if (now?.answer === answer) state.store.savePractice({ ...now, feedback });
            } catch (err) {
              flash = `Claude couldn't read it: ${(err as Error).message}`;
            } finally {
              practiceBusy = false;
            }
          }
        }
        redirect(res, back);
      },
    },
    {
      method: "POST",
      re: /^\/inbox\/seen$/,
      fn: ({ res, form }) => {
        state.store.setMeta("inbox_seen_at", new Date().toISOString());
        redirect(res, form.get("back") ?? "/");
      },
    },
    {
      method: "POST",
      re: /^\/h1b\/import$/,
      fn: ({ res }) => {
        h1bTask("H-1B import", () => importH1bFiles(state.store, listH1bFiles()));
        flash = flash ?? "Importing H-1B files. Reload in a moment.";
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/notify$/,
      fn: async ({ res, form }) => {
        if (form.has("test")) {
          const notice = { title: "Job Autopilot", body: "Notifications work. New matches will show up like this.", url: state.baseUrl };
          flash = await (state.notifier ?? desktopNotifier)(notice).then(
            () => "Sent a test notification.",
            (err: Error) => `The notification failed: ${err.message}`,
          );
        } else {
          state.config.notify = form.has("enabled");
          const hour = form.get("digestHour");
          state.config.digestHour = hour && /^\d{1,2}$/.test(hour) && Number(hour) <= 23 ? Number(hour) : null;
          persistConfig();
          flash = state.config.notify ? `Notifications are on for new jobs scoring ${state.config.alertScore}+.` : "Notifications are off.";
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/lca\/download$/,
      fn: ({ res }) => {
        if (!h1bBusy) {
          h1bBusy = true;
          flash = "Downloading visa filings from the Labor Department. This takes a few minutes; reload later.";
          void downloadLca(state.store, { userAgent: state.config.fetch.userAgent }, (l) => console.log(`[lca] ${l}`))
            .then(
              (r) => {
                if (r?.years.length) rescoreAll();
                const errors = r?.files.filter((f) => f.error) ?? [];
                flash = !r
                  ? "You already have the newest visa filings."
                  : `Visa filings: ${r.years.length ? `loaded FY${r.years.join(", FY")} (${r.employers.toLocaleString("en-US")} employers); jobs are being scored again` : "nothing loaded"}${errors.length ? `. Problems: ${errors.map((f) => `${f.file}: ${f.error}`).join("; ")}` : ""}.`;
              },
              (err: Error) => void (flash = `The visa filings could not be loaded: ${err.message}.`),
            )
            .finally(() => void (h1bBusy = false));
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/lca\/import$/,
      fn: ({ res }) => {
        if (!h1bBusy) {
          h1bBusy = true;
          flash = "Importing LCA files. This takes a minute or two per file; reload later.";
          void (async () => {
            try {
              const r = await importLcaFiles(state.store, listLcaFiles(), (l) => console.log(`[lca] ${l}`));
              if (r.years.length) rescoreAll();
              const errors = r.files.filter((f) => f.error);
              flash = `LCA import: ${r.years.length ? `loaded FY${r.years.join(", FY")} (${r.employers} employers); jobs are being scored again` : "nothing loaded"}${errors.length ? `. Problems: ${errors.map((f) => `${f.file}: ${f.error}`).join("; ")}` : ""}.`;
            } catch (err) {
              flash = `LCA import failed: ${(err as Error).message}`;
            } finally {
              h1bBusy = false;
            }
          })();
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/uk\/download$/,
      fn: ({ res }) => {
        if (!h1bBusy) {
          h1bBusy = true;
          flash = "Downloading the UK register from GOV.UK. Reload in a moment.";
          void downloadUkSponsors(state.store, { userAgent: state.config.fetch.userAgent })
            .then((n) => void (flash = `UK register loaded: ${n.toLocaleString("en-US")} names.`), (err: Error) => void (flash = `The UK register could not be loaded: ${err.message}.`))
            .finally(() => void (h1bBusy = false));
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/ie\/download$/,
      fn: ({ res }) => {
        if (!h1bBusy) {
          h1bBusy = true;
          flash = "Downloading the Irish permit figures. Reload in a moment.";
          void downloadIePermits(state.store, { userAgent: state.config.fetch.userAgent })
            .then((r) => void (flash = `Irish permits loaded: ${r.names.toLocaleString("en-US")} employers, ${r.period}.`), (err: Error) => void (flash = `The Irish permit figures could not be loaded: ${err.message}.`))
            .finally(() => void (h1bBusy = false));
        }
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/h1b\/download$/,
      fn: ({ res }) => {
        h1bTask("H-1B download", () => downloadH1b(state.store, [], { userAgent: state.config.fetch.userAgent }, (l) => console.log(`[h1b] ${l}`)));
        flash = flash ?? "Downloading H-1B approvals from USCIS. This takes about a minute a year; reload later.";
        redirect(res, "/sources");
      },
    },
    {
      method: "POST",
      re: /^\/refresh$/,
      fn: ({ res, req }) => {
        void refreshNow();
        flash = "Refresh started. Reload in a minute to see new jobs.";
        const ref = req.headers.referer;
        redirect(res, ref ? new URL(ref).pathname : "/");
      },
    },
    {
      method: "GET",
      re: /^\/settings\/people$/,
      fn: ({ res }) => {
        const folder = state.config.people.folder;
        send(res, 200, peopleSettingsPage(page("linkedin"), { folder, found: !!folder && existsSync(join(folder, "bridge.py")), contacts: state.store.contactTotal() }));
      },
    },
    {
      method: "GET",
      re: /^\/settings\/backup$/,
      fn: ({ res }) => {
        const folder = join(dataDir(), "backups");
        const second = state.config.backup.folder;
        const copies = state.persist ? fullCopies(dataDir()) : [];
        send(res, 200, backupPage(page("backup"), { available: state.persist, folder, copies, resumeFile: state.config.resume.file, second: second ? { folder: second, copies: personalCopies(second) } : undefined }));
      },
    },
    {
      method: "POST",
      re: /^\/settings\/backup$/,
      fn: ({ res }) => {
        if (state.persist) {
          try {
            const name = backupName(new Date());
            backupData({ dataDir: dataDir(), dest: join(dataDir(), "backups", name), projectRoot: PROJECT_ROOT });
            flash = "Backed up. The new copy is at the top of the list.";
          } catch (err) {
            flash = `The backup failed: ${(err as Error).message}`;
          }
        } else flash = "This copy of the app keeps no files to back up.";
        redirect(res, "/settings/backup");
      },
    },
    {
      method: "GET",
      re: /^\/profile$/,
      fn: ({ res }) => send(res, 200, profilePage(page("profile"), state.profile, inResume())),
    },
    {
      method: "POST",
      re: /^\/profile\/from-resume$/,
      fn: ({ res, form }) => {
        const found = missingFromProfile(state.profile.contact, resumeText());
        const names = Object.keys(found).map((k) => FOUND_NAMES[k as keyof typeof FOUND_NAMES]);
        if (names.length) {
          state.profile = normalizeProfile({ ...state.profile, contact: { ...state.profile.contact, ...found } });
          if (state.persist) saveProfile(state.profile);
        }
        flash = names.length ? `Copied from your resume: ${names.join(", ")}. Check them before you use them on a form.` : "Your resume has nothing that is missing here.";
        const from = form.get("back") ?? "";
        redirect(res, /^\/(today|apply\?job=\d+)$/.test(from) ? from : "/profile#contact");
      },
    },
    {
      method: "POST",
      re: /^\/profile$/,
      fn: ({ res, form }) => {
        const skills = (form.get("skills") ?? "")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .map((line) => {
            const w = /\*\s*([\d.]+)\s*$/.exec(line);
            const body = w ? line.slice(0, w.index) : line;
            const [name, ...aliases] = body.split("|").map((x) => x.trim()).filter(Boolean);
            return { name: name ?? "", aliases, weight: w ? Number(w[1]) : undefined };
          })
          .filter((s) => s.name);
        const num = (k: string) => {
          const v = form.get(k);
          return v && Number.isFinite(Number(v)) ? Number(v) : undefined;
        };
        state.profile = normalizeProfile({
          targetTitles: splitList(form.get("targetTitles")),
          skills,
          avoidKeywords: splitList(form.get("avoidKeywords")),
          locations: splitList(form.get("locations")),
          remote: form.get("remote"),
          countries: splitList(form.get("countries")),
          seniority: form.getAll("seniority").filter((l) => (LEVELS as readonly string[]).includes(l)),
          yearsExperience: num("yearsExperience"),
          minSalary: num("minSalary"),
          startBy: form.get("startBy"),
          needsSponsorship: form.has("needsSponsorship"),
          prefersEVerify: form.has("prefersEVerify"),
          authorizedToWork: form.get("authorizedToWork") === "yes" ? true : form.get("authorizedToWork") === "no" ? false : undefined,
          contact: Object.fromEntries(CONTACT_FIELDS.map((k) => [k, form.get(`c_${k}`) ?? ""])),
        });
        if (state.persist) saveProfile(state.profile);
        rescoreAll();
        flash = "Profile saved. Your jobs are being scored by it.";
        redirect(res, "/profile");
      },
    },
  ];

  const hostOk = (host: string | undefined, port: number) =>
    !!host && [`127.0.0.1:${port}`, `localhost:${port}`].includes(host.toLowerCase());

  /** The page of the app a form was sent from, to go back to it. */
  const cameFrom = (req: IncomingMessage): string | undefined => {
    const from = URL.canParse(req.headers.referer ?? "") ? new URL(req.headers.referer!) : undefined;
    return from && from.host === req.headers.host && routes.some((r) => r.method === "GET" && r.re.test(from.pathname)) ? from.pathname + from.search : undefined;
  };

  const readBody = (req: IncomingMessage, limit = 1_000_000): Promise<string> =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > limit) {
          reject(new Error("body too large"));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });

  /** The people pages keep no stage of their own for a job listed here: they read these, and change them below. */
  const stagesForPeople = () => ({ labels: STAGE_LABELS, countries: state.profile.countries, jobs: state.store.trackedJobs() });
  let stageUndo: { id: number; restore: () => boolean } | undefined;
  /** `{id, stage}` moves a job, `{undo}` takes the last such move back. A text answer says what was wrong. */
  const stageFromPeople = (body: string) => {
    let ask: { id?: unknown; stage?: unknown; undo?: unknown } | null;
    try {
      ask = JSON.parse(body) as typeof ask;
    } catch {
      ask = null;
    }
    counted = undefined;
    if (typeof ask?.undo === "number") {
      const back = stageUndo?.id === ask.undo && stageUndo.restore();
      stageUndo = undefined;
      return back ? stagesForPeople() : "This was changed again since, so it can't be undone here.";
    }
    const { id, stage } = ask ?? {};
    if (typeof id !== "number" || !Number.isSafeInteger(id) || !state.store.getJob(id)) return "Job not found.";
    if (stage !== "new" && !(STAGES as readonly unknown[]).includes(stage)) return "Unknown stage.";
    const before = state.store.moveCheckpoint(id);
    state.store.setStage(id, stage as Stage | "new", undefined, undefined, { followUpDays: state.config.followUpDays });
    const after = state.store.moveCheckpoint(id);
    stageUndo = { id: ++moves, restore: () => state.store.restoreCheckpoint(id, before, after) };
    return { ...stagesForPeople(), undo: stageUndo.id };
  };
  const servePeople = async (req: IncomingMessage, res: ServerResponse, url: URL, port: number): Promise<void> => {
    const opening = url.pathname === PEOPLE_PATH;
    const headers = { ...SECURITY_HEADERS, "cross-origin-resource-policy": "same-origin" };
    const fail = (status: number, message: string) => {
      res.writeHead(status, { ...headers, "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: message }));
    };
    const no = refusal(req.method ?? "", url.pathname, req.headers, port);
    if (no) return fail(403, no);
    const home = `http://127.0.0.1:${port}${PEOPLE_PATH}`;
    // Unsaved changes wait in the browser under one address, so the page is only ever opened at that one.
    if (opening && req.method === "GET" && req.headers.host?.toLowerCase().startsWith("localhost")) {
      res.writeHead(302, { ...headers, location: home });
      return void res.end();
    }
    let body: string | undefined;
    if (req.method === "POST") {
      if (Number(req.headers["content-length"] ?? 0) > PEOPLE_BODY_LIMIT) return fail(413, "That is too much to save at once.");
      try {
        body = await readBody(req, PEOPLE_BODY_LIMIT);
      } catch {
        return res.destroyed ? undefined : fail(413, "That is too much to save at once.");
      }
    }
    if (url.pathname === `${PEOPLE_PATH}stages`) {
      const answer = body === undefined ? stagesForPeople() : stageFromPeople(body);
      if (typeof answer === "string") return fail(400, answer);
      res.writeHead(200, { ...headers, "content-type": "application/json; charset=utf-8" });
      return void res.end(JSON.stringify(answer));
    }
    const ok = await peoplePages()!.pass({ method: req.method as "GET" | "POST", rest: url.pathname.slice(PEOPLE_PATH.length) + url.search, body }, res, headers, home, opening ? (text) => withShell(text, frame("people")) : undefined);
    // Something saved there may finish an entry on Today.
    if (req.method === "POST") peopleNow = undefined;
    if (ok) return;
    if (!opening) return fail(502, "The people pages aren't running.");
    send(res, 502, errorPage(page("people"), 502, html`The people pages didn't start. Check <a href="/settings/people">the people folder</a>, then try again. Nothing was lost.`));
  };

  const server = createServer(async (req, res) => {
    try {
      const addr = server.address();
      const port = addr && typeof addr === "object" ? addr.port : 0;
      if (!hostOk(req.headers.host, port)) return send(res, 421, "Misdirected request", "text/plain");
      const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
      const stat = STATIC[url.pathname];
      if (req.method === "GET" && stat) {
        let body = staticCache.get(stat.file);
        if (body === undefined) {
          body = readFileSync(join(PROJECT_ROOT, "src", "web", "static", stat.file), "utf8");
          staticCache.set(stat.file, body);
        }
        return send(res, 200, body, stat.type);
      }
      if (peopleOn() && url.pathname === PEOPLE_PATH.slice(0, -1) && req.method === "GET") {
        res.writeHead(302, { ...SECURITY_HEADERS, location: PEOPLE_PATH });
        return res.end();
      }
      if (peopleOn() && url.pathname.startsWith(PEOPLE_PATH)) return await servePeople(req, res, url, port);
      let form = new URLSearchParams();
      let json: unknown;
      if (req.method === "POST" && url.pathname.startsWith("/api/")) {
        // Token-authenticated JSON from the extension: no cookies are involved, so no CSRF token,
        // and the extension's own origin is expected here.
        if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return send(res, 415, "JSON only", "text/plain");
        try {
          json = JSON.parse((await readBody(req)) || "null");
        } catch {
          return send(res, 400, "Bad JSON", "text/plain");
        }
      } else if (req.method === "POST") {
        const origin = req.headers.origin;
        if (origin && !hostOk(origin.replace(/^https?:\/\//, ""), port)) return send(res, 403, "Cross-origin request refused", "text/plain");
        form = new URLSearchParams(await readBody(req));
        if (form.get("csrf") !== csrf) {
          // Usually a tab left open while the app restarted: back to that page, with what was typed.
          const from = origin ? cameFrom(req) : undefined;
          if (from) {
            refuse("The app restarted after this page was opened, so nothing was saved. Press the button again.");
            return req.headers["sec-fetch-mode"] === "navigate" ? redirect(res, from) : send(res, 403, "This form expired.", "text/plain");
          }
          return send(res, 403, errorPage(page("inbox"), 403, "This form expired (the app restarted). Go back, reload and try again."));
        }
      }
      if (req.method === "POST") counted = undefined;
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.re);
        if (m) return await r.fn({ req, res, url, form, json }, m);
      }
      // The names in the menu work as addresses too.
      const named = req.method === "GET" ? MENU_NAMES[url.pathname] : undefined;
      if (named) {
        res.writeHead(302, { ...SECURITY_HEADERS, location: named });
        return res.end();
      }
      send(res, 404, errorPage(page("inbox"), 404, "Page not found."));
    } catch (err) {
      if (err instanceof Refused) {
        const from = req.headers["sec-fetch-mode"] === "navigate" ? cameFrom(req) : undefined;
        if (!from) return send(res, 400, errorPage(page(err.nav), 400, err.message));
        refuse(err.message);
        return redirect(res, from);
      }
      console.error(err);
      if (!res.headersSent) send(res, 500, errorPage(page("inbox"), 500, "Something went wrong; details are in the terminal."));
      else res.end();
    }
  });

  const refreshIfDue = async (hours: number, now = Date.now()) =>
    !refreshing && checkDue(readState(state.store.meta(REFRESH_STATE)), readRunning(state.store.meta(REFRESH_RUNNING)), processRuns, hours, now) ? refreshNow() : undefined;

  const digestTick = async (now = new Date()): Promise<boolean> => {
    if (!digestDue({ hour: state.config.digestHour, notify: state.config.notify, lastDay: state.store.meta("digest_last_day"), now })) return false;
    const d = digestFrom(state.store, state.config, digestSince(state.store.meta("digest_last_at"), now.getTime()), now.getTime(), state.profile.startBy);
    state.store.setMeta("digest_last_day", localDay(now));
    state.store.setMeta("digest_last_at", now.toISOString());
    const notice = digestNotice(d, state.baseUrl ? `${state.baseUrl}today` : undefined);
    if (!notice) return false;
    await (state.notifier ?? desktopNotifier)(notice).catch((err: Error) => console.log(`[notify] ${err.message}`));
    return true;
  };

  server.on("close", () => (closed = true));

  return { server, csrf, refreshNow, refreshIfDue, digestTick, resumeTailoring };
}
