import { test } from "node:test";
import assert from "node:assert/strict";
import { matches, inboxSort, rejectReason, sortJobs, blockedLast, withDefaults } from "../src/core/search.ts";
import { officeDaysNeeded } from "../src/core/requirements.ts";
import { annualTop } from "../src/core/enrich.ts";
import { scoreJob } from "../src/core/score.ts";
import { daysAgo, NOW, PROFILE, record } from "./helpers.ts";

const spec = (over: Parameters<typeof withDefaults>[0]) => withDefaults(over);

test("office days come from the posting, or five for a plainly onsite job, and none when remote", () => {
  assert.equal(officeDaysNeeded(record({ locationText: "Austin, TX", descriptionText: "3 days a week in our Austin office." })), 3);
  assert.equal(officeDaysNeeded(record({ locationText: "Austin, TX (On-site)", descriptionText: "Python." })), 5);
  assert.equal(officeDaysNeeded(record({ locationText: "Remote, US", descriptionText: "Python." })), 0);
  assert.equal(officeDaysNeeded(record({ locationText: "Austin, TX", descriptionText: "Python." })), undefined);
});

test("a saved search can hide jobs that need more office days, and keeps unstated ones", () => {
  const three = record({ locationText: "Austin, TX", descriptionText: "3 days a week in our Austin office." });
  const unstated = record({ locationText: "Austin, TX", descriptionText: "Python." });
  assert.equal(rejectReason(three, spec({ maxOfficeDays: 2 }), NOW), "office days");
  assert.equal(matches(three, spec({ maxOfficeDays: 3 }), NOW), true);
  assert.equal(matches(unstated, spec({ maxOfficeDays: 0 }), NOW), true);
});

test("minimum pay compares the top of the posted USD range for a year", () => {
  assert.equal(annualTop({ min: 40, max: 50, interval: "hour", origin: "text" }), 104_000);
  assert.equal(annualTop({ max: 9000, interval: "month", currency: "usd", origin: "structured" }), 108_000);
  assert.equal(annualTop({ max: 90_000, currency: "EUR", origin: "structured" }), undefined);
  const range = record({ descriptionText: "Pay: $90,000 - $120,000 per year." });
  assert.equal(matches(range, spec({ minPay: 120_000 }), NOW), true);
  assert.equal(rejectReason(range, spec({ minPay: 125_000 }), NOW), "pay below minimum");
  assert.equal(matches(record({ descriptionText: "Python." }), spec({ minPay: 125_000 }), NOW), true);
});

test("hard mismatches can be hidden even when the cap did not lower the total", () => {
  const job = record({ title: "Sales Director", locationText: "London, UK", descriptionText: "Quota." });
  job.score = scoreJob(job, PROFILE, NOW);
  assert.ok(job.score.mismatch);
  assert.ok(!job.score.parts.some((p) => p.key === "cap"), "a low total needs no cap");
  assert.equal(rejectReason(job, spec({ hideMismatch: true, hideBlocked: false }), NOW), "hard mismatch");
  const fits = record();
  fits.score = scoreJob(fits, PROFILE, NOW);
  assert.equal(fits.score.mismatch, undefined);
  assert.equal(matches(fits, spec({ hideMismatch: true }), NOW), true);
});

test("the inbox sorts by newest or posted pay and otherwise keeps fit order", () => {
  const old = record({ externalId: "old", postedAt: daysAgo(9), descriptionText: "$150,000 - $200,000" });
  const fresh = record({ externalId: "fresh", postedAt: daysAgo(1), descriptionText: "Python." });
  const mid = record({ externalId: "mid", postedAt: daysAgo(4), descriptionText: "$100,000 - $130,000" });
  const jobs = [mid, old, fresh];
  const ids = (sort: string | null) => sortJobs(jobs, inboxSort(sort), NOW).map((j) => j.externalId);
  assert.deepEqual(ids(null), ["mid", "old", "fresh"]);
  assert.deepEqual(ids("nonsense"), ["mid", "old", "fresh"]);
  assert.deepEqual(ids("new"), ["fresh", "mid", "old"]);
  assert.deepEqual(ids("pay"), ["old", "mid", "fresh"]);
  const blocked = { ...mid, score: { total: 90, blocked: true, parts: [], flags: [] } };
  assert.deepEqual(blockedLast([blocked, old, fresh]).map((j) => j.externalId), ["old", "fresh", "mid"]);
});
