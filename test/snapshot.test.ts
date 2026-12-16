// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/db/store.ts";
import { changeSummary, changedPostings, postingChanges, type PostingSnapshot } from "../src/core/snapshot.ts";
import { raw, record } from "./helpers.ts";

const TEXT = "We use Python to ship models. 2+ years of experience required.\n- Remote friendly team";
const snap = (over: Partial<PostingSnapshot> = {}): PostingSnapshot => ({
  takenAt: "2026-06-01T00:00:00.000Z",
  title: "Machine Learning Engineer",
  locationText: "New York, NY",
  description: TEXT,
  workplace: undefined,
  salary: { min: 140000, max: 170000, currency: "USD", interval: "year", origin: "structured" },
  seen: null,
  ...over,
});
const now = (description: string, salary = snap().salary) => record({ descriptionText: description, salary }, { stage: "applied" });

test("reformatting is not a change", () => {
  assert.equal(postingChanges(snap(), now("We use Python to ship models.   2+ years of experience required\n\n* remote friendly team")), undefined);
});

test("edited sentences, pay and years asked are reported", () => {
  const c = postingChanges(snap(), now("We use Python to ship models. 5+ years of experience required.\n- Remote friendly team", { min: 120000, max: 150000, currency: "USD", interval: "year", origin: "structured" }))!;
  assert.deepEqual(c.added, ["5+ years of experience required."]);
  assert.deepEqual(c.removed, ["2+ years of experience required."]);
  assert.deepEqual(c.facts, ["Pay: was USD 140,000 – 170,000 per year, now USD 120,000 – 150,000 per year.", "Experience asked: was 2+ years, now 5+ years."]);
  assert.match(changeSummary(c), /1 sentence added, 1 sentence removed\.$/);
  assert.equal(postingChanges(snap({ seen: c.signature }), now("We use Python to ship models. 5+ years of experience required.\n- Remote friendly team", { min: 120000, max: 150000, currency: "USD", interval: "year", origin: "structured" }))!.seen, true);
});

test("a repost is reported even when the text is the same, until seen", () => {
  const repost = { jobId: 7, firstSeen: "2026-06-10T00:00:00.000Z" };
  const job = now(TEXT);
  const c = postingChanges(snap(), job, repost)!;
  assert.match(changeSummary(c), /Listed again as a new posting on 2026-06-10\./);
  assert.equal(changedPostings([{ job, snapshot: snap(), repost }]).length, 1);
  assert.equal(changedPostings([{ job, snapshot: snap({ seen: c.signature }), repost }]).length, 0);
});

test("the store keeps the text when an application is sent and drops it if that is undone", () => {
  const st = new Store(":memory:");
  const listing = (salary?: { min: number; origin: "structured" }) => ({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ salary })] });
  st.upsertListing(listing());
  const id = st.jobByExternal("greenhouse", "1")!.id;
  st.setStage(id, "saved");
  assert.equal(st.postingSnapshot(id), undefined);
  st.setStage(id, "applied", undefined, "2026-06-02T00:00:00.000Z");
  // A change to structured pay alone is picked up.
  assert.equal(st.upsertListing(listing({ min: 150000, origin: "structured" })).updated, 1);
  st.setStage(id, "screening");
  assert.equal(st.postingSnapshot(id)!.takenAt, "2026-06-02T00:00:00.000Z");
  assert.equal(st.keptPostings().length, 1);
  assert.equal(changedPostings(st.keptPostings()).length, 1);
  st.setStage(id, "applying");
  assert.equal(st.postingSnapshot(id), undefined);
  st.close();
});

test("imported applications matched to a stored posting keep its text", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw()] });
  const id = st.jobByExternal("greenhouse", "1")!.id;
  st.importApplications([{ company: "Acme Robotics", title: "Machine Learning Engineer", url: "https://example.com/jobs/1", location: "New York, NY", stage: "applied", appliedOn: null, updatedOn: null, notes: "" }]);
  assert.ok(st.postingSnapshot(id));
  st.close();
});
