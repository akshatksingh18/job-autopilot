import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Store } from "../src/db/store.ts";
import { withDefaults } from "../src/core/search.ts";
import { PROFILE, raw } from "./helpers.ts";

const T1 = "2026-06-10T00:00:00.000Z";
const T2 = "2026-06-11T00:00:00.000Z";
const T3 = "2026-06-12T00:00:00.000Z";

test("upsert inserts, updates on change and closes missing jobs from complete listings", () => {
  const st = new Store(":memory:");
  const a = raw({ externalId: "a", title: "ML Engineer" });
  const b = raw({ externalId: "b", title: "Data Scientist" });
  assert.deepEqual(st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [a, b] }, T1), { seen: 2, added: 2, updated: 0, closed: 0, addedIds: [1, 2] });
  assert.deepEqual(st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [a, { ...b, descriptionText: "changed" }] }, T2), {
    seen: 2,
    added: 0,
    updated: 1,
    closed: 0,
    addedIds: [],
  });
  const r = st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [a] }, T3);
  assert.equal(r.closed, 1);
  assert.equal(st.counts().open, 1);
  assert.equal(st.counts().closed, 1);
  // Partial listings never close anything.
  assert.equal(st.upsertListing({ listingKey: "arbeitnow", complete: false, jobs: [] }, T3).closed, 0);
  st.close();
});

test("partial feeds close only old, untracked jobs that left them", () => {
  const st = new Store(":memory:");
  const job = (id: string, postedAt: string) => raw({ source: "weworkremotely", externalId: id, title: `Engineer ${id}`, company: `Co ${id}`, postedAt });
  const listing = (jobs: ReturnType<typeof job>[]) => ({ listingKey: "weworkremotely", complete: false, expireDays: 30, jobs });
  const [old, tracked, recent, listed] = [job("old", "2026-05-01T00:00:00.000Z"), job("tracked", "2026-05-01T00:00:00.000Z"), job("recent", "2026-06-05T00:00:00.000Z"), job("listed", "2026-05-01T00:00:00.000Z")];
  const { addedIds } = st.upsertListing(listing([old, tracked, recent, listed]), T1);
  st.setStage(addedIds[1]!, "saved");
  assert.equal(st.upsertListing(listing([listed]), T3).closed, 1);
  assert.deepEqual(st.listJobs().map((j) => j.externalId).sort(), ["listed", "recent", "tracked"]);
  st.close();
});

test("last month's Hacker News posts close when a new thread takes over", () => {
  const st = new Store(":memory:");
  const post = (id: string, postedAt: string) => raw({ source: "hn", externalId: id, title: `Engineer ${id}`, company: `Co ${id}`, postedAt });
  // Stored under the thread's own key, as earlier versions did.
  st.upsertListing({ listingKey: "hn:1", complete: false, jobs: [post("may", "2026-05-01T00:00:00.000Z")] }, T1);
  assert.equal(st.upsertListing({ listingKey: "hn", complete: false, expireDays: 30, jobs: [post("june", "2026-06-05T00:00:00.000Z")] }, T3).closed, 1);
  assert.deepEqual(st.listJobs().map((j) => j.externalId), ["june"]);
  st.close();
});

test("a post taken down from this month's Hacker News thread closes, and an older or tracked one does not", () => {
  const st = new Store(":memory:");
  const post = (id: string, postedAt: string) => raw({ source: "hn", externalId: id, title: `Engineer ${id}`, company: `Co ${id}`, postedAt });
  const kept = post("kept", "2026-06-02T00:00:00.000Z");
  const read = (jobs: ReturnType<typeof raw>[]) => st.upsertListing({ listingKey: "hn", complete: false, expireDays: 30, wholeSince: "2026-06-01T15:00:00.000Z", jobs }, T3);
  const { addedIds } = read([kept, post("removed", "2026-06-02T00:00:00.000Z"), post("tracked", "2026-06-02T00:00:00.000Z"), post("may", "2026-05-20T00:00:00.000Z")]);
  st.setStage(addedIds[2]!, "saved");
  assert.equal(read([kept]).closed, 1);
  assert.deepEqual(st.listJobs().map((j) => j.externalId).sort(), ["kept", "may", "tracked"]);
  st.close();
});

test("a transaction holds the write lock from its start, so another command cannot make its writes fail", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-lock-"));
  const st = new Store(join(dir, "jobs.db"));
  const other = new DatabaseSync(join(dir, "jobs.db"));
  other.exec("pragma busy_timeout = 0");
  st.tx(() => {
    assert.equal(st.meta("x"), undefined);
    assert.throws(() => other.exec("insert into meta (key, value) values ('x', 'other')"), /locked/);
    st.setMeta("x", "ours");
  });
  assert.equal(st.meta("x"), "ours");
  other.close();
  st.close();
  rmSync(dir, { recursive: true });
});

test("cross-source duplicates prefer the ATS copy and survive its closing", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "hn:1", complete: false, jobs: [raw({ source: "hn", externalId: "h1", title: "Sr. ML Engineer", company: "Acme Robotics Inc" })] }, T1);
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "g1", title: "Senior Machine Learning Engineer" })] }, T2);
  let open = st.listJobs();
  assert.equal(open.length, 1);
  assert.equal(open[0]?.source, "greenhouse");
  assert.equal(st.counts().duplicates, 1);
  // A lower-priority newcomer becomes a duplicate of the open ATS job.
  st.upsertListing({ listingKey: "remotive::", complete: true, jobs: [raw({ source: "remotive", externalId: "r1", title: "Senior ML Engineer" })] }, T2);
  assert.equal(st.listJobs().length, 1);
  // The ATS job closes: the remaining copy from the better source is shown.
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [] }, T3);
  open = st.listJobs();
  assert.equal(open.length, 1);
  assert.equal(open[0]?.source, "remotive");
  const related = st.relatedJobs(open[0]!);
  assert.equal(related.length, 2);
  st.close();
});

test("reposts of a closed role are linked and counted", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "lever:acme", complete: true, jobs: [raw({ source: "lever", externalId: "x1" })] }, T1);
  st.upsertListing({ listingKey: "lever:acme", complete: true, jobs: [] }, T2);
  st.upsertListing({ listingKey: "lever:acme", complete: true, jobs: [raw({ source: "lever", externalId: "x2" })] }, T3);
  const [job] = st.listJobs();
  assert.equal(job?.externalId, "x2");
  assert.equal(job?.repostCount, 1);
  assert.ok(job?.repostOf);
  st.rescoreAll(PROFILE);
  assert.ok(st.getJob(job!.id)?.score?.flags.includes("Reposted 1x"));
  st.close();
});

test("a closed job that comes back is reopened", () => {
  const st = new Store(":memory:");
  const j = raw({ externalId: "z" });
  st.upsertListing({ listingKey: "ashby:acme", complete: true, jobs: [j] }, T1);
  st.upsertListing({ listingKey: "ashby:acme", complete: true, jobs: [] }, T2);
  assert.equal(st.counts().open, 0);
  st.upsertListing({ listingKey: "ashby:acme", complete: true, jobs: [j] }, T3);
  assert.equal(st.counts().open, 1);
  st.close();
});

test("pipeline stages, notes and timeline", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "p1" }), raw({ externalId: "p2", title: "Data Scientist" })] }, T1);
  const [first] = st.listJobs();
  const id = first!.id;
  st.setStage(id, "saved", undefined, T1);
  st.setStage(id, "applied", "via referral", T2);
  st.setStage(id, "screening", undefined, T3);
  st.updateApplication(id, { notes: "recruiter call", nextActionAt: "2026-06-20" });
  const app = st.application(id);
  assert.equal(app?.stage, "screening");
  assert.equal(app?.appliedAt, T2);
  assert.equal(app?.notes, "recruiter call");
  assert.deepEqual(st.stageEvents(id).map((e) => e.stage), ["saved", "applied", "screening"]);
  assert.equal(st.listJobs({ stages: ["new"] }).length, 1);
  assert.equal(st.listJobs({ stages: ["screening"] }).length, 1);
  st.setStage(id, "new");
  assert.equal(st.application(id), undefined);
  assert.equal(st.listJobs({ stages: ["new"] }).length, 2);
  st.close();
});

test("saved searches and fetch runs", () => {
  const st = new Store(":memory:");
  const id = st.saveSearch({ name: "ML", enabled: true, spec: withDefaults({ titleKeywords: ["ml"] }) });
  st.saveSearch({ id, name: "ML jobs", enabled: false, spec: withDefaults({}) });
  assert.equal(st.getSearch(id)?.name, "ML jobs");
  assert.equal(st.getSearch(id)?.enabled, false);
  st.deleteSearch(id);
  assert.equal(st.listSearches().length, 0);

  const r1 = st.startRun("greenhouse:acme", T1);
  st.finishRun(r1, { ok: true, stats: { seen: 3, added: 3, updated: 0, closed: 0, addedIds: [] } });
  const r2 = st.startRun("greenhouse:acme-labs", T2);
  st.finishRun(r2, { ok: false, error: "HTTP 404" });
  assert.equal(st.lastRun("greenhouse:acme")?.added, 3);
  assert.equal(st.lastRun("greenhouse:acme-labs")?.ok, false);
  assert.equal(st.lastRun("")?.listingKey, "greenhouse:acme-labs");
  assert.equal(st.lastRun("greenhouse:acme-labs", true), undefined);
  st.close();
});

test("job lists are complete beyond 5000 rows and order by score, then date", () => {
  const st = new Store(":memory:");
  const jobs = Array.from({ length: 5002 }, (_, i) => raw({ externalId: `n${i}`, title: `Engineer ${i} team`, company: `Globex ${i}`, postedAt: T1 }));
  st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs }, T1);
  assert.equal(st.listJobs().length, 5002);
  const set = st.db.prepare("update jobs set score = ?, posted_at = ? where external_id = ?");
  set.run(10, T1, "n5000");
  set.run(90, T1, "n3");
  set.run(90, T3, "n7");
  set.run(90, null, "n9");
  // n9 has no posting date, so the day it was first seen (T1) stands in; ties go to the earlier record.
  assert.deepEqual(st.listJobs({ limit: 4 }).map((j) => j.externalId), ["n7", "n3", "n9", "n5000"]);
  assert.equal(st.listJobs().at(-1)?.score, null);
  st.close();
});
