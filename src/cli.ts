#!/usr/bin/env node
// Command-line entry point: jap <command> [options]

import { reaches } from "./core/fitwords.ts";
import { withoutMuted } from "./core/muted.ts";
import { parseArgs } from "node:util";
import { DataFileError, initDataDir, loadConfig, loadProfile, loadResume, loadStoredResume, paths, saveConfig, dataDir, PROJECT_ROOT } from "./config.ts";
import { backupData, backupName, dailyBackup, fullCopies } from "./backup.ts";
import { personalCopy } from "./personalcopy.ts";
import { cliRunner } from "./ai/claude.ts";
import { kitInputHash, runKit, type Requirements } from "./ai/kit.ts";
import { ATS_KINDS, type AtsKind } from "./core/types.ts";
import { VISA_LABELS } from "./core/visa.ts";
import { DEFAULT_SPEC, matches } from "./core/search.ts";
import { Store } from "./db/store.ts";
import { REFRESH_STATE, refresh, seedSearches } from "./refresh.ts";
import { missedNote, readState } from "./core/refreshstate.ts";
import { boardsWanted, FIND_LIMIT, findBoards, lookUpCompany, unfollowedFilers, withClues, worthFollowing } from "./boardfinder.ts";
import { PROOF_TEXT } from "./core/boardmatch.ts";
import { listingKey, refusedText, validToken } from "./sources/ats.ts";
import { computeInsights } from "./core/insights.ts";
import { buildReview } from "./core/review.ts";
import { sourceYields } from "./core/sourceyield.ts";
import { downloadH1b, importH1bFiles, downloadIePermits, downloadLca, downloadUkSponsors, importLcaFiles, listH1bFiles, listLcaFiles, type H1bImportResult } from "./employers.ts";
import { LCA_PAGE } from "./sources/lca.ts";
import { desktopNotifier, matchNotice } from "./notify.ts";
import { openBrowser, whatRuns } from "./open.ts";
import { currentGuide } from "./guidefile.ts";
import { parsePeopleToday } from "./core/peopletoday.ts";
import { serveMcp } from "./mcp.ts";
import { PeoplePages } from "./people.ts";
import { digestFrom } from "./today.ts";
import { createApp, watchedSources } from "./web/server.ts";
import { digestNotice, digestSince, digestText } from "./core/digest.ts";
import { dayOf, localDay } from "./core/day.ts";
import { parseContactsAny } from "./core/contacts.ts";
import { parseApplications } from "./core/applications.ts";
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const HELP = `Job Autopilot: a local job-search radar.

Usage: node src/cli.ts <command> [options]

Commands
  init                         Create data/ with an example config and profile
  fetch [--only key] [--force] Fetch watched boards and feeds once, then re-score
  serve [--port n]             Start the web UI on 127.0.0.1 (refreshes every
        [--refresh hours]      server.refreshHours, or --refresh, when above 0);
        [--open]               --open also opens it in the browser
  discover <company>           Look for the company's board on every supported ATS
  find-boards [--limit n]      Look for the boards of employers worth following and of those
                               filing visas for your titles (default: 120 at a time);
                               the finds wait on the Companies page for you to follow
  add-board <ats> <token> [company]
                               Watch a board (ats: greenhouse | lever | ashby |
                               smartrecruiters | recruitee | workable | personio)
  mcp                          Let Claude Code use this app: a tool server on standard input and
                               output, started by Claude Code itself (see setup.md)
  digest [--days n] [--notify] What needs you today: follow-ups due, new matches, saved
                               jobs that closed, likely ghosted (default: since the
                               last digest, at most a week); --notify also shows it
                               as a desktop notification and marks it delivered
  insights                     Application funnel, response rates and likely-ghosted jobs
  ai-check                     Check that Claude Code answers on your subscription login
  ai-read [--min-score n] [--limit n]
                               Read requirements for the best open matches that lack a
                               current read (default: score 70+, 10 jobs, one at a time)
  h1b-download [year...]       Download USCIS H-1B employer data and load it (default:
                               the newest year, and any of the three before not loaded)
  h1b-import [file...]         Load H-1B Employer Data Hub exports (default: every
                               CSV in data/h1b), then re-score
  lca-download                 Download the newest year of employer visa filings (LCAs)
                               from the Labor Department, about 80 MB a quarter, and load
                               it, then re-score; does nothing when it is already loaded
  lca-import [file...]         Load LCA disclosure workbooks you saved (default: every
                               .xlsx in data/lca), then re-score
  uk-sponsors                  Download the UK register of licensed sponsors from GOV.UK
                               (about 11 MB), so UK jobs show whether the employer is on it
  ie-permits                   Download the employment permits Ireland issued by employer
                               (about 0.5 MB), so jobs in Ireland show the count
  contacts-import <file> [--replace]
                               Load people you know for referral asks: a LinkedIn
                               Connections.csv, any CSV with name and company columns,
                               or a job-autopilot-contacts/1 JSON file (which replaces
                               the whole list; --replace does the same for a CSV)
  applications-import <file> [--dry-run]
                               Add applications tracked elsewhere from a CSV with company
                               and job title columns (status, date applied, last update,
                               link, location and notes optional); tracked ones are kept
  list [--search name] [--limit n] [--all]
                               Print the best open matches (--all keeps jobs
                               blocked by work authorisation, and every country)
  stats                        Counts of stored jobs and the last fetches
  backup [folder]              Copy the database, settings, profile and tailored resumes to
                               a new folder (default: data/backups/<time>), app running or not

Data lives in data/ (or the folder in JAP_DATA_DIR); Git ignores it.`;

function openStore(): Store {
  return new Store(paths.db());
}

/** The day's automatic copy, before anything is changed. A failed copy is said and never stops the command. */
function backupToday(): void {
  // Read first: settings that can't be read must not become the day's copy.
  const { folder } = loadConfig().backup;
  loadProfile();
  try {
    dailyBackup({ dataDir: dataDir(), projectRoot: PROJECT_ROOT });
  } catch (err) {
    console.log(`The daily backup failed: ${(err as Error).message}`);
  }
  if (!folder) return;
  try {
    personalCopy({ dataDir: dataDir(), folder, projectRoot: PROJECT_ROOT });
  } catch (err) {
    console.log(`The copy of your applications failed: ${(err as Error).message}`);
  }
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  switch (cmd) {
    case "init": {
      const created = initDataDir();
      console.log(created.length ? `Created:\n  ${created.join("\n  ")}` : `Already set up in ${dataDir()}`);
      console.log("Next: edit data/profile.json and data/config.json, then run `npm run cli -- fetch`.");
      return 0;
    }
    case "fetch": {
      const { values } = parseArgs({ args: rest, options: { only: { type: "string", multiple: true }, force: { type: "boolean" } } });
      backupToday();
      const store = openStore();
      const config = loadConfig();
      seedSearches(store, config);
      const sum = await refresh(store, config, loadProfile(), { only: values.only, force: values.force, log: (l) => console.log(l), resume: loadResume(config) });
      for (const o of sum.outcomes) if (o.skipped) console.log(`${o.key}: skipped (${o.skipped})`);
      console.log(`Done: ${sum.added} new, ${sum.closed} closed, ${sum.failed} failed, ${sum.rescored} scored.`);
      const missed = values.only ? undefined : missedNote(readState(store.meta(REFRESH_STATE)));
      if (missed) console.log(missed);
      if (sum.newMatches.length) {
        console.log(`\nNew matches scoring ${config.alertScore}+:`);
        for (const j of sum.newMatches.slice(0, 15)) console.log(`  ${String(j.score?.total ?? "-").padStart(3)}  ${j.title} — ${j.company} [${j.locationText || "?"}]  #${j.id}`);
      }
      const notice = config.notify ? matchNotice(sum.newMatches) : undefined;
      if (notice) await desktopNotifier(notice).catch((err: Error) => console.log(`Notification failed: ${err.message}`));
      store.close();
      return sum.failed && sum.failed === sum.outcomes.filter((o) => !o.skipped).length ? 1 : 0;
    }
    case "mcp": {
      const { values } = parseArgs({ args: rest, options: { suggest: { type: "boolean" } } });
      // Only messages may go to standard output, and nothing here is worth another line there.
      console.log = console.error;
      const store = openStore();
      const config = loadConfig();
      const folder = config.people.folder;
      await serveMcp(
        {
          store,
          config,
          profile: loadProfile(),
          resume: () => loadResume(config),
          guide: () => currentGuide(store, config),
          people: async () => (folder ? parsePeopleToday(await new PeoplePages(folder).read("api/today", 4000)) : undefined),
        },
        values.suggest ? "suggest" : "do",
        process.stdin,
        process.stdout,
      );
      store.close();
      return 0;
    }
    case "serve": {
      const { values } = parseArgs({ args: rest, options: { port: { type: "string" }, refresh: { type: "string" }, open: { type: "boolean" } } });
      const config = loadConfig();
      const hours = numberOption("refresh", values.refresh, 0, 168) ?? config.server.refreshHours;
      const port = numberOption("port", values.port, 1, 65535) ?? config.server.port;
      const url = `http://127.0.0.1:${port}/`;
      const running = await whatRuns(url);
      if (running === "app" && values.open) {
        console.log(`Job Autopilot is already running on ${url}`);
        openBrowser(url + "today");
        return 0;
      }
      if (running !== "nothing") {
        console.error(running === "app" ? `Job Autopilot is already running on ${url}` : `Another program is using port ${port}. Close it, or set another server.port in data/config.json.`);
        return 1;
      }
      backupToday();
      const store = openStore();
      seedSearches(store, config);
      const app = createApp({ store, config, profile: loadProfile(), resume: loadStoredResume(), persist: true, baseUrl: url });
      await new Promise<void>((resolve) => app.server.listen(port, "127.0.0.1", resolve));
      console.log(`Job Autopilot on http://127.0.0.1:${port}  (Ctrl+C to stop)`);
      if (values.open) openBrowser(url + "today");
      // Every ten minutes: the daily digest, shown once a day after config.digestHour, and the job sources when due.
      const timer = setInterval(() => {
        try {
          backupToday();
        } catch (err) {
          // A settings file being edited at this moment: the app runs on with the settings it has.
          console.log((err as Error).message);
        }
        void app.digestTick();
        void app.refreshIfDue(hours);
      }, 600_000);
      void app.digestTick();
      void app.resumeTailoring();
      if (config.notify && config.digestHour !== null) console.log(`Daily digest after ${String(config.digestHour).padStart(2, "0")}:00.`);
      if (hours > 0) {
        void app.refreshIfDue(hours);
        console.log(`Refreshing when the last check is ${hours}h old, while running.`);
      }
      const stop = () => {
        clearInterval(timer);
        app.server.close();
        store.close();
        process.exit(0);
      };
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
      return await new Promise<number>(() => {});
    }
    case "ai-check": {
      const config = loadConfig();
      const run = cliRunner(config.ai);
      const started = Date.now();
      const out = await run({ system: "Reply only with the structured output.", prompt: "Reply with ok: true.", schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false } });
      console.log(`Claude Code answered in ${((Date.now() - started) / 1000).toFixed(1)} s with ${JSON.stringify(out)} (model ${config.ai.model}).`);
      console.log(config.ai.enabled ? "Drafts are on." : "Drafts are off: turn them on in the app under Settings, Resume and answers, or set ai.enabled in data/config.json.");
      return 0;
    }
    case "ai-read": {
      const { values } = parseArgs({ args: rest, options: { "min-score": { type: "string" }, limit: { type: "string" } } });
      const config = loadConfig();
      if (!config.ai.enabled) {
        console.error("Claude drafts are off. Set ai.enabled to true in data/config.json or turn them on in the app under Settings, Resume and answers.");
        return 1;
      }
      const store = openStore();
      const minScore = numberOption("min-score", values["min-score"], 0, 100) ?? 70;
      const limit = numberOption("limit", values.limit, 1) ?? 10;
      const have = store.requirementHashes();
      const k = { run: cliRunner(config.ai), model: config.ai.model, profile: loadProfile(), resume: loadResume(config), bank: store.answerBank() };
      const todo = withoutMuted(store.listJobs({}), config)
        .filter((j) => reaches(j, minScore) && have.get(j.id) !== kitInputHash("requirements", j, k))
        .slice(0, limit);
      console.log(`Reading requirements for ${todo.length} job(s) with ${config.ai.model}.`);
      let failed = 0;
      const done: number[] = [];
      for (const j of todo) {
        try {
          const r = await runKit("requirements", j, k);
          store.saveKitOutput(j.id, { kind: "requirements", inputHash: r.inputHash, model: config.ai.model, output: r.output });
          done.push(j.id);
          const req = r.output as Requirements;
          console.log(`  ${j.company} · ${j.title}: ${req.mustHave.length} must-have, ${req.niceToHave.length} nice-to-have, sponsorship ${req.sponsorship}`);
        } catch (err) {
          failed++;
          console.log(`  ${j.company} · ${j.title}: failed (${(err as Error).message})`);
          if (failed >= 2) break;
        }
      }
      if (done.length) store.rescoreAll(k.profile, { employerAliases: config.employerAliases, resume: k.resume, ids: done });
      store.close();
      return failed ? 1 : 0;
    }
    case "discover": {
      const name = rest.join(" ").trim();
      if (!name) return usage("discover needs a company name");
      const store = openStore();
      const { boards: found, refused } = await lookUpCompany(store, name, { userAgent: loadConfig().fetch.userAgent });
      store.close();
      if (refused.length) console.log(refusedText(refused));
      if (!found.length) console.log("No board found under the usual slugs. Look for the token in the company's careers URL.");
      for (const b of found) console.log(`${b.ats}\t${b.token}\t${b.jobCount} jobs\t-> add-board ${b.ats} ${b.token}`);
      return 0;
    }
    case "find-boards": {
      const { values } = parseArgs({ args: rest, options: { limit: { type: "string" } } });
      const config = loadConfig();
      const store = openStore();
      const profile = loadProfile();
      const filers = unfollowedFilers(store, config, profile, store.companySummaries().map((c) => c.company));
      const wanted = boardsWanted(store, config, worthFollowing(store, config), filers);
      const next = wanted.slice(0, numberOption("limit", values.limit, 1) ?? FIND_LIMIT);
      const run = await findBoards(store, config, profile, withClues(store, config, next), {
        onStep: (done, f) => {
          if (f.board) console.log(`${done}/${next.length}  ${f.name}: ${f.board.ats}:${f.board.token}, ${f.board.fits} of ${f.board.jobs} open jobs likely fit (${PROOF_TEXT[f.board.proof]})`);
        },
      });
      store.close();
      console.log(`Looked up ${run.asked} employers, found ${run.found} boards; ${wanted.length - run.asked} left to look up. Follow them on the Companies page, under H-1B sponsors.`);
      if (run.refused.length) console.log(refusedText(run.refused));
      return 0;
    }
    case "add-board": {
      const [ats, token, ...company] = rest;
      if (!ats || !token || !ATS_KINDS.includes(ats as AtsKind)) return usage(`add-board <${ATS_KINDS.join("|")}> <token> [company]`);
      if (!validToken(ats as AtsKind, token)) return usage(`"${token}" is not a valid ${ats} board token`);
      const config = loadConfig();
      const key = listingKey({ ats: ats as AtsKind, token });
      if (config.boards.some((b) => listingKey(b) === key)) {
        console.log(`Already watching ${key}`);
        return 0;
      }
      config.boards.push({ ats: ats as AtsKind, token, company: company.join(" ") || undefined });
      saveConfig(config);
      console.log(`Watching ${key}. Run fetch to load it.`);
      return 0;
    }
    case "list": {
      const { values } = parseArgs({ args: rest, options: { search: { type: "string" }, limit: { type: "string" }, all: { type: "boolean" } } });
      const store = openStore();
      let jobs = store.listJobs({ stages: ["new"] });
      if (!values.all) jobs = withoutMuted(jobs, loadConfig()).filter((j) => (values.search || !j.score?.abroad) && matches(j, DEFAULT_SPEC));
      if (values.search) {
        const s = store.listSearches().find((x) => x.name.toLowerCase() === values.search?.toLowerCase());
        if (!s) {
          store.close();
          return usage(`no saved search named "${values.search}"`);
        }
        jobs = jobs.filter((j) => matches(j, s.spec));
      }
      for (const j of jobs.slice(0, numberOption("limit", values.limit, 1) ?? 25)) {
        console.log(`${String(j.score?.total ?? "-").padStart(3)}  ${j.title} — ${j.company} [${j.locationText || "?"}] ${VISA_LABELS[j.visa.status]}  #${j.id}`);
      }
      store.close();
      return 0;
    }
    case "digest": {
      const { values } = parseArgs({ args: rest, options: { days: { type: "string" }, notify: { type: "boolean" } } });
      const store = openStore();
      const config = loadConfig();
      const now = new Date();
      const days = numberOption("days", values.days, 1, 30);
      const since = days ? new Date(now.getTime() - days * 86_400_000).toISOString() : digestSince(store.meta("digest_last_at"), now.getTime());
      const d = digestFrom(store, config, since, now.getTime(), loadProfile().startBy);
      console.log(digestText(d));
      if (values.notify) {
        store.setMeta("digest_last_day", localDay(now));
        store.setMeta("digest_last_at", now.toISOString());
        const notice = digestNotice(d);
        if (notice) await desktopNotifier(notice).catch((err: Error) => console.log(`Notification failed: ${err.message}`));
      }
      store.close();
      return 0;
    }
    case "insights": {
      const store = openStore();
      const config = loadConfig();
      const histories = store.applicationHistories();
      const ins = computeInsights(histories, { staleDays: config.staleDays });
      const yields = sourceYields(watchedSources(config), store.listingJobs(), histories, { alertScore: config.alertScore });
      store.close();
      const applied = ins.funnel[0]?.count ?? 0;
      console.log(ins.funnel.map((f) => `${f.label}: ${f.count}${f.key === "applied" || !applied ? "" : ` (${Math.round(f.rate * 100)}%)`}`).join("  ·  "));
      console.log(`Median days to first response: ${ins.medianDaysToResponse ?? "–"}`);
      for (const w of ins.stageWaits) console.log(`Median days ${w.from} to ${w.to}: ${w.median} (${w.cases})`);
      const review = buildReview(histories, { goal: config.weeklyGoal });
      if (review.reading.length) console.log(review.reading.join(" "));
      for (const w of review.weeks) console.log(`  week of ${w.week}: applied ${w.applied}, heard back ${w.heardBack}, interviews ${w.interviews}, offers ${w.offers}, rejections ${w.rejections}`);
      for (const [title, segs] of [["Score band", ins.byScore], ["Sponsorship signal", ins.bySponsorship], ["Source", ins.bySource], ["Resume version", ins.byResumeVersion], ["Posting age when applied", ins.byTiming]] as const) {
        if (!segs.length) continue;
        console.log(`\n${title}:`);
        for (const sg of segs) console.log(`  ${sg.label.padEnd(26)} applied ${String(sg.applied).padStart(3)}  heard back ${String(sg.responded).padStart(3)}  interviewed ${String(sg.interviewed).padStart(3)}`);
      }
      if (ins.stale.length) {
        console.log(`\nLikely ghosted (${config.staleDays}+ days unchanged):`);
        for (const h of ins.stale) console.log(`  #${h.jobId} ${h.title} — ${h.company} (since ${dayOf(h.updatedAt)})`);
      }
      if (yields.length) {
        console.log("\nBoards and feeds:");
        for (const y of yields) {
          console.log(`  ${y.name.padEnd(26)} seen ${String(y.listed).padStart(4)}  scored ${config.alertScore}+ ${String(y.matches).padStart(3)}  saved ${String(y.saved).padStart(3)}  applied ${String(y.applied).padStart(3)}  heard back ${String(y.responded).padStart(3)}`);
          if (y.note) console.log(`    ${y.note}`);
        }
      }
      return 0;
    }
    case "h1b-download":
    case "h1b-import": {
      const store = openStore();
      const config = loadConfig();
      let result: H1bImportResult;
      if (cmd === "h1b-download") {
        const years = rest.map(Number);
        if (!years.every((y) => Number.isInteger(y) && y > 2000 && y < 2100)) {
          store.close();
          return usage("give fiscal years, e.g. h1b-download 2025 2026");
        }
        result = await downloadH1b(store, years, { userAgent: config.fetch.userAgent }, (line) => console.log(line));
      } else {
        const files = rest.length ? rest : listH1bFiles();
        if (!files.length) {
          store.close();
          return usage("no files given and none in data/h1b");
        }
        result = importH1bFiles(store, files);
      }
      for (const f of result.files) console.log(`  ${f.file}: ${f.error ? `failed (${f.error})` : `${f.rows} rows`}`);
      if (result.years.length) {
        const n = store.rescoreAll(loadProfile(), { employerAliases: config.employerAliases, resume: loadResume(config) });
        console.log(`Loaded FY${result.years.join(", FY")}: ${result.employers} employers. Re-scored ${n} jobs.`);
      }
      store.close();
      return result.years.length ? 0 : 1;
    }
    case "uk-sponsors": {
      const store = openStore();
      const names = await downloadUkSponsors(store, { userAgent: loadConfig().fetch.userAgent });
      store.close();
      console.log(`Loaded ${names} names from the UK register of licensed sponsors.`);
      return 0;
    }
    case "ie-permits": {
      const store = openStore();
      const r = await downloadIePermits(store, { userAgent: loadConfig().fetch.userAgent });
      store.close();
      console.log(`Loaded ${r.names} employers issued Irish employment permits, ${r.period}.`);
      return 0;
    }
    case "lca-download":
    case "lca-import": {
      const files = rest.length ? rest : listLcaFiles();
      if (cmd === "lca-import" && !files.length) return usage(`no files given and none in data/lca; run lca-download, or save the year's LCA_Disclosure_Data_FY<year>_Q<quarter>.xlsx files there from ${LCA_PAGE}`);
      const store = openStore();
      const config = loadConfig();
      const started = Date.now();
      const say = (l: string) => console.log(l);
      const result = cmd === "lca-import" ? await importLcaFiles(store, files, say) : await downloadLca(store, { userAgent: config.fetch.userAgent }, say);
      if (!result) {
        store.close();
        say("The newest visa filings are already loaded.");
        return 0;
      }
      for (const f of result.files) console.log(`  ${f.file}: ${f.skipped ? `skipped (${f.skipped})` : f.error ? `failed (${f.error})` : `${f.filings} certified full-time filings`}`);
      if (result.years.length) {
        const n = store.rescoreAll(loadProfile(), { employerAliases: config.employerAliases, resume: loadResume(config) });
        console.log(`Loaded FY${result.years.join(", FY")}: ${result.employers} employers in ${Math.round((Date.now() - started) / 1000)}s. Re-scored ${n} jobs.`);
      }
      store.close();
      return result.years.length ? 0 : 1;
    }
    case "contacts-import": {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { replace: { type: "boolean" } } });
      if (positionals.length !== 1) return usage("give one CSV or JSON file, for example a LinkedIn Connections.csv export");
      if (loadConfig().people.folder) return usage("your contacts fill themselves from the people pages, so there is nothing to import");
      let parsed: ReturnType<typeof parseContactsAny>;
      try {
        parsed = parseContactsAny(readFileSync(positionals[0] as string, "utf8"));
      } catch (e) {
        return usage(`could not read contacts: ${(e as Error).message}`);
      }
      const { rows, skipped } = parsed;
      if (!rows.length) return usage("no contacts found: the CSV needs a name (or first and last name) column and a company column");
      const store = openStore();
      const replace = parsed.exchange || Boolean(values.replace);
      if (!replace && store.contactSource() === "exchange") {
        store.close();
        return usage("your contacts came from another tool's export, which is the whole list; add --replace to switch to this CSV");
      }
      const r = store.importContacts(rows, parsed.exchange ? "exchange" : "csv", { replace });
      console.log(`Contacts: ${r.added} added, ${r.updated} updated, ${r.removed} removed${skipped ? `, ${skipped} rows skipped` : ""}; ${store.contactTotal()} in total.`);
      store.close();
      return 0;
    }
    case "applications-import": {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { "dry-run": { type: "boolean" } } });
      if (positionals.length !== 1) return usage("give one CSV file of applications");
      let parsed: ReturnType<typeof parseApplications>;
      try {
        parsed = parseApplications(readFileSync(positionals[0] as string, "utf8"));
      } catch (e) {
        return usage(`could not read applications: ${(e as Error).message}`);
      }
      if (!parsed.headerFound) return usage("the CSV needs a header row with a company column and a job title column");
      const store = openStore();
      const outcomes = store.importApplications(parsed.rows, { dryRun: Boolean(values["dry-run"]) });
      for (const x of parsed.skipped) console.log(`  row ${x.row} skipped: ${x.reason}`);
      const added = outcomes.filter((o) => o.result !== "tracked").length;
      console.log(`${values["dry-run"] ? "Would import" : "Imported"} ${added} application(s); ${outcomes.length - added} already in your applications, ${parsed.skipped.length} row(s) skipped${parsed.truncated ? `, ${parsed.truncated} beyond the row limit not read` : ""}.`);
      store.close();
      return 0;
    }
    case "stats": {
      const store = openStore();
      const c = store.counts();
      console.log(`open ${c.open}, new in 24h ${c.newToday}, companies ${c.companies}, duplicates ${c.duplicates}, closed ${c.closed}`);
      const config = loadConfig();
      for (const b of config.boards) {
        const r = store.lastRun(listingKey(b));
        console.log(`  ${listingKey(b)}: ${r ? `${r.ok ? "ok" : `failed (${r.error})`} ${r.startedAt}` : "never fetched"}`);
      }
      store.close();
      return 0;
    }
    case "backup": {
      const dest = rest[0] ?? join(dataDir(), "backups", backupName(new Date()));
      const copied = backupData({ dataDir: dataDir(), dest, projectRoot: PROJECT_ROOT });
      console.log(`Backed up ${copied.join(", ")} to ${resolve(dest)}`);
      const outside = loadConfig().resume.file;
      if (outside) console.log(`Not copied: your resume file at ${outside}`);
      return 0;
    }
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return 0;
    default:
      return usage(`unknown command "${cmd}"`);
  }
}

function usage(msg: string): number {
  console.error(`error: ${msg}\nFor every command and its options: node src/cli.ts help`);
  return 2;
}

/** A mistyped option: told in one line, with nothing started. */
class OptionError extends Error {}

function numberOption(name: string, value: string | undefined, min: number, max = Infinity): number | undefined {
  if (value === undefined) return undefined;
  const n = value.trim() ? Number(value) : NaN;
  if (n >= min && n <= max && (Number.isInteger(n) || name === "refresh")) return n;
  throw new OptionError(`--${name} needs a ${name === "refresh" ? "" : "whole "}number ${max === Infinity ? `of ${min} or more` : `from ${min} to ${max}`}, not "${value}"`);
}

/** What to do about a damaged file in data/, naming the newest copy that has it; undefined for any other error. */
function damagedFile(err: unknown): string | undefined {
  const inDatabase = [11, 26].includes((err as { errcode?: number }).errcode ?? 0); // SQLITE_CORRUPT, SQLITE_NOTADB
  if (!inDatabase && !(err instanceof DataFileError)) return undefined;
  const path = inDatabase ? paths.db() : (err as DataFileError).path;
  const copy = fullCopies(dataDir()).map((name) => join(dataDir(), "backups", name, basename(path))).find((p) => existsSync(p));
  const says = inDatabase ? `${path} is damaged and can't be opened.` : `${(err as Error).message}\nCorrect it in a text editor${copy ? ", or go back to the last copy:" : "."}`;
  if (!copy) return inDatabase ? `${says}\nThere is no copy in data/backups. Move it out of the folder to start with an empty one.` : says;
  return `${says}\n${inDatabase ? `To go back to the last copy, delete jobs.db-wal and jobs.db-shm beside it, if they exist, then copy\n` : ""}  ${copy}\nover\n  ${path}`;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err) => {
    if (err instanceof OptionError || String(err?.code).startsWith("ERR_PARSE_ARGS")) process.exit(usage(err.message));
    const damaged = damagedFile(err);
    console.error(damaged ? `error: ${damaged}` : err);
    process.exit(1);
  },
);
