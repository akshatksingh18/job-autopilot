import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSUMED_TO_OFFER, ASSUMED_TO_START, findStartDate, startLines, startPlan, startsTooLate } from "../src/core/startby.ts";
import { offerChecks, type OfferRow } from "../src/core/offers.ts";
import { normalizeProfile } from "../src/config.ts";
import type { AppHistory } from "../src/core/insights.ts";

test("a stated start date is read from the words around it", () => {
  const from = (text: string) => findStartDate(text)?.from;
  assert.equal(from("Anticipated start date: June 2027."), "2027-06-01");
  assert.equal(from("The start date for this role is August 16, 2027"), "2027-08-16");
  assert.equal(from("You must be available to start full-time in Summer 2027."), "2027-06-01");
  assert.equal(from("This position will begin in early September 2027"), "2027-09-01");
  assert.equal(from("Start date: 2027-03-08"), "2027-03-08");
  assert.equal(from("A 12-week internship starting in May or June 2027."), "2027-05-01");
  assert.equal(from("About the role\n• Starts January 2027"), "2027-01-01");
});

test("the earliest of several choices counts", () => {
  const found = findStartDate("Start date: January 2028 or June 2027.");
  assert.equal(found?.from, "2027-06-01");
  assert.match(found!.quote, /January 2028 or June 2027/);
});

test("latest-start wording and other dates are not a start date", () => {
  assert.equal(findStartDate("You must be able to start by June 2027."), undefined);
  assert.equal(findStartDate("Start date no later than June 2027."), undefined);
  assert.equal(findStartDate("Globex was started in March 2015. Start date: immediately."), undefined);
  assert.equal(findStartDate("A new office schedule starting in January 2027."), undefined);
  assert.equal(findStartDate("Start date: February 31, 2027"), undefined);
});

test("a posting is late only against a date the user set", () => {
  const job = { description: "Expected start date is September 2027." };
  assert.equal(startsTooLate(job, undefined), undefined);
  assert.equal(startsTooLate(job, "2027-09-01"), undefined);
  assert.equal(startsTooLate(job, "2027-08-31")?.from, "2027-09-01");
});

const history = (jobId: number, stage: AppHistory["stage"], appliedAt: string | null, offeredAt?: string): AppHistory => ({
  jobId,
  title: "ML Engineer",
  company: "Globex",
  source: "greenhouse",
  score: 70,
  visa: "unknown",
  sponsorInitial: null,
  stage,
  appliedAt,
  updatedAt: offeredAt ?? appliedAt ?? "2027-01-01T12:00:00Z",
  nextActionAt: null,
  events: offeredAt ? [{ stage: "offer", at: offeredAt }] : [],
});

const offer = (jobId: number, stage: OfferRow["stage"], startDate: string | null): OfferRow => ({
  jobId,
  title: "ML Engineer",
  company: "Globex",
  stage,
  base: 100_000,
  bonus: 0,
  equityPerYear: 0,
  signOn: 0,
  relocation: 0,
  ptoDays: null,
  startDate,
  deadline: null,
  notes: "",
  updatedAt: "2027-01-01T12:00:00Z",
});

test("without history the lead times are assumed and said to be", () => {
  const plan = startPlan("2027-06-01", "2027-01-01", [history(1, "screening", "2026-12-20T12:00:00Z")], [])!;
  assert.equal(plan.daysLeft, 151);
  assert.deepEqual(plan.toOffer, { days: ASSUMED_TO_OFFER, from: 0 });
  assert.deepEqual(plan.toStart, { days: ASSUMED_TO_START, from: 0 });
  assert.equal(plan.applyBy, "2027-03-16");
  const lines = startLines(plan, "2027-01-01");
  assert.match(lines[1]!, /Apply by Mar 16(, 2027)?.*\(assumed\)/);
  assert.match(lines[2]!, /1 application is/);
  assert.match(startLines(plan, "2027-04-01")[1]!, /would usually start late/);
});

test("two offers give the user's own lead times", () => {
  const histories = [
    history(1, "rejected", "2027-01-01T12:00:00Z", "2027-01-31T12:00:00Z"),
    history(2, "offer", "2027-01-01T12:00:00Z", "2027-02-10T12:00:00Z"),
  ];
  const offers = [offer(1, "rejected", "2027-02-10"), offer(2, "offer", "2027-07-01")];
  const plan = startPlan("2027-06-01", "2027-02-11", histories, offers)!;
  assert.deepEqual(plan.toOffer, { days: 35, from: 2 });
  assert.equal(plan.toStart.from, 2);
  assert.deepEqual(plan.late.map((o) => o.jobId), [2]);
  assert.match(startLines(plan, "2027-02-11")[0]!, /starts Jul 1(, 2027)?, after your date/);
});

test("an accepted offer that starts in time ends the plan", () => {
  const accepted = [history(1, "accepted", "2027-01-01T12:00:00Z")];
  assert.equal(startPlan("2027-06-01", "2027-02-01", accepted, [offer(1, "accepted", "2027-05-03")]), undefined);
  const undated = startPlan("2027-06-01", "2027-02-01", accepted, [offer(1, "accepted", null)])!;
  assert.match(startLines(undated, "2027-02-01")[0]!, /Record the accepted offer's start date/);
  assert.equal(startPlan("2027-06-01", "2027-02-01", accepted, [offer(1, "accepted", "2027-07-01")])!.late.length, 1);
  assert.equal(startPlan(undefined, "2027-02-01", accepted, []), undefined);
});

test("an offer that starts late is flagged with or without filed wages", () => {
  const checks = offerChecks(offer(1, "offer", "2027-06-11"), undefined, "2027-06-01");
  assert.equal(checks.length, 1);
  assert.match(checks[0]!.text, /10 days after/);
  assert.equal(offerChecks(offer(1, "offer", "2027-06-01"), undefined, "2027-06-01").length, 0);
});

test("the profile keeps only a real day", () => {
  assert.equal(normalizeProfile({ startBy: "2027-06-01" }).startBy, "2027-06-01");
  assert.equal(normalizeProfile({ startBy: "2027-02-31" }).startBy, undefined);
  assert.equal(normalizeProfile({ startBy: "June" }).startBy, undefined);
  assert.equal(normalizeProfile({ startBy: "" }).startBy, undefined);
});
