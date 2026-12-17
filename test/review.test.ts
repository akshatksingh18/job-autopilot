// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReview } from "../src/core/review.ts";
import { IMPORT_UNDATED_NOTE } from "../src/core/applications.ts";
import type { AppHistory } from "../src/core/insights.ts";

// Wednesday 2026-06-17 noon UTC; the weeks start Monday 06-15, 06-08, 06-01, 05-25.
const NOW = Date.parse("2026-06-17T12:00:00Z");
const at = (day: string) => `${day}T12:00:00.000Z`;

function app(over: Partial<AppHistory>): AppHistory {
  return {
    jobId: 1, title: "ML Engineer", company: "Globex", source: "greenhouse", score: 80, visa: "unknown", sponsorInitial: null,
    stage: "applied", appliedAt: at("2026-06-09"), updatedAt: at("2026-06-09"), nextActionAt: null,
    events: [{ stage: "applied", at: at("2026-06-09") }],
    ...over,
  };
}

test("counts applications and answers in the week they happened", () => {
  const r = buildReview([
    app({ jobId: 1, stage: "interviewing", events: [{ stage: "applied", at: at("2026-06-09") }, { stage: "screening", at: at("2026-06-11") }, { stage: "interviewing", at: at("2026-06-16") }] }),
    app({ jobId: 2, stage: "rejected", appliedAt: at("2026-06-02"), events: [{ stage: "applied", at: at("2026-06-02") }, { stage: "rejected", at: at("2026-06-10") }] }),
    app({ jobId: 3, stage: "saved", appliedAt: null, events: [{ stage: "saved", at: at("2026-06-10") }] }),
  ], { now: NOW, goal: 2 });
  assert.deepEqual(r.weeks.map((w) => w.week), ["2026-06-15", "2026-06-08", "2026-06-01", "2026-05-25"]);
  assert.deepEqual(r.weeks.map((w) => w.applied), [0, 1, 1, 0]);
  assert.deepEqual(r.weeks.map((w) => w.heardBack), [0, 2, 0, 0]);
  assert.deepEqual(r.weeks.map((w) => w.interviews), [1, 0, 0, 0]);
  assert.deepEqual(r.weeks.map((w) => w.rejections), [0, 1, 0, 0]);
  assert.match(r.reading.join(" "), /Last week you sent 1 application against a goal of 2, 1 short\./);
  assert.match(r.reading.join(" "), /2 employers answered\./);
});

test("reading compares with the week before and skips a goal of zero", () => {
  const r = buildReview([
    app({ jobId: 1, appliedAt: at("2026-06-09"), events: [{ stage: "applied", at: at("2026-06-09") }] }),
    app({ jobId: 2, appliedAt: at("2026-06-10"), events: [{ stage: "applied", at: at("2026-06-10") }] }),
    app({ jobId: 3, appliedAt: at("2026-06-03"), events: [{ stage: "applied", at: at("2026-06-03") }] }),
  ], { now: NOW, goal: 0 });
  assert.equal(r.reading[0], "Last week you sent 2 applications.");
  assert.equal(r.reading[1], "That is up from 1 the week before.");
});

test("imported records with no date are not counted as answers", () => {
  const r = buildReview([
    app({ stage: "rejected", events: [{ stage: "applied", at: at("2026-06-09") }, { stage: "rejected", at: at("2026-06-10"), note: IMPORT_UNDATED_NOTE }] }),
  ], { now: NOW });
  assert.equal(r.weeks[1]!.heardBack, 0);
  assert.equal(r.weeks[1]!.applied, 1);
});

test("nothing recorded gives no reading", () => {
  const r = buildReview([], { now: NOW });
  assert.deepEqual(r.reading, []);
  assert.equal(r.weeks.length, 4);
});
