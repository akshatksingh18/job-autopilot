// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOSEOUT_DAYS, closeout, withdrawalDraft } from "../src/core/closeout.ts";
import { buildDigest, digestNotice, digestText } from "../src/core/digest.ts";
import type { AppHistory } from "../src/core/insights.ts";
import { localDay } from "../src/core/day.ts";
import type { Stage } from "../src/core/types.ts";
import { NOW, daysAgo } from "./helpers.ts";

const app = (jobId: number, company: string, stage: Stage, applied: number, changed = applied, extra: Partial<AppHistory> = {}): AppHistory => ({
  jobId,
  title: "ML Engineer",
  company,
  source: "greenhouse",
  score: 70,
  visa: "unknown",
  sponsorInitial: null,
  stage,
  appliedAt: daysAgo(applied),
  updatedAt: daysAgo(changed),
  nextActionAt: null,
  events: [
    { stage: "applied", at: daysAgo(applied) },
    { stage, at: daysAgo(changed) },
  ],
  ...extra,
});

const histories = [
  app(1, "Globex", "accepted", 40, 2),
  app(2, "Initech", "applied", 30),
  app(3, "Umbrella", "interviewing", 25, 10),
  app(4, "Hooli", "offer", 35, 6),
  app(5, "Stark", "rejected", 20, 5),
  app(6, "Wayne", "applied", 1),
  app(7, "Acme", "saved", 20),
];

test("after an acceptance the live applications sent before it are listed, offers first", () => {
  const c = closeout(histories, NOW)!;
  assert.equal(c.accepted.company, "Globex");
  assert.equal(c.acceptedAt, daysAgo(2));
  assert.deepEqual(c.others.map((h) => h.company), ["Hooli", "Umbrella", "Initech"]);
});

test("nothing is listed without a recent acceptance", () => {
  assert.equal(closeout(histories.filter((h) => h.stage !== "accepted"), NOW), undefined);
  assert.equal(closeout([app(1, "Globex", "accepted", CLOSEOUT_DAYS + 20, CLOSEOUT_DAYS + 1), app(2, "Initech", "applied", CLOSEOUT_DAYS + 30)], NOW), undefined);
  assert.equal(closeout([histories[0]!], NOW), undefined);
});

test("a note on the accepted job does not move the acceptance date", () => {
  const noted = app(1, "Globex", "accepted", 40, 2);
  noted.events.push({ stage: "accepted", at: daysAgo(0), note: "Signed" });
  noted.updatedAt = daysAgo(0);
  assert.deepEqual(closeout([noted, app(6, "Wayne", "applied", 1)], NOW), undefined);
});

test("the note fits the stage and never names the accepted employer", () => {
  const c = closeout(histories, NOW)!;
  const [offer, interviewing, applied] = c.others.map((h) => withdrawalDraft(h, "Sam Example"));
  assert.match(offer!, /Subject: Offer for ML Engineer/);
  assert.match(offer!, /declining the offer/);
  assert.match(interviewing!, /withdrawing from the process/);
  assert.match(applied!, /please withdraw my application/);
  assert.match(applied!, /Sam Example$/);
  for (const note of [offer!, interviewing!, applied!]) assert.doesNotMatch(note, /Globex/);
  assert.match(withdrawalDraft({ ...c.others[2]!, contactName: "Alex Doe" }), /Hello Alex,/);
});

test("the digest lists them to withdraw and stops chasing them", () => {
  const d = buildDigest(
    {
      open: [],
      tracked: [],
      followUps: [{ jobId: 2, title: "ML Engineer", company: "Initech", stage: "applied", date: localDay(new Date(NOW)), url: "" }],
      histories,
      alertScore: 60,
      staleDays: 21,
      interviews: [],
      weeklyGoal: 0,
      offers: [],
      awaiting: [],
      today: localDay(new Date(NOW)),
    },
    daysAgo(1),
    NOW,
  );
  assert.equal(d.closeout?.others.length, 3);
  assert.equal(d.followUpsDue.length, 0);
  assert.equal(d.quiet.length, 0);
  assert.equal(d.stale.length, 0);
  assert.match(digestText(d), /To withdraw after accepting an offer \(3\)/);
  assert.match(digestNotice(d)!.title, /3 applications to withdraw/);
});
