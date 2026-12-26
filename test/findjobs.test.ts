import assert from "node:assert/strict";
import { test } from "node:test";
import { marketPay } from "../src/core/marketpay.ts";
import { otherJobs, titleLikeness } from "../src/core/similar.ts";
import { stillOpen } from "../src/core/stillopen.ts";
import type { JobRecord, ScoreResult } from "../src/core/types.ts";
import { comparePage, topOf } from "../src/web/compare.ts";
import { daysAgo, NOW, record } from "./helpers.ts";

const score = (total: number, blocked = false): ScoreResult => ({ total, blocked, parts: [], flags: [] });
const job = (id: number, over: Partial<JobRecord> = {}): JobRecord => record({}, { id, dedupeKey: `k${id}`, score: score(60), ...over });
const pay = (min: number, max: number, currency = "USD") => ({ min, max, currency, interval: "year", origin: "text" }) as JobRecord["salary"];

test("titles are alike by the work they name, not the level or the word engineer", () => {
  assert.equal(titleLikeness("Senior ML Engineer", "Machine Learning Engineer II"), 1);
  assert.ok(titleLikeness("Machine Learning Engineer", "Sales Engineer") < 0.5);
  assert.equal(titleLikeness("", ""), 0);
});

test("similar jobs come from other companies, two each at most, and never one passed on or ruled out", () => {
  const me = job(1);
  const open = [
    me,
    job(2, { company: "Globex" }), job(3, { company: "Globex", score: score(80) }), job(4, { company: "Globex", score: score(70), description: "Another team, with another posting text of its own." }),
    job(5, { company: "Initech", stage: "dismissed" }), job(6, { company: "Initech", score: score(90, true) }), job(7, { company: "Initech", title: "Account Executive" }),
    job(8, { title: "Data Analyst", score: score(40) }), job(9, { title: "Recruiter", score: score(20) }),
  ];
  const o = otherJobs(me, open, NOW);
  assert.deepEqual(o.similar.map((j) => j.id), [3, 4]);
  assert.deepEqual(o.sameCompany.map((j) => j.id), [8, 9]);
  const stale = job(10, { company: "Umbrella", score: score(95), postedAt: daysAgo(300) });
  assert.deepEqual(otherJobs(me, [stale, ...open], NOW).similar.map((j) => j.id), [3, 4, 10], "a recent posting comes before an old one");
  const weak = job(11, { company: "Vandelay", score: score(45) });
  const abroad = job(12, { company: "Hooli", score: { ...score(90), abroad: true } });
  assert.deepEqual(otherJobs(me, [weak, abroad, stale, ...open], NOW).similar.map((j) => j.id), [3, 4, 10, 12, 11], "weak fits and jobs abroad come after the ones that fit");
  assert.equal(otherJobs(job(1, { score: { ...score(60), abroad: true } }), [abroad, stale], NOW).similar[0]!.id, 12, "from a job abroad, others abroad count as fitting");
});

test("whether a posting is still open is read from its own signs", () => {
  const pattern = { medianDays: 20, closed: 6, recent: 1, reposted: 0 };
  assert.equal(stillOpen(job(1), pattern, NOW)!.verdict, "Looks open");
  const old = stillOpen(job(1, { postedAt: daysAgo(50) }), pattern, NOW)!;
  assert.equal(old.verdict, "Probably open, one thing to check");
  assert.match(old.signs.at(-1)!.text, /50 days ago, and roles here usually stay up 20 days/);
  assert.equal(stillOpen(job(1, { postedAt: daysAgo(90), repostCount: 2 }), undefined, NOW)!.verdict, "Check before you spend time on it");
  assert.equal(stillOpen(job(1, { title: "Talent Community" }), undefined, NOW)!.verdict, "Not a live opening");
  assert.equal(stillOpen(job(1, { closedAt: daysAgo(3) }), undefined, NOW)!.signs[0]!.text, "Taken down 3 days ago");
  assert.match(stillOpen(job(1, { lastSeen: daysAgo(5) }), undefined, NOW)!.signs[0]!.text, /Last on the company's own board 5 days ago/);
  assert.equal(stillOpen(job(1, { source: "remotive" }), undefined, NOW)!.signs[0]!.ok, false);
  assert.equal(stillOpen(job(1, { source: "import" }), undefined, NOW), undefined);
});

test("pay of jobs that fit is grouped by country, never mixing currencies", () => {
  const us = [100, 120, 140, 160, 180].map((k, n) => job(n + 1, { salary: pay(k * 1000 - 10_000, k * 1000 + 10_000) }));
  const uk = [70, 80].map((k, n) => job(n + 10, { locationText: "London", salary: pay(k * 1000, k * 1000, "GBP") }));
  const r = marketPay([...us, ...uk, job(23, { company: "Globex", salary: pay(200_000, 200_000) }), ...[24, 25, 26].map((id) => job(id, { company: "Globex", salary: pay(200_000, 200_000) })), job(20), job(21, { score: score(30), salary: pay(1, 2) }), job(22, { locationText: "United States or Canada", salary: pay(300_000, 300_000) })], 130_000);
  assert.deepEqual(r.rows, [{ country: "United States", currency: "USD", count: 6, low: 125_000, middle: 150_000, high: 175_000, reach: 4 }]);
  assert.equal(r.fitting, 13);
  assert.equal(r.stated, 12);
});

test("compare marks a best value only when there is something to beat", () => {
  assert.equal(topOf([1, undefined, 3]), 3);
  assert.equal(topOf([3, 3]), undefined);
  assert.equal(topOf([3, undefined]), undefined);
  const ctx = { csrf: "t", nav: "pipeline" as const, refreshing: false };
  const two = [job(1, { stage: "saved", salary: pay(1e5, 2e5) }), job(2, { stage: "applying", company: "<b>Globex</b>", salary: pay(1e5, 1.5e5) })];
  const page = comparePage(ctx, { choices: two, chosen: two, needsSponsorship: true, knows: () => 0 });
  assert.equal(page.match(/Highest/g)?.length, 1);
  assert.ok(!page.includes("<b>Globex</b>"));
  assert.match(comparePage(ctx, { choices: [], chosen: [], needsSponsorship: false, knows: () => 0 }), /Save at least two jobs/);
});
