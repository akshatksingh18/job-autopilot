// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/db/store.ts";
import { findDeadline } from "../src/core/deadline.ts";
import { daysUntil } from "../src/core/offers.ts";
import { inferSeniority } from "../src/core/enrich.ts";
import { inferMinYears } from "../src/core/years.ts";
import { waitingToApply } from "../src/core/queue.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { followUpsIcs } from "../src/core/export.ts";
import type { AppHistory } from "../src/core/insights.ts";
import { NOW, PROFILE, daysAgo, raw, record } from "./helpers.ts";

const REF = Date.parse("2026-06-10T00:00:00Z");
const dateOf = (text: string) => findDeadline(text, REF)?.date;

test("a deadline is read from the words around a date", () => {
  assert.equal(dateOf("Apply by June 30, 2026."), "2026-06-30");
  assert.equal(dateOf("Application deadline: 2026-07-01"), "2026-07-01");
  assert.equal(dateOf("Applications close on Friday, 3 July"), "2026-07-03");
  assert.equal(dateOf("Applications will be accepted until 7/15/2026."), "2026-07-15");
  assert.equal(dateOf("Closing date: 25/06/26"), "2026-06-25");
  assert.equal(dateOf("Applications are due by 11:59pm PT on Sept. 1st"), "2026-09-01");
  assert.equal(dateOf("Apply before Jan 5"), "2027-01-05");
  assert.equal(dateOf("Apply by June 20. Update: applications close July 20."), "2026-07-20");
  assert.equal(findDeadline("Please apply by June 30, 2026 to be considered", REF)!.quote, "apply by June 30, 2026");
});

test("other dates are not deadlines", () => {
  for (const text of [
    "Start date: June 30, 2026",
    "Apply by sending your resume. We were founded on May 4, 2019.",
    "You may apply 3 times in 12 months",
    "Apply by Feb 30, 2026",
    "Applications are reviewed on a rolling basis starting June 1",
  ]) assert.equal(dateOf(text), undefined, text);
  assert.equal(daysUntil("2026-06-30", "2026-06-10"), 20);
});

test("numbered levels and years asked without the word experience", () => {
  assert.deepEqual(
    ["Software Engineer 1", "Software Engineer 2, Platform", "SDE-3", "Data Scientist 2", "Senior Engineer 2", "Engineer - 3 month contract", "Engineer (2 openings)", "Engineer 2027 cohort"].map(inferSeniority),
    ["entry", "mid", "senior", "mid", "senior", "unknown", "unknown", "unknown"],
  );
  assert.equal(inferMinYears("5+ years of software development"), 5);
  assert.equal(inferMinYears("3-5 years building web services"), 3);
  assert.equal(inferMinYears("For over 10+ years building trust, we have grown."), undefined);
  assert.equal(inferMinYears("Founded 12 years ago, shipping daily."), undefined);
});

test("scores are re-done once after the reading rules change", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-"));
  const path = join(dir, "jobs.db");
  let store = new Store(path);
  assert.equal(store.scoresOutdated, false);
  store.upsertListing({ listingKey: "lever:globex", complete: true, jobs: [raw()] });
  store.setMeta("enrich_version", "0");
  store.close();
  store = new Store(path);
  assert.equal(store.scoresOutdated, true);
  store.rescoreAll(PROFILE, { ids: [1] });
  assert.equal(store.scoresOutdated, true);
  store.rescoreAll(PROFILE);
  assert.equal(store.scoresOutdated, false);
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

test("a close deadline moves a saved job to the top and is checked before applying", () => {
  const today = new Date(NOW).toISOString().slice(0, 10);
  const inDays = (n: number) => new Date(NOW + n * 86_400_000).toISOString().slice(0, 10);
  const hist = (jobId: number, ago: number): AppHistory => ({
    jobId, title: `Role ${jobId}`, company: "Globex", source: "lever", score: 70, visa: "unknown", sponsorInitial: null,
    stage: "saved", appliedAt: null, updatedAt: daysAgo(ago), nextActionAt: null, events: [{ stage: "saved", at: daysAgo(ago) }],
  });
  const job = (id: number, description: string) =>
    record({ title: `Role ${id}`, company: "Globex", descriptionText: description }, { id, stage: "saved", score: { total: 80 - id, blocked: false, parts: [], flags: [] } as never });
  const soon = job(3, `Apply by ${inDays(2)}.`);
  const list = waitingToApply([job(1, "No date here"), job(2, `Apply by ${inDays(-1)}.`), soon], [hist(1, 5), hist(2, 5), hist(3, 0)], { now: NOW, today });
  assert.deepEqual(list.map((w) => [w.job.id, w.closesIn]), [[3, 2], [1, null], [2, -1]]);
  assert.match(list[0]!.advice, /^Closes in 2 days\./);
  assert.match(list[2]!.advice, /deadline has passed/);
  assert.ok(preApplyChecks(soon, { now: NOW }).some((c) => c.level === "warn" && c.text.startsWith("Closes in 2 days")));
  assert.equal(preApplyChecks(job(4, `Apply by ${inDays(-3)}.`), { now: NOW })[0]!.level, "stop");
  const ics = followUpsIcs([], NOW, [], [{ jobId: 3, title: "Role 3", company: "Globex", date: "2026-06-30", url: "https://example.com/3" }]);
  assert.match(ics, /UID:job-3-deadline@/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260630\r\nDTEND;VALUE=DATE:20260701/);
});

test("a comma after the month does not hide a deadline", () => {
  assert.equal(dateOf("Application Deadline: July, 17 2026"), "2026-07-17");
});
