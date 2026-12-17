// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NEW_JOB_DAYS, newJob, newJobLines, stepWhen } from "../src/core/newjob.ts";
import type { OfferRow } from "../src/core/offers.ts";

const offer = (jobId: number, stage: OfferRow["stage"], startDate: string | null, updatedAt = "2026-03-01T00:00:00Z"): OfferRow => ({
  jobId, title: "ML Engineer", company: "Globex", stage, startDate, updatedAt,
  base: 150000, bonus: 0, equityPerYear: 0, signOn: 0, relocation: 0, ptoDays: null, deadline: null, notes: "",
});

test("nothing is shown without an accepted offer", () => {
  assert.equal(newJob([offer(1, "offer", "2026-04-01")], "2026-03-10"), undefined);
});

test("steps are dated from the start date and sorted", () => {
  const n = newJob([offer(1, "accepted", "2026-04-01")], "2026-03-10")!;
  assert.deepEqual(n.steps.map((s) => s.date), ["2026-03-18", "2026-03-25", "2026-03-30", "2026-04-01", "2026-05-01"]);
  assert.equal(n.steps[0]!.days, 8);
});

test("a step that is late before the start stays visible; after the start only what is ahead", () => {
  const before = newJob([offer(1, "accepted", "2026-04-01")], "2026-03-27")!;
  assert.equal(before.steps[0]!.days, -9);
  assert.match(stepWhen(-9), /overdue by 9 days/);
  const after = newJob([offer(1, "accepted", "2026-04-01")], "2026-04-05")!;
  assert.deepEqual(after.steps.map((s) => s.date), ["2026-05-01"]);
});

test("it goes away a month after the start, and without a date it only asks for one", () => {
  assert.equal(newJob([offer(1, "accepted", "2026-04-01")], "2026-05-02"), undefined);
  assert.ok(NEW_JOB_DAYS >= 30);
  const n = newJob([offer(1, "accepted", null)], "2026-03-10")!;
  assert.deepEqual(n.steps, []);
  assert.match(newJobLines(n)[0]!, /Add the start date to the Globex offer/);
});

test("the latest accepted offer wins", () => {
  const n = newJob([offer(1, "accepted", "2026-04-01", "2026-03-01T00:00:00Z"), offer(2, "accepted", "2026-06-01", "2026-03-05T00:00:00Z")], "2026-03-10")!;
  assert.equal(n.jobId, 2);
});
