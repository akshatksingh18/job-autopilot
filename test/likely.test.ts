// What Jobs puts first: likely fits, good matches that ask for more years, feeds switched on in the
// app, and checks of the sources that never reached their end.

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { normalizeConfig } from "../src/config.ts";
import { heldBack, likelyFit, reaches, stretchNote } from "../src/core/fitwords.ts";
import { plainMatcher, readPlain, withoutFilter } from "../src/core/plainsearch.ts";
import { checkDue, cutShortNote, readRunning } from "../src/core/refreshstate.ts";
import { scoreJob } from "../src/core/score.ts";
import { rejectReason, withDefaults } from "../src/core/search.ts";
import { Store } from "../src/db/store.ts";
import { REFRESH_RUNNING, refresh } from "../src/refresh.ts";
import { feedDefaults, fetchFeed, parseJobicy } from "../src/sources/feeds.ts";
import { setFetcher } from "../src/sources/http.ts";
import { createApp, type App } from "../src/web/server.ts";
import { NOW, PROFILE, raw, record } from "./helpers.ts";

const GOOD = "Python, PyTorch and Kubernetes. We sponsor H-1B visas. $150,000 - $200,000 per year.";
const asks = (years: number, over: Parameters<typeof record>[0] = {}) => record({ title: "Machine Learning Engineer", descriptionText: `${GOOD} ${years}+ years of experience.`, ...over });

test("a good match held back only by a few more years says what it would score", () => {
  const score = (years: number, over = {}) => scoreJob(asks(years, over), PROFILE, NOW);
  const near = score(6);
  assert.equal(near.total, 45);
  assert.equal(near.stretch, near.parts.filter((p) => p.key !== "cap").reduce((n, p) => n + p.points, 0));
  assert.match(stretchNote(near)!, /^Worth a stretch: it would score \d\d without the years it asks for$/);
  assert.equal(score(3).stretch, undefined, "no cap, so nothing is held back");
  assert.equal(score(7).stretch, undefined, "too many years");
  assert.equal(score(6, { locationText: "London, UK" }).stretch, undefined, "the place rules it out too");
  assert.equal(score(6, { descriptionText: "Sales. 6+ years of experience.", title: "Account Manager" }).stretch, undefined, "a weak match");
  assert.equal(score(6, { descriptionText: `${GOOD.replace("We sponsor", "We do not sponsor")} 6+ years of experience.` }).stretch, undefined, "ruled out by the visa");
  assert.equal(stretchNote(null), undefined);
});

test("likely fits are the ones that are neither weak nor ruled out", () => {
  const with_ = (total: number, blocked = false) => ({ score: { total, blocked, parts: [], flags: [] } });
  assert.deepEqual([likelyFit(with_(50)), likelyFit(with_(49)), likelyFit(with_(80, true)), likelyFit({ score: null })], [true, false, false, true]);
  const away = { score: { ...with_(80).score, abroad: true as const } };
  assert.deepEqual([likelyFit(away), likelyFit(away, true), reaches(away, 70), reaches(with_(80), 70)], [false, true, false, true]);
});

test("what keeps the weaker matches back is said, the most common first", () => {
  const job = (mismatch?: string, blocked = false) => ({ score: { total: 40, blocked, parts: [], flags: [], mismatch } });
  assert.equal(
    heldBack([job("Asks 9+ years, well above yours"), job("Well above your level"), job("Asks 12+ years, well above yours"), job("Asks 9+ years, well above yours", true)]),
    "2 asking for many more years than you have, 1 well above your level, 1 ruled out by visa, citizenship or clearance rules",
  );
  assert.equal(heldBack([job(), job(), job("Applications closed")]), "2 matching your titles and skills only in part, 1 held back by something else in the posting");
});

test("the filter box reads a stretch, and leaves the word alone elsewhere", () => {
  const q = readPlain("worth a stretch, remote");
  assert.deepEqual([q.stretch, q.remote, q.words], [true, true, []]);
  assert.match(q.read.join("; "), /ask for a few more years/);
  assert.equal(withoutFilter("remote, worth a stretch", "stretch"), "remote");
  assert.equal(readPlain("Stretch Robotics").stretch, undefined);
  const near = asks(6);
  near.score = scoreJob(near, PROFILE, NOW);
  const plain = record();
  plain.score = scoreJob(plain, PROFILE, NOW);
  assert.deepEqual([near, plain].map(plainMatcher(q.remote ? readPlain("worth a stretch") : q)), [true, false]);
});

const listed = (over: Record<string, unknown> = {}) => ({
  id: "7", url: "https://jobicy.com/jobs/7-ml", jobTitle: "ML &#8211; Engineer", companyName: "Globex &amp; Co", jobType: ["Full-Time"], jobGeo: "Canada,  USA", jobDescription: "<p>Python</p>",
  pubDate: "2026-06-09T12:06:49+00:00", expiryDate: "2999-01-22T23:59:59+00:00", salaryMin: "120000", salaryMax: "150000", salaryCurrency: "USD", salaryPeriod: "yearly", ...over,
});

test("Jobicy: fields, places and pay, page after page until the last", async () => {
  const [j, anywhere] = parseJobicy({ jobs: [listed(), listed({ id: "8", jobGeo: "Anywhere", salaryPeriod: "", salaryMin: null }), listed({ id: "9", expiryDate: "2020-01-01T00:00:00+00:00" }), listed({ url: "" })] });
  assert.deepEqual([j!.title, j!.company, j!.locationText, j!.url, j!.postedAt, j!.employmentType], ["ML – Engineer", "Globex & Co", "Remote (Canada; USA)", "https://jobicy.com/jobs/7-ml", "2026-06-09T12:06:49.000Z", "Full-Time"]);
  assert.deepEqual(j!.salary, { min: 120000, max: 150000, currency: "USD", interval: "year", origin: "structured" });
  assert.deepEqual([anywhere!.locationText, anywhere!.salary], ["Remote (Anywhere in the world)", undefined]);

  const urls: URL[] = [];
  setFetcher(async (url) => {
    urls.push(new URL(url));
    return Response.json({ jobs: [listed({ id: String(urls.length) })], hasMore: urls.length < 2, nextCursor: "n2" });
  });
  const r = await fetchFeed("jobicy", { enabled: true, ...feedDefaults("jobicy", ["US"]) });
  assert.deepEqual([r.jobs.length, r.complete, r.expireDays, urls.length], [2, false, 30, 2]);
  assert.deepEqual(urls.map((u) => [u.searchParams.get("geo"), u.searchParams.get("industry"), u.searchParams.get("cursor")]), [["usa", "engineering,data-science", null], ["usa", "engineering,data-science", "n2"]]);
  setFetcher(async () => Response.json({ success: false }));
  await assert.rejects(fetchFeed("jobicy", { enabled: true }), /no list of jobs/);
  setFetcher(null);
  assert.equal(feedDefaults("jobicy", ["US", "other"]).geo, undefined);
  assert.equal(normalizeConfig({ feeds: { jobicy: { enabled: true, geo: "usa" } } }).feeds.jobicy!.geo, "usa");
});

test("the app checks by itself when the last check is old, and sooner after one without internet", () => {
  const at = Date.parse("2026-06-15T12:00:00Z");
  const min = 60_000;
  const good = { at: new Date(at).toISOString(), sources: 70, failed: 2, network: 2, fullAt: null };
  const offline = { ...good, failed: 70, network: 70 };
  const due = (state: typeof good | undefined, hours: number, after: number, pid?: number) =>
    checkDue(state, pid ? { at: new Date(at + after - min).toISOString(), pid } : undefined, (p) => p === 7, hours, at + after);
  assert.deepEqual([due(good, 6, 359 * min), due(good, 6, 360 * min)], [false, true]);
  assert.deepEqual([due(offline, 6, 29 * min), due(offline, 6, 30 * min)], [false, true]);
  assert.equal(due({ ...good, failed: 40, network: 5 }, 6, 60 * min), false, "the sources' own trouble waits its turn");
  assert.deepEqual([due(good, 6, 400 * min, 7), due(good, 6, 400 * min, 8)], [false, true], "not while another command checks");
  assert.deepEqual([due(good, 0, 9000 * min), due(undefined, 6, 0)], [false, false], "never when switched off, or before the first check");
});

test("a check that was cut short is said, and its jobs are scored and announced by the next one", async () => {
  const at = Date.parse("2026-06-15T12:00:00Z");
  const running = readRunning(JSON.stringify({ at: new Date(at).toISOString(), pid: 7 }));
  assert.equal(cutShortNote(running, () => true, at + 60_000), undefined, "still going");
  assert.match(cutShortNote(running, () => false, at + 60_000)!, /cut short/);
  assert.match(cutShortNote(running, () => true, at + 2 * 3_600_000)!, /cut short/, "that number belongs to another process by now");
  assert.deepEqual([readRunning(""), readRunning("{"), cutShortNote(undefined, () => false)], [undefined, undefined, undefined]);

  const st = new Store(":memory:");
  // What a check leaves behind when it stops between fetching and scoring.
  st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1", title: "Machine Learning Engineer", descriptionText: GOOD, postedAt: new Date().toISOString() })] });
  st.setMeta(REFRESH_RUNNING, JSON.stringify({ at: new Date().toISOString(), pid: 7 }));
  assert.equal(st.unscoredIds().length, 1);
  let during: string | undefined;
  setFetcher(async () => {
    during = st.meta(REFRESH_RUNNING);
    return Response.json({ jobs: [] });
  });
  const cfg = normalizeConfig({ boards: [{ ats: "greenhouse", token: "initech" }], alertScore: 60 });
  const r = await refresh(st, cfg, PROFILE);
  assert.equal(readRunning(during)!.pid, process.pid);
  assert.equal(st.meta(REFRESH_RUNNING), "");
  assert.deepEqual([r.newMatches.map((j) => j.title), st.unscoredIds()], [["Machine Learning Engineer"], []]);
  assert.deepEqual((await refresh(st, cfg, PROFILE)).newMatches, [], "told once");
  setFetcher(null);
  st.close();
});

let base = "";
let app: App;
let store: Store;

before(async () => {
  store = new Store(":memory:");
  const now = new Date().toISOString();
  store.upsertListing({
    listingKey: "greenhouse:globex",
    complete: true,
    jobs: [
      raw({ externalId: "1", title: "Machine Learning Engineer", descriptionText: GOOD, postedAt: now }),
      raw({ externalId: "2", title: "Machine Learning Engineer, Search", descriptionText: `${GOOD} 6+ years of experience.`, postedAt: now }),
      raw({ externalId: "3", title: "Payroll Clerk", descriptionText: "Payroll.", postedAt: now }),
    ],
  });
  store.rescoreAll(PROFILE);
  store.setMeta("inbox_seen_at", "2020-01-01T00:00:00.000Z");
  app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

after(() => {
  setFetcher(null);
  app.server.close();
  store.close();
});

const page = async (path: string) => (await fetch(base + path)).text();

test("For you holds the likely fits, points to the weaker ones, and only they count as new", async () => {
  const you = await page("/");
  assert.ok(you.includes(">Machine Learning Engineer<"));
  assert.ok(!you.includes("Payroll Clerk"));
  assert.match(you, /2 weaker matches are in <a href="\/\?view=all">All open<\/a>/);
  assert.match(you, /1 new likely fit since you last marked them seen/);
  assert.ok((await page("/?view=all")).includes("Payroll Clerk"));
  const none = await page("/?q=payroll");
  assert.match(none, /No likely fits here right now/);
  assert.match(none, /1 weaker match is in <a href="\/\?view=all&amp;q=payroll">All open/);

  const stretch = await page("/?q=worth+a+stretch");
  assert.ok(stretch.includes("Machine Learning Engineer, Search"));
  assert.match(stretch, /Worth a stretch: it would score/);
  assert.ok(!stretch.includes("weaker match"));

  // A tab with its own rules shows all it asks for.
  store.saveSearch({ name: "Payroll", enabled: true, spec: { ...normalizeConfig({ searches: [{ name: "x", spec: { titleKeywords: ["payroll"] } }] }).searches[0]!.spec } });
  assert.ok((await page(`/?search=${store.listSearches()[0]!.id}&view=new`)).includes("Payroll Clerk"));
});

test("a good fit abroad waits until its country is picked or named", async () => {
  store.upsertListing({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "9", company: "Initech", title: "Data Scientist", locationText: "London, UK", descriptionText: GOOD, postedAt: new Date().toISOString() })] });
  store.rescoreAll(PROFILE);
  const job = store.listJobs({}).find((j) => j.company === "Initech")!;
  assert.ok(job.score!.abroad && job.score!.total >= 70);
  const you = await page("/");
  assert.ok(!you.includes(">Data Scientist<"));
  assert.match(you, /1 more likely fit is outside your countries/);
  assert.match(you, /<option value="">Your countries<\/option>.*<option value="United Kingdom" >United Kingdom \(1\)/s);
  assert.match(you, /2 weaker matches/);
  assert.match(you, /1 new likely fit since/);
  store.upsertListing({ listingKey: "greenhouse:hooli", complete: true, jobs: [raw({ externalId: "10", company: "Hooli", title: "Payroll Lead", locationText: "London, UK", descriptionText: "We offer visa sponsorship." })] });
  store.rescoreAll(PROFILE);
  const sponsors = await page("/?view=visa");
  assert.ok(!sponsors.includes("Payroll Lead"));
  assert.match(sponsors, /2 more are outside your countries/);
  assert.ok((await page("/?view=visa&country=United+Kingdom")).includes("Payroll Lead"));
  store.setStage(store.listJobs({}).find((j) => j.company === "Hooli")!.id, "dismissed");
  for (const path of ["/?country=United+Kingdom", "/?q=in+the+UK", "/?view=all"]) assert.ok((await page(path)).includes(">Data Scientist<"), path);
  const spec = (over: object) => withDefaults({ hideBlocked: false, ...over });
  assert.deepEqual([{}, { minScore: 50 }, { hideMismatch: true }, { minScore: 50, country: "United Kingdom" }, { minScore: 50, plain: "in the UK" }].map((o) => rejectReason(job, spec(o))), [undefined, "country", "country", undefined, undefined]);
  assert.equal(store.companySummaries().find((c) => c.company === "Initech")!.best, 0);
  assert.equal(store.listingJobs().find((j) => j.listingKey === "greenhouse:initech")!.abroad, true);
  const today = await page("/today");
  assert.ok(today.includes("Machine Learning Engineer") && !today.includes("Initech"));
});

test("a feed is switched on and off on Job sources, with settings to start from", async () => {
  const flip = (kind: string, on: string) => fetch(`${base}/feeds/switch`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: app.csrf, kind, on }) });
  assert.match(await page("/sources"), /aria-label="Turn Jobicy on"/);
  assert.equal((await flip("jobicy", "1")).status, 303);
  const on = await page("/sources");
  assert.match(on, /Jobicy is on\. Press Refresh now/);
  assert.match(on, /on, at most every 3 hours/);
  assert.match(on, /aria-label="Turn Jobicy off"/);
  await flip("jobicy", "0");
  assert.match(await page("/sources"), /Jobicy is off\. The jobs it brought in stay\./);
  assert.equal((await flip("nonsense", "1")).status, 400);
  store.setMeta(REFRESH_RUNNING, JSON.stringify({ at: "2026-06-15T12:00:00.000Z", pid: 1 }));
  assert.match(await page("/"), /The last check was cut short/);
  store.setMeta(REFRESH_RUNNING, "");
});

test("a check without internet is not called a check, and one due is made with the profile as it is by then", async () => {
  // It leaves other jobs behind, so it runs on its own.
  const st = new Store(":memory:");
  const now = Date.now();
  const hour = 3_600_000;
  st.finishRun(st.startRun("greenhouse:globex", new Date(now - 26 * hour).toISOString()), { ok: true });
  const mine = createApp({ store: st, config: normalizeConfig({ boards: [{ ats: "greenhouse", token: "globex" }] }), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => mine.server.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${(mine.server.address() as AddressInfo).port}`;
  const read = async (path: string) => (await fetch(at + path)).text();

  assert.equal(await mine.refreshIfDue(6), undefined, "the first check is the user's to start");
  setFetcher(async () => {
    throw new Error("getaddrinfo ENOTFOUND");
  });
  assert.equal((await mine.refreshNow())!.network, 1);
  assert.match(await read("/"), /checked 26 hours ago/);
  assert.match(await read("/today"), /done for today.*The internet connection was slow or down at the last check/s);

  assert.equal(await mine.refreshIfDue(6), undefined, "only just tried");
  let asked = 0;
  setFetcher(async () => {
    asked++;
    // Saved while the check runs.
    const saved = await fetch(`${at}/profile`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: mine.csrf, targetTitles: "Payroll Clerk" }) });
    assert.equal(saved.status, 303);
    return Response.json({ jobs: [{ id: 1, title: "Payroll Clerk", absolute_url: "https://boards.greenhouse.io/globex/jobs/1", location: { name: "Boston, MA" }, content: "Payroll.", updated_at: new Date(now).toISOString() }] });
  });
  assert.equal((await mine.refreshIfDue(6, now + hour))!.added, 1);
  assert.equal(asked, 1);
  const title = () => st.listJobs({})[0]!.score!.parts.find((p) => p.key === "title")!;
  assert.equal(title().points, title().max, "scored by the titles saved meanwhile");
  assert.doesNotMatch(await read("/"), /did not answer/);
  mine.server.close();
  st.close();
});

test("saving the profile answers before every job is scored by it, and the last one saved counts", async () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: Array.from({ length: 400 }, (_, i) => raw({ externalId: `g${i}`, company: "Globex", title: `Payroll Clerk ${i}` })) });
  st.rescoreAll(PROFILE);
  const mine = createApp({ store: st, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => mine.server.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${(mine.server.address() as AddressInfo).port}`;
  const save = (targetTitles: string) => fetch(`${at}/profile`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: mine.csrf, targetTitles, skills: "Excel" }) });
  // Holds the scoring until both are saved.
  const later: (() => void)[] = [];
  let held = true;
  const inTurns = st.rescoreInTurns.bind(st);
  st.rescoreInTurns = async (profile, opts) => {
    if (held) await new Promise<void>((r) => later.push(r));
    return inTurns(profile, opts);
  };
  assert.equal((await save("Zookeeper")).status, 303);
  assert.equal((await save("Payroll Clerk")).status, 303);
  assert.equal(st.scoresOutdated, true, "closed now, it goes on at the next start");
  assert.match(await (await fetch(`${at}/?view=all`)).text(), /being scored again/);
  held = false;
  for (const go of later.reverse()) go();
  while (st.scoresOutdated) await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.ok(st.listJobs({}).every((j) => { const t = j.score!.parts.find((p) => p.key === "title")!; return t.points === t.max; }));
  assert.doesNotMatch(await (await fetch(`${at}/?view=all`)).text(), /being scored again/);
  mine.server.close();
  st.close();
});
