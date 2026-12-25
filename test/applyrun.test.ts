// Synthetic data only. Apply one by one: the order, the tailoring queue and the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { applyOrder } from "../src/core/applylist.ts";
import { addDays, localDay } from "../src/core/day.ts";
import { staffingSign } from "../src/core/staffing.ts";
import { addToQueue, afterRestart, going, MOST_TAILORED, readQueue, setState, stopWaiting } from "../src/core/tailorqueue.ts";
import type { JobRecord } from "../src/core/types.ts";
import { normalizeConfig } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { createApp } from "../src/web/server.ts";
import { PROFILE, raw } from "./helpers.ts";

const NOW = new Date(2026, 5, 10, 12).getTime();
const fake = (id: number, over: Partial<JobRecord> = {}, total = 50, blocked = false) =>
  ({ id, stage: "saved", closedAt: null, duplicateOf: null, description: "", deadline: null, score: { total, parts: [], flags: [], blocked }, ...over }) as unknown as JobRecord;

test("started jobs come first, then closing soon, then best fit, and blocked ones last", () => {
  const soon = addDays(localDay(new Date(NOW)), 2);
  const list = [
    fake(1, {}, 90, true),
    fake(2, {}, 60),
    fake(3, { description: `Apply by ${soon}.` }, 40),
    fake(4, { stage: "applying" }, 30),
    fake(5, {}, 80),
    fake(6, { stage: "applied" }, 99),
    fake(7, { closedAt: "2026-06-01T00:00:00Z" }, 99),
    fake(8, { duplicateOf: 2 }, 99),
  ];
  assert.deepEqual(applyOrder(list, NOW).map((j) => j.id), [4, 3, 5, 2, 1]);
});

test("the tailoring queue keeps its limit, starts afresh when finished and survives a restart", () => {
  let q = addToQueue([], [1, 2, 2, 3]);
  assert.deepEqual(q.map((e) => e.id), [1, 2, 3]);
  q = setState(setState(q, 1, "done"), 2, "failed", "too long");
  assert.deepEqual(addToQueue(q, [2, 3]).map((e) => [e.id, e.state]), [[1, "done"], [3, "waiting"], [2, "waiting"]]);
  assert.equal(addToQueue(q, Array.from({ length: 40 }, (_, i) => i + 10)).filter((e) => e.state === "waiting").length, MOST_TAILORED);
  assert.deepEqual(afterRestart(setState(q, 3, "running"))[2], { id: 3, state: "waiting" });
  const ended = stopWaiting(q);
  assert.equal(going(ended), false);
  assert.deepEqual(addToQueue(ended, [9]).map((e) => e.id), [9]);
  assert.deepEqual(readQueue(JSON.stringify(ended)), ended);
  assert.deepEqual(readQueue("not json"), []);
  assert.deepEqual(readQueue('[null,{"id":"1","state":"done"},{"id":4,"state":"lost"}]'), []);
});

test("a staffing agency is told from an employer that has clients or uses recruiters", () => {
  const sign = (description: string, company = "Acme") => staffingSign({ company, description })?.quote;
  for (const text of [
    "Our client, a growing bank, is looking for a data engineer.",
    "One of our Fortune 500 clients. Our client is seeking an ML engineer.",
    "We are hiring a data engineer for our client in Austin.",
    "You will be on the client's payroll.",
    "6-month W2 contract with benefits.",
    "No C2C or 1099 arrangements.",
    "We are a leading IT staffing firm.",
  ]) assert.ok(sign(text), text);
  for (const text of [
    "You will build dashboards for our clients and support our client base.",
    "Our client is written in TypeScript.",
    "We do not accept resumes from recruiting agencies.",
    "No sponsorship, agencies or C2C.",
    "You will get a W-2 or a 1099 form in January.",
    "Work with our recruiting partner to grow the team.",
    "End-to-end client delivery.",
  ]) assert.equal(sign(text), undefined, text);
  assert.equal(sign("Build models.", "Initech Staffing"), "Initech Staffing");
});

async function running(ai: () => Promise<unknown>, over: Record<string, unknown> = {}) {
  const dir = mkdtempSync(`${tmpdir()}/jap-apply-`);
  const store = new Store(":memory:");
  store.upsertListing({
    listingKey: "greenhouse:acme",
    complete: true,
    jobs: [
      raw({ externalId: "1", title: "ML Engineer", company: "Globex", descriptionText: "Python and PyTorch.", url: "https://example.com/1" }),
      raw({ externalId: "2", title: "Data Engineer", company: "Initech", descriptionText: "Python. Our client is seeking an engineer.", url: "https://example.com/2" }),
    ],
  });
  const profile = { ...PROFILE, contact: { firstName: "Robin" } };
  store.rescoreAll(profile);
  const app = createApp({ store, config: normalizeConfig({ ai: { enabled: true }, resume: over.resumeFile ? { file: over.resumeFile } : undefined }), profile, resume: "# Robin Vale\nrobin@example.com\n+1 555 010 0199\n\n## Work\n- Shipped PyTorch models used by 3 teams\n- Ran Python services", persist: false, ai, notifier: async () => {}, tailoredDir: dir, ...over });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return {
    app, store, profile,
    get: async (path: string) => (await fetch(url + path)).text(),
    post: (path: string, body: Record<string, string>) => fetch(url + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: app.csrf, ...body }) }),
    until: async (done: () => boolean) => {
      for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
      assert.ok(done(), "still waiting");
    },
    end: () => {
      app.server.close();
      store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const DRAFT = { items: [{ id: "b0.i0", text: "Shipped PyTorch models used by 3 teams", requirement: "PyTorch" }], gaps: [] };

test("the page walks through the saved jobs and moves on when one is sent", async () => {
  const t = await running(async () => DRAFT);
  try {
    assert.match(await t.get("/apply"), /Nothing left to apply to/);
    const [a, b] = t.store.listJobs({}).map((j) => j.id) as [number, number];
    t.store.setStage(a, "saved");
    t.store.setStage(b, "applying");
    const first = await t.get("/apply");
    assert.match(first, /1 of 2 saved jobs/);
    assert.match(first, /<span class="s">First name<\/span><span class="v">Robin<\/span>/);
    assert.match(first, /Your resume also has your last name, email, phone/);
    assert.match(first, new RegExp(`name="back" value="/apply\\?job=${a}"`));
    assert.match(await t.get(`/apply?job=${b}`), /1 of 2 saved jobs/);
    assert.match(await t.get("/pipeline"), /href="\/apply">Apply one by one/);
    assert.match(await t.get("/today"), /Apply to your 2 saved jobs/);
    assert.match(await t.get("/find?q=apply+one"), /href="\/apply"/);
    assert.match(await t.get(`/apply?job=${t.store.listJobs({}).find((j) => j.company === "Initech")!.id}`), /may be a staffing agency/);

    // Contact details are copied in and the same job is shown again.
    const copied = await t.post("/profile/from-resume", { back: `/apply?job=${b}` });
    assert.equal(copied.headers.get("location"), `/apply?job=${b}`);
    assert.equal((await t.post("/profile/from-resume", { back: "//evil.example" })).headers.get("location"), "/profile#contact");
    assert.match(await t.get(`/apply?job=${b}`), /robin@example\.com/);

    const sent = await t.post(`/job/${b}/stage`, { stage: "applied", back: `/apply?job=${a}` });
    assert.equal(sent.headers.get("location"), `/apply?job=${a}`);
    assert.equal(t.store.application(b)!.stage, "applied");
    assert.match(await t.get(`/apply?job=${a}`), /1 of 1 saved job</);
  } finally {
    t.end();
  }
});

test("the PDF beside the resume file can be downloaded, and says when it is out of date", async () => {
  const dir = mkdtempSync(`${tmpdir()}/jap-usual-`);
  const file = `${dir}/resume.md`;
  writeFileSync(file, "# Robin Vale\n- Shipped PyTorch models");
  const t = await running(async () => DRAFT, { resumeFile: file });
  try {
    t.store.setStage(t.store.listJobs({})[0]!.id, "saved");
    assert.doesNotMatch(await t.get("/apply"), /usual PDF/);
    assert.match(await t.get("/resume/pdf"), /no PDF beside your resume/);
    writeFileSync(`${dir}/resume.pdf`, "%PDF-1.4 made up");
    const page = await t.get("/apply");
    assert.match(page, /href="\/resume\/pdf">Download your usual PDF/);
    assert.doesNotMatch(page, /older than your last change/);
    assert.equal(await t.get("/resume/pdf"), "%PDF-1.4 made up");
    utimesSync(`${dir}/resume.pdf`, new Date(0), new Date(0));
    assert.match(await t.get("/apply"), /older than your last change/);
  } finally {
    t.end();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resumes are tailored in the background, and the open page can follow along", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const t = await running(async () => (await gate, DRAFT));
  try {
    const ids = t.store.listJobs({}).map((j) => j.id);
    for (const id of ids) t.store.setStage(id, "saved");
    const queue = () => readQueue(t.store.meta("tailor_queue"));
    assert.equal((await t.post("/apply/tailor", { at: String(ids[1]) })).headers.get("location"), `/apply?job=${ids[1]}`);
    assert.deepEqual(queue().map((e) => e.state), ["running", "waiting"]);
    const page = await t.get("/apply");
    assert.match(page, /data-watch="\/apply\/progress\?job=\d+"/);
    assert.match(page, /Tailoring 2 resumes, 0 done/);
    release();
    await t.until(() => !going(queue()));
    assert.deepEqual(queue().map((e) => e.state), ["done", "done"]);
    const parts = await t.get("/apply/progress");
    assert.match(parts, /^<div id="resume-state">/);
    assert.match(parts, /2 of 2 tailored to their job/);
    assert.match(parts, /id="to-apply"/);
    assert.doesNotMatch(parts, /data-watch|<html/);
    assert.equal((await t.get(`/job/${ids[0]}/tailored/source`)).includes("Shipped PyTorch"), true);
  } finally {
    t.end();
  }
});

test("tailoring stops after two failures in a row, on request, and when drafts are off", async () => {
  let release: () => void = () => {};
  let calls = 0;
  const t = await running(async () => {
    calls++;
    await new Promise<void>((r) => (release = r));
    throw new Error("Usage limit <reached>");
  });
  try {
    t.store.upsertListing({ listingKey: "greenhouse:b", complete: true, jobs: ["3", "4"].map((n) => raw({ source: "lever", externalId: n, title: `Engineer ${n}`, company: `Hooli ${n}`, descriptionText: `Python number ${n}.` })) });
    const ids = t.store.listJobs({}).map((j) => j.id);
    for (const id of ids) t.store.setStage(id, "saved");
    const queue = () => readQueue(t.store.meta("tailor_queue"));
    await t.post("/apply/tailor", {});
    assert.equal(queue().length, 4);
    release();
    await t.until(() => calls === 2);
    release();
    await t.until(() => !going(queue()));
    assert.deepEqual(queue().map((e) => [e.state, e.why]), [["failed", "Usage limit <reached>"], ["failed", "Usage limit <reached>"]]);
    assert.match(await t.get(`/apply?job=${queue()[0]!.id}`), /The last try failed: Usage limit &lt;reached&gt;/);

    await t.post("/apply/tailor", {});
    await t.until(() => calls === 3);
    await t.post("/apply/tailor", { stop: "1" });
    assert.deepEqual(queue().map((e) => e.state), ["running"]);
    release();
    await t.until(() => !going(queue()));
    assert.equal(calls, 3);

    // What an earlier run left unfinished is picked up again.
    t.store.setMeta("tailor_queue", JSON.stringify([{ id: ids[0], state: "running" }]));
    const again = t.app.resumeTailoring();
    await t.until(() => calls === 4);
    release();
    await again;
    assert.deepEqual(queue().map((e) => e.state), ["failed"]);
  } finally {
    t.end();
  }
});

test("nothing is tailored while Claude drafts are off", async () => {
  const t = await running(async () => assert.fail("asked Claude"), { config: normalizeConfig({ ai: { enabled: false } }) });
  try {
    t.store.setStage(t.store.listJobs({})[0]!.id, "saved");
    assert.match(await t.get("/apply"), /Claude drafts are off/);
    await t.post("/apply/tailor", {});
    assert.equal(t.store.meta("tailor_queue"), undefined);
    await t.app.resumeTailoring();
  } finally {
    t.end();
  }
});
