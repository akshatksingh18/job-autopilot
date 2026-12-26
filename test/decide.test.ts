// Synthetic data only. Going through new jobs one at a time, referral offers, and what follows an application sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { addDays, dayText, localDay, nextWorkday } from "../src/core/day.ts";
import { DECIDE_DAYS, newRound, putOffOn, readPutOff, readRound, ROUND_SIZE, roundState } from "../src/core/decide.ts";
import type { JobRecord } from "../src/core/types.ts";
import { normalizeConfig } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { createApp } from "../src/web/server.ts";
import { PROFILE, raw } from "./helpers.ts";

const job = (id: number, over: Partial<JobRecord> = {}) => ({ id, stage: undefined, closedAt: null, ...over }) as unknown as JobRecord;

test("a round takes the best few and follows what became of each", () => {
  const all = Array.from({ length: 14 }, (_, i) => job(i + 1));
  const round = newRound(all, (id) => id === 2, "2026-06-10");
  assert.equal(round.ids.length, ROUND_SIZE);
  assert.ok(!round.ids.includes(2));
  const now = new Map(all.map((j) => [j.id, j]));
  now.set(1, job(1, { stage: "saved" }));
  now.set(3, job(3, { stage: "dismissed" }));
  now.set(4, job(4, { closedAt: "2026-06-10T00:00:00Z" }));
  now.delete(6);
  const s = roundState(round, (id) => now.get(id), (id) => id === 5);
  assert.deepEqual([s.of, s.saved, s.passed, s.later].map((x) => (Array.isArray(x) ? x.map((j) => j.id) : x)), [8, [1], [3], [5]]);
  assert.deepEqual(s.left.map((j) => j.id), [7, 8, 9, 10, 11]);
});

test("what is left in a round goes by the scores as they are now", () => {
  const at = (id: number, total: number, blocked = false) => job(id, { score: { total, blocked } as JobRecord["score"] });
  const all = new Map([at(1, 45), at(2, 80), at(3, 90, true), at(4, 86)].map((j) => [j.id, j]));
  const s = roundState({ day: "2026-06-10", ids: [1, 2, 3, 4] }, (id) => all.get(id), () => false);
  assert.deepEqual(s.left.map((j) => j.id), [4, 2, 1, 3]);
});

test("a better job that arrives before the first choice joins the round, and not after it", async () => {
  const t = await running(["Data Analyst"]);
  const arrives = (n: number, title: string) => {
    t.store.upsertListing({ listingKey: `lever:co${n}`, complete: true, jobs: [raw({ source: "lever", externalId: `n${n}`, title, company: `Initech ${n}`, descriptionText: "Python and PyTorch." })] });
    t.store.rescoreAll(PROFILE);
  };
  try {
    await t.get("/decide");
    arrives(1, "Machine Learning Engineer");
    let page = await t.get("/decide");
    assert.match(page, /1 of 2/);
    assert.equal(t.store.getJob(shown(page))!.title, "Machine Learning Engineer");
    await t.post(`/job/${shown(page)}/stage`, { stage: "saved", back: "/decide" });
    arrives(2, "ML Engineer");
    page = await t.get("/decide");
    assert.match(page, /2 of 2/);
    assert.equal(t.store.getJob(shown(page))!.title, "Data Analyst");
  } finally {
    t.end();
  }
});

test("rounds and jobs put off are read back, and old or broken ones left out", () => {
  assert.deepEqual(readRound('{"day":"2026-06-10","ids":[1,"2",3]}'), { day: "2026-06-10", ids: [1, 3] });
  for (const bad of [undefined, "", "nope", "null", '{"day":1,"ids":[]}', '{"day":"x"}']) assert.equal(readRound(bad), undefined);
  const off = putOffOn({}, 7, "2026-06-10");
  assert.deepEqual(readPutOff(JSON.stringify(off), "2026-06-12"), { 7: "2026-06-13" });
  assert.deepEqual(readPutOff(JSON.stringify(off), "2026-06-13"), {});
  assert.deepEqual(readPutOff("nope", "2026-06-13"), {});
});

async function running(titles: string[]) {
  const store = new Store(":memory:");
  store.upsertListing({
    listingKey: "greenhouse:acme",
    complete: true,
    jobs: titles.map((title, i) => raw({ externalId: String(i + 1), title, company: `Globex ${i + 1}`, descriptionText: "Python and PyTorch.", url: `https://example.com/${i + 1}` })),
  });
  const profile = { ...PROFILE, contact: { firstName: "Robin" } };
  store.rescoreAll(profile);
  const app = createApp({ store, config: normalizeConfig({}), profile, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return {
    store,
    get: async (path: string) => (await fetch(url + path)).text(),
    post: (path: string, body: Record<string, string> = {}) => fetch(url + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: app.csrf, ...body }) }),
    end: () => {
      app.server.close();
      store.close();
    },
  };
}
const shown = (page: string) => Number(/data-decide>[\s\S]*?action="\/job\/(\d+)\/stage"/.exec(page)?.[1]);

test("jobs come one at a time; save, pass, later and undo each move the round", async () => {
  const t = await running(["ML Engineer", "Machine Learning Engineer", "Senior Machine Learning Engineer"]);
  try {
    let page = await t.get("/decide");
    assert.match(page, /1 of 3/);
    const first = shown(page);
    assert.equal((await t.post(`/job/${first}/stage`, { stage: "saved", back: "/decide" })).headers.get("location"), "/decide");
    page = await t.get("/decide");
    assert.match(page, /2 of 3/);
    const second = shown(page);
    assert.notEqual(second, first);
    await t.post(`/job/${second}/stage`, { stage: "dismissed", back: "/decide" });
    const undo = /name="move" value="(\d+)"|name="id" value="(\d+)"/.exec(await t.get("/decide"));
    assert.ok(undo);
    const third = shown(await t.get("/decide"));
    await t.post("/decide/later", { job: String(third) });
    page = await t.get("/decide");
    assert.match(page, /Round done: 1 saved, 1 passed on, 1 for later/);
    assert.match(page, /Apply to your 1 saved job</);
    assert.doesNotMatch(page, /Go through \d+ more/);
    assert.ok(!t.store.getJob(third)!.stage);
    assert.equal(JSON.parse(t.store.meta("decide_later")!)[third], addDays(localDay(), DECIDE_DAYS));
    assert.equal((await t.post("/decide/later", { job: "999" })).status, 404);
    // A later round finds nothing while the only job left is put off.
    await t.post("/decide/more");
    assert.match(await t.get("/decide"), /Nothing waiting for a decision/);
  } finally {
    t.end();
  }
});

test("Today leads on to the jobs still undecided, new or not", async () => {
  const t = await running(["ML Engineer", "Machine Learning Engineer", "Senior Machine Learning Engineer"]);
  try {
    // Seen in Jobs already, so none of them counts as new any more.
    t.store.db.exec("update jobs set first_seen = '2026-01-01T00:00:00Z'");
    await t.get("/");
    assert.match(await t.get("/today"), /3 jobs that may fit wait for your decision[\s\S]*href="\/decide">Go through them one by one/);
    const [first, second, third] = t.store.listJobs({}).map((j) => j.id);
    await t.post("/decide/later", { job: String(first) });
    await t.post(`/job/${second}/stage`, { stage: "dismissed", back: "/today" });
    assert.match(await t.get("/today"), /1 job that may fit waits for your decision/);
    await t.post(`/job/${third}/stage`, { stage: "dismissed", back: "/today" });
    assert.match(await t.get("/today"), /Nothing needs you/);
  } finally {
    t.end();
  }
});

test("the page is reached from Jobs, Applications and Find", async () => {
  const t = await running(["ML Engineer"]);
  try {
    for (const path of ["/", "/pipeline", "/find?q=new+jobs"]) assert.match(await t.get(path), /href="\/decide"/, path);
    assert.equal((await t.post("/searches/suggest", { action: "ignore", term: "nothing", back: "/decide" })).headers.get("location"), "/decide");
    assert.equal((await t.post("/searches/suggest", { action: "ignore", term: "nothing", back: "https://example.com" })).headers.get("location"), "/searches");
  } finally {
    t.end();
  }
});

test("a referral offer is kept with the pasted job, with a message to copy and one reminder", async () => {
  const t = await running(["ML Engineer"]);
  try {
    const form = { title: "Data Engineer", company: "Quillwork", location: "", url: "", text: "Python.", referrer: "Sam Ortiz <b>", referrerUrl: "https://example.com/in/sam" };
    assert.equal((await t.post("/jobs/add", { ...form, referrerUrl: "javascript:alert(1)" })).status, 400);
    assert.equal((await t.post("/jobs/add", { ...form, referrer: "" })).status, 400);
    const to = (await t.post("/jobs/add", form)).headers.get("location")!;
    const id = Number(to.split("/")[2]);
    let page = await t.get(to);
    assert.match(page, /Sam Ortiz &lt;b&gt;<\/a> offered a referral/);
    assert.match(page, /Hi Sam,\s+I saw your post offering a referral at Quillwork/);
    assert.match(page, /offered a referral: write to them before you apply/);
    await t.post(`/job/${id}/referral`, { offer: "1" });
    assert.equal(t.store.application(id)!.nextActionAt, nextWorkday(addDays(localDay(), 5)));
    page = await t.get(to);
    assert.match(page, /You wrote to them/);
    assert.doesNotMatch(page, /I saw your post/);
    await t.post(`/job/${id}/referrer`);
    assert.equal(t.store.referralOffer(id), undefined);
    const undo = /action="\/undo"[\s\S]*?name="(\w+)" value="(\d+)"/.exec(await t.get(to));
    assert.ok(undo);
    await t.post("/undo", { [undo[1]!]: undo[2]! });
    assert.equal(t.store.referralOffer(id)?.name, form.referrer);
  } finally {
    t.end();
  }
});

test("after an application is sent the next page says when to check in and whom to ask", async () => {
  const t = await running(["ML Engineer", "AI Engineer"]);
  try {
    const [a, b] = t.store.listJobs({}).map((j) => j.id) as [number, number];
    t.store.setStage(a, "saved");
    t.store.setStage(b, "saved");
    t.store.saveReferralOffer(a, { name: "Sam Ortiz", url: null });
    const back = `/apply?job=${b}&sent=${a}`;
    assert.ok((await t.get(`/apply?job=${a}`)).includes(`value="${back.replace("&", "&amp;")}"`));
    assert.doesNotMatch(await t.get(back), /id="sent"/);
    assert.equal((await t.post(`/job/${a}/stage`, { stage: "applied", back })).headers.get("location"), back);
    const page = await t.get(back);
    assert.match(page, /id="sent"/);
    assert.ok(page.includes(`comes back on Today on ${dayText(t.store.application(a)!.nextActionAt!)}`));
    assert.match(page, /Sam Ortiz is worth a message today/);
    assert.ok((await t.get(`/apply?job=${b}`)).includes(`value="/apply?sent=${b}"`));
  } finally {
    t.end();
  }
});

test("Progress keeps its figures until something changes", async () => {
  const t = await running(["ML Engineer", "AI Engineer"]);
  try {
    const one = await t.get("/insights");
    assert.equal(await t.get("/insights"), one);
    const [a] = t.store.listJobs({}).map((j) => j.id) as [number];
    const before = t.store.stamp();
    t.store.setStage(a, "applied");
    assert.notEqual(t.store.stamp(), before);
    assert.notEqual(await t.get("/insights"), one);
  } finally {
    t.end();
  }
});
