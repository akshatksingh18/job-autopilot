// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedNote, decision, extensionDraft, speedUpDraft, toldNote } from "../src/core/decision.ts";
import { buildDigest, digestText } from "../src/core/digest.ts";
import type { AppHistory } from "../src/core/insights.ts";
import type { UpcomingInterview } from "../src/core/interviews.ts";
import type { OfferRow } from "../src/core/offers.ts";
import { addDays, localDay } from "../src/core/day.ts";
import type { Stage } from "../src/core/types.ts";
import { NOW, daysAgo } from "./helpers.ts";

const TODAY = "2026-03-02"; // a Monday
const MORNING = new Date(2026, 2, 2, 9).getTime();
const app = (jobId: number, company: string, stage: Stage, extra: Partial<AppHistory> = {}): AppHistory => ({
  jobId,
  title: "ML Engineer",
  company,
  source: "greenhouse",
  score: 70,
  visa: "unknown",
  sponsorInitial: null,
  stage,
  appliedAt: daysAgo(20),
  updatedAt: daysAgo(3),
  nextActionAt: null,
  events: [{ stage, at: daysAgo(3) }],
  ...extra,
});
const offer = (jobId: number, company: string, deadline: string | null, stage: Stage = "offer"): OfferRow => ({
  jobId,
  company,
  title: "ML Engineer",
  stage,
  base: 150000,
  bonus: 0,
  equityPerYear: 0,
  signOn: 0,
  relocation: 0,
  ptoDays: null,
  startDate: null,
  deadline,
  notes: "",
  updatedAt: daysAgo(1),
});
const round = (jobId: number, company: string, date: string, extra: Partial<UpcomingInterview> = {}): UpcomingInterview =>
  ({ id: jobId * 10, jobId, company, title: "ML Engineer", at: `${date}T10:00`, minutes: 60, kind: "technical", outcome: null, ...extra }) as UpcomingInterview;

const histories = [app(1, "Globex", "offer"), app(2, "Initech", "screening"), app(3, "Umbrella", "interviewing"), app(4, "Hooli", "applied"), app(5, "Stark", "rejected")];

test("an open offer lists what else is under way, booked rounds first", () => {
  const d = decision([offer(1, "Globex", "2026-03-06")], histories, [round(3, "Umbrella", "2026-03-10")], TODAY, MORNING)!;
  assert.equal(d.deadline, "2026-03-06");
  assert.equal(d.days, 4);
  assert.equal(d.unanswered, 1);
  assert.deepEqual(d.others.map((r) => [r.history.company, r.late]), [["Umbrella", true], ["Initech", false]]);
  // 5 days after the round is a Sunday, so the following Monday.
  assert.equal(d.offers[0]!.until, "2026-03-16");
  assert.match(d.offers[0]!.reason, /last booked round \(Umbrella, Mar 10(, 2026)?\)/);
});

test("without a later round a week is asked for, and finished or past rounds do not count", () => {
  const rounds = [round(3, "Umbrella", "2026-02-27"), round(2, "Initech", "2026-03-20", { outcome: "cancelled" }), round(5, "Stark", "2026-03-20"), round(2, "Initech", TODAY, { at: `${TODAY}T00:00`, minutes: 5 })];
  const d = decision([offer(1, "Globex", "2026-03-06")], histories, rounds, TODAY, MORNING)!;
  assert.equal(d.offers[0]!.until, "2026-03-13");
  assert.match(d.offers[0]!.reason, /a week more/);
  assert.ok(d.others.every((r) => !r.next && !r.late));
});

test("notes on the timeline count only for the date they were about", () => {
  const noted = [
    app(1, "Globex", "offer", { events: [{ stage: "offer", at: daysAgo(1), note: askedNote("2026-03-06", "2026-03-13") }] }),
    app(2, "Initech", "screening", { events: [{ stage: "screening", at: daysAgo(1), note: toldNote("2026-03-06") }] }),
  ];
  const same = decision([offer(1, "Globex", "2026-03-06")], noted, [], TODAY, NOW)!;
  assert.ok(same.offers[0]!.askedAt && same.others[0]!.toldAt);
  const moved = decision([offer(1, "Globex", "2026-03-20")], noted, [], TODAY, NOW)!;
  assert.equal(moved.offers[0]!.askedAt, undefined);
  assert.equal(moved.others[0]!.toldAt, undefined);
});

test("nothing without an open dated offer, or after accepting one", () => {
  assert.equal(decision([offer(1, "Globex", null)], histories, [], TODAY, NOW), undefined);
  assert.equal(decision([offer(1, "Globex", "2026-03-01")], histories, [], TODAY, NOW), undefined);
  assert.equal(decision([offer(1, "Globex", "2026-03-06", "rejected")], histories, [], TODAY, NOW), undefined);
  const accepted = [...histories, app(9, "Wayne", "accepted", { updatedAt: daysAgo(1), events: [{ stage: "accepted", at: daysAgo(1) }] })];
  assert.equal(decision([offer(1, "Globex", "2026-03-06")], accepted, [], TODAY, NOW), undefined);
});

test("the notes name no other company or figure", () => {
  const ask = extensionDraft(offer(1, "Globex", "2026-03-06"), "2026-03-13", "Alex Doe", "Sam Example");
  assert.match(ask, /Hello Alex,/);
  assert.match(ask, /until March 13, 2026 to/);
  assert.match(ask, /Sam Example$/);
  assert.doesNotMatch(ask, /another offer|150/);
  const speed = speedUpDraft(app(3, "Umbrella", "interviewing"), "2026-03-06");
  assert.match(speed, /answer by March 6, 2026/);
  assert.doesNotMatch(speed, /Globex|150/);
});

test("the digest counts the processes still running beside an offer deadline", () => {
  const today = localDay(new Date(NOW));
  const d = buildDigest(
    {
      open: [],
      tracked: [],
      followUps: [],
      histories,
      alertScore: 60,
      staleDays: 21,
      interviews: [],
      weeklyGoal: 0,
      offers: [offer(1, "Globex", addDays(today, 3))],
      awaiting: [],
      today,
    },
    daysAgo(1),
    NOW,
  );
  assert.equal(d.racing, 2);
  assert.match(digestText(d), /2 other processes are still under way/);
});
