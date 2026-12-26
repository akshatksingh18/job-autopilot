import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Store } from "../src/db/store.ts";
import { createApp, type App } from "../src/web/server.ts";
import { normalizeConfig } from "../src/config.ts";
import { companyKeys, companyView, postingPattern } from "../src/core/company.ts";
import type { JobRecord } from "../src/core/types.ts";
import { NOW, PROFILE, daysAgo, raw, record } from "./helpers.ts";

const since = new Map([["greenhouse:acme", daysAgo(100)]]);
/** A role that appeared after the board was first read and stayed listed for `days`. */
const closed = (id: number, days: number) => record({}, { id, firstSeen: daysAgo(60), closedAt: daysAgo(60 - days) });

test("the lifetime is a median of roles seen arriving and closing, and needs enough of them", () => {
  const rows = [closed(1, 4), closed(2, 10), closed(3, 12), closed(4, 30)];
  assert.deepEqual(postingPattern(rows, since, NOW), { medianDays: null, closed: 4, recent: 0, reposted: 0 });
  rows.push(closed(5, 50));
  // Left out: already listed at the first read, a feed, an import and a duplicate.
  rows.push(record({}, { id: 6, firstSeen: daysAgo(100), closedAt: daysAgo(1) }));
  rows.push(record({ source: "hn" }, { id: 7, firstSeen: daysAgo(60), closedAt: daysAgo(1) }));
  rows.push(record({ source: "import" }, { id: 8, firstSeen: daysAgo(60), closedAt: daysAgo(1) }));
  rows.push(record({}, { id: 9, firstSeen: daysAgo(60), closedAt: daysAgo(1), duplicateOf: 1 }));
  rows.push(record({}, { id: 10, firstSeen: daysAgo(5), repostCount: 1 }));
  assert.deepEqual(postingPattern(rows, since, NOW), { medianDays: 12, closed: 5, recent: 1, reposted: 1 });
});

test("open roles leave out closed, duplicate, imported and dismissed ones; history counts what was sent", () => {
  const rows = [
    { job: record({ title: "Open" }, { id: 1 }), appliedAt: null, rejectedAt: null },
    { job: record({ title: "Gone" }, { id: 2, closedAt: daysAgo(1), stage: "applied" }), appliedAt: daysAgo(3), rejectedAt: null },
    { job: record({ title: "No" }, { id: 3, stage: "dismissed" }), appliedAt: null, rejectedAt: null },
    { job: record({ title: "Twin" }, { id: 4, duplicateOf: 1 }), appliedAt: null, rejectedAt: null },
    { job: record({ title: "Later" }, { id: 5, stage: "saved" }), appliedAt: null, rejectedAt: null },
    { job: record({ title: "Past", source: "import" }, { id: 6, stage: "rejected" }), appliedAt: daysAgo(10), rejectedAt: daysAgo(2) },
  ];
  const v = companyView(rows, since, NOW);
  assert.deepEqual(v.open.map((j) => j.id).sort(), [1, 5]);
  assert.deepEqual(v.tracked.map((r) => r.job.id), [2, 6, 5]);
  assert.equal(v.dismissed, 1);
  assert.match(v.notes[0]!, /^You applied to 2 roles here/);
  assert.match(v.notes[1]!, /rejected for "Past" 2 days ago/);
});

test("an alias adds its own employer key", () => {
  assert.deepEqual([...companyKeys("Acme Inc", "Globex LLC")].sort(), ["acme", "globex"]);
  assert.deepEqual([...companyKeys("", undefined)], []);
});

let base = "";
let app: App;
let store: Store;

before(async () => {
  store = new Store(":memory:");
  store.upsertListing({
    listingKey: "greenhouse:acme",
    complete: true,
    jobs: [raw({ externalId: "1", title: "ML Engineer <b>x</b>" }), raw({ externalId: "2", title: "Data Scientist", company: "Acme Robotics Inc" })],
  });
  store.upsertListing({ listingKey: "lever:globex", complete: true, jobs: [raw({ externalId: "9", title: "Welder", company: "Globex" })] });
  store.rescoreAll(PROFILE);
  const applied = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!.id;
  store.setStage(applied, "applied");
  store.addInterview(applied, { at: "2026-06-20T10:00", minutes: 30, kind: "screen", withWhom: "", location: "", notes: "" });
  app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, ai: async () => ({}), notifier: async () => {} });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

after(() => {
  app.server.close();
  store.close();
});

test("a big employer's page starts with ten roles, each once, and shows the rest on request", async () => {
  store.upsertListing({
    listingKey: "lever:initech",
    complete: true,
    jobs: [
      ...Array.from({ length: 12 }, (_, i) => raw({ externalId: `r${i}`, title: `Engineer Group ${String.fromCharCode(65 + i)}`, company: "Initech" })),
      raw({ externalId: "c1", title: "Welder", company: "Initech", locationText: "Austin, TX" }),
      raw({ externalId: "c2", title: "Welder", company: "Initech", locationText: "Denver, CO" }),
    ],
  });
  store.rescoreAll(PROFILE);
  const rows = (page: string) => (page.match(/class="title" href="\/job\//g) ?? []).length;
  const first = await (await fetch(`${base}/company?name=Initech`)).text();
  assert.equal(rows(first), 10);
  assert.match(first, /14 open roles/);
  assert.match(first, /href="\/company\?name=Initech&amp;roles=all">Show all roles/);
  const all = await (await fetch(`${base}/company?name=Initech&roles=all`)).text();
  assert.equal(rows(all), 13);
  assert.match(all, /also in (Austin|Denver)/);
  assert.doesNotMatch(all, /Show all/);
});

test("open roles in other countries come after those at home", () => {
  const score = (total: number, abroad: boolean) => ({ total, blocked: false, abroad, parts: [], flags: [] }) as unknown as NonNullable<JobRecord["score"]>;
  const row = (id: number, total: number, abroad: boolean) => ({ job: record({}, { id, score: score(total, abroad) }), appliedAt: null, rejectedAt: null });
  assert.deepEqual(companyView([row(1, 80, true), row(2, 40, false), row(3, 60, false)], since, NOW).open.map((j) => j.id), [3, 2, 1]);
});

test("the company page gathers one employer and links to it", async () => {
  const res = await fetch(`${base}/company?name=Acme%20Robotics`);
  assert.equal(res.status, 200);
  const page = await res.text();
  assert.match(page, /2 open roles · 1 in your applications/);
  assert.match(page, /ML Engineer &lt;b&gt;x&lt;\/b&gt;/);
  assert.match(page, /Recruiter screen/);
  assert.match(page, /don't watch this company's own job board/);
  assert.doesNotMatch(page, /Welder/);
  const id = store.listJobs({ text: "Welder", includeInactive: true })[0]!.id;
  assert.match(await (await fetch(`${base}/job/${id}`)).text(), /href="\/company\?name=Globex"/);
  assert.match(await (await fetch(`${base}/companies`)).text(), /href="\/company\?name=Globex"/);
  assert.equal((await fetch(`${base}/company?name=Nobody`)).status, 404);
  assert.equal((await fetch(`${base}/company`)).status, 404);
});
