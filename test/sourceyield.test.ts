import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceYields, type ListingJob } from "../src/core/sourceyield.ts";
import type { AppHistory } from "../src/core/insights.ts";
import { Store } from "../src/db/store.ts";
import { NOW, daysAgo, raw } from "./helpers.ts";

let next = 0;
const job = (listingKey: string, over: Partial<ListingJob> = {}): ListingJob => ({
  id: ++next,
  listingKey,
  duplicate: false,
  firstSeen: daysAgo(30),
  score: 40,
  stage: null,
  ...over,
});

const history = (jobId: number, stage: AppHistory["stage"]): AppHistory => ({
  jobId,
  title: "Engineer",
  company: "Globex",
  source: "greenhouse",
  score: 80,
  visa: "unknown",
  sponsorInitial: null,
  stage,
  appliedAt: daysAgo(10),
  updatedAt: daysAgo(5),
  nextActionAt: null,
  events: [],
});

const run = (keys: string[], jobs: ListingJob[], histories: AppHistory[] = []) =>
  sourceYields(keys.map((key) => ({ key, name: key })), jobs, histories, { alertScore: 70, now: NOW });

test("counts what each source led to and puts the productive one first", () => {
  const applied = job("greenhouse:globex", { score: 85, stage: "interviewing" });
  const rows = run(
    ["greenhouse:acme", "greenhouse:globex", "remotive"],
    [
      job("greenhouse:acme", { score: 90 }),
      job("greenhouse:acme", { stage: "dismissed" }),
      applied,
      job("greenhouse:globex", { stage: "saved" }),
      job("remotive:software-dev:", { duplicate: true, score: 95 }),
      job("lever:removed"),
    ],
    [history(applied.id, "interviewing")],
  );
  assert.deepEqual(rows.map((r) => r.key), ["greenhouse:globex", "greenhouse:acme", "remotive"]);
  const [globex, acme, remotive] = rows;
  assert.deepEqual([globex!.listed, globex!.saved, globex!.applied, globex!.responded, globex!.interviewed], [2, 2, 1, 1, 1]);
  assert.deepEqual([acme!.listed, acme!.matches, acme!.dismissed, acme!.saved, acme!.note], [2, 1, 1, 0, null]);
  assert.deepEqual([remotive!.listed, remotive!.onlyHere, remotive!.matches], [1, 0, 0]);
});

test("a source is questioned only after three weeks with nothing kept", () => {
  const many = (key: string, over: Partial<ListingJob>, count = 5) => Array.from({ length: count }, () => job(key, over));
  const note = (jobs: ListingJob[]) => run(["hn"], jobs)[0]!.note;
  assert.match(note(many("hn:1", {}))!, /No job has scored 70 or more in 30 days/);
  assert.equal(note(many("hn:1", { firstSeen: daysAgo(5) })), null);
  assert.match(note(many("hn:1", { duplicate: true }))!, /also comes from another source/);
  assert.equal(note(many("hn:1", { duplicate: true }, 2)), null);
  assert.match(note(many("hn:1", { stage: "dismissed", score: 80 }))!, /dismissed 5 of its jobs/);
  assert.equal(note([...many("hn:1", {}), job("hn:2", { stage: "saved" })]), null);
  assert.equal(note(many("hn:1", { score: 75 })), null);
  assert.equal(note([]), null);
});

test("the store reads each job with its listing, duplicate state and stage", () => {
  const store = new Store(":memory:");
  store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw()] });
  store.upsertListing({ listingKey: "arbeitnow", complete: false, jobs: [raw({ source: "arbeitnow", externalId: "a1" })] });
  const [first] = store.listingJobs().filter((j) => j.listingKey === "greenhouse:acme");
  store.setStage(first!.id, "saved");
  const rows = store.listingJobs();
  assert.deepEqual(
    rows.map((r) => [r.listingKey, r.duplicate, r.stage]).sort(),
    [["arbeitnow", true, null], ["greenhouse:acme", false, "saved"]],
  );
  store.close();
});
