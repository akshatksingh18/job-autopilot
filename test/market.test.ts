// What the market asks for, titles worth adding, the board of applications and the menu's own names. Made-up data only.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { normalizeConfig } from "../src/config.ts";
import { market, titleIdeas, workTitle } from "../src/core/market.ts";
import type { JobRecord, ScoreResult } from "../src/core/types.ts";
import { Store } from "../src/db/store.ts";
import { createApp } from "../src/web/server.ts";
import { daysAgo, NOW, PROFILE, raw, record } from "./helpers.ts";

const scored = (total: number, title = 25, skills = 35): ScoreResult => ({
  total,
  blocked: false,
  parts: [{ key: "title", label: "Title", points: title, max: 25, note: "" }, { key: "skills", label: "Skills", points: skills, max: 35, note: "" }],
}) as unknown as ScoreResult;
let id = 0;
const job = (company: string, title: string, descriptionText: string, score = scored(80), postedAt = daysAgo(1)): JobRecord => record({ company, title, descriptionText, postedAt }, { id: ++id, score });

test("the market counts companies, not postings, and only tools the profile lacks as missing", () => {
  const jobs = [
    job("Acme", "Machine Learning Engineer", "Python, SQL and Java. JavaScript is not needed. We go to market fast."),
    job("Acme", "Data Scientist", "Python and SQL"),
    job("Globex", "Machine Learning Engineer", "Python, Go, or Rust; k8s; SQL"),
    job("Initech", "Machine Learning Engineer", "SQL every day", scored(80), daysAgo(40)),
    job("Hooli", "Machine Learning Engineer", "Python and SQL", scored(20)),
  ];
  const m = market(jobs, PROFILE, NOW);
  assert.deepEqual([m.companies, m.roles], [3, 4]);
  assert.deepEqual(m.yours, [{ name: "Python", companies: 2 }, { name: "Kubernetes", companies: 1 }]);
  assert.deepEqual(m.others, [{ name: "SQL", companies: 3 }], "one or two companies are not a pattern");
  assert.deepEqual(m.hiring.map((h) => [h.company, h.fresh, h.open]), [["Acme", 2, 2]]);
  assert.deepEqual(market([], PROFILE), { companies: 0, roles: 0, yours: [], others: [], hiring: [] });
});

test("Go is the language only where it stands in a list", () => {
  const three = (text: string) => ["Acme", "Globex", "Initech"].map((c) => job(c, "Machine Learning Engineer", text));
  assert.deepEqual(market(three("Written in Python, Go, or Java"), PROFILE, NOW).others.map((o) => o.name), ["Go", "Java"]);
  assert.deepEqual(market(three("Go to our site. Ready, set, go!"), PROFILE, NOW).others, []);
});

test("a title loses its level, team and place", () => {
  assert.deepEqual(["Senior Data Engineer, Ads", "Platform Engineer II - Compute", "Staff Security Engineer (Remote)", "Lead Site Reliability Engineer at Acme"].map(workTitle), ["Data Engineer", "Platform Engineer", "Security Engineer", "Site Reliability Engineer"]);
});

test("titles are offered when three companies ask for the same skills under one", () => {
  const under = (title: string, companies = ["Acme", "Globex", "Initech"], score = scored(60, 5)) => companies.map((c) => job(c, title, "Python", score));
  const jobs = [
    ...under("Senior Platform Engineer, Tools"),
    ...under("Security Engineer", ["Acme", "Globex"]),
    ...under("Program Manager"),
    ...under("Data Engineer", undefined, scored(60, 5, 5)),
    ...under("Research Engineer", undefined, { ...scored(60, 5), blocked: true } as ScoreResult),
    ...under("Senior Data Scientist"),
  ];
  assert.deepEqual(titleIdeas(jobs, PROFILE).map((t) => [t.title, t.jobs, t.companies, t.best]), [["Platform Engineer", 3, 3, 60]]);
  assert.deepEqual(titleIdeas(jobs, PROFILE, ["platform engineer"]), []);
  assert.deepEqual(titleIdeas(jobs, { targetTitles: [] }), []);
  assert.ok(titleIdeas(jobs, { targetTitles: ["Engineering Manager"] }).some((t) => t.title === "Program Manager"), "for someone who looks for such work");
});

let store: Store;
let base = "";
let csrf = "";
let close = () => {};
before(async () => {
  store = new Store(":memory:");
  const jobs = ["Acme", "Globex", "Initech"].map((company, i) => raw({ externalId: `p${i}`, company, title: "Platform Engineer", descriptionText: "Python, PyTorch and Kubernetes. SQL too.", postedAt: new Date().toISOString() }));
  store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [...jobs, raw({ externalId: "m", title: "Machine Learning Engineer", descriptionText: "Python, PyTorch and Kubernetes." })] });
  store.rescoreAll(PROFILE);
  const app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  csrf = app.csrf;
  close = () => app.server.close();
});
after(() => (close(), store.close()));
const get = async (path: string) => (await fetch(base + path)).text();
const post = (path: string, body: Record<string, string>) => fetch(base + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf, ...body }) });

test("Progress shows the market first while nothing is applied to, and a title can be turned down or added", async () => {
  const page = await get("/insights");
  assert.match(page, /What employers ask for[\s\S]*Once you apply/);
  assert.doesNotMatch(page, /From applying to offer|Week by week/, "no tables of zeros");
  assert.match(page, /<b>Platform Engineer<\/b>/);
  await post("/insights/title", { title: "Platform Engineer", action: "ignore" });
  assert.match(await get("/insights"), /1 turned down/);
  await post("/insights/title", { title: "Platform Engineer", action: "add" });
  assert.doesNotMatch(await get("/profile"), /Platform Engineer/, "only a title on offer can be added");
  await post("/insights/title", { action: "reset" });
  assert.equal((await post("/insights/title", { title: "Platform Engineer", action: "add" })).headers.get("location"), "/insights#market");
  assert.match(await get("/profile"), /Platform Engineer/);
  assert.doesNotMatch(await get("/insights"), /Titles you may be missing/);
});

test("Applications offers the best fits while empty, then shows a list or a board with every move as a button", async () => {
  const empty = await get("/pipeline");
  assert.match(empty, /These fit you best right now/);
  assert.match(empty, /name="stage" value="saved">Save</);
  const [j] = store.listJobs({ text: "Machine Learning" });
  store.setStage(j!.id, "applied");
  assert.match(await get("/insights"), /From applying to offer[\s\S]*What employers ask for[\s\S]*Week by week/);
  const list = await get("/pipeline");
  assert.doesNotMatch(list, /These fit you best|data-card/);
  const board = await get("/pipeline?view=board");
  assert.equal(board.match(/data-stage="/g)?.length, 5);
  const card = board.slice(board.indexOf("data-card"), board.indexOf("</details>", board.indexOf("data-card")));
  for (const stage of ["saved", "screening", "interviewing", "offer", "rejected", "withdrawn"]) assert.match(card, new RegExp(`value="${stage}"`));
  assert.doesNotMatch(card, /value="applied"/, "not to where it is");
  const moved = await post(`/job/${j!.id}/stage`, { stage: "screening", back: "/pipeline?view=board" });
  assert.equal(moved.headers.get("location"), "/pipeline?view=board");
  assert.match(await get("/pipeline?view=board"), /Undo/);
});

test("the menu's names work as addresses", async () => {
  for (const [from, to] of [["/jobs", "/"], ["/applications", "/pipeline"], ["/progress", "/insights"], ["/settings", "/profile"], ["/job-sources", "/sources"]]) {
    const res = await fetch(base + from, { redirect: "manual" });
    assert.deepEqual([res.status, res.headers.get("location")], [302, to]);
  }
  assert.equal((await fetch(`${base}/nothing-here`)).status, 404);
});
