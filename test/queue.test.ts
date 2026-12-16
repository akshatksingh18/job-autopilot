// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { waitingToApply } from "../src/core/queue.ts";
import { isReferralAsk, referralAskNote } from "../src/core/contacts.ts";
import { buildDigest, digestNotice, digestText } from "../src/core/digest.ts";
import { timingBand, type AppHistory } from "../src/core/insights.ts";
import type { ScoreResult } from "../src/core/types.ts";
import { NOW, daysAgo, record } from "./helpers.ts";

const score = (total: number, blocked = false) => ({ total, blocked, parts: [], flags: [] }) as unknown as ScoreResult;

const hist = (jobId: number, stage: AppHistory["stage"], events: AppHistory["events"], nextActionAt: string | null = null): AppHistory => ({
  jobId, title: `Role ${jobId}`, company: "Globex", source: "lever", score: 70, visa: "unknown", sponsorInitial: null,
  stage, appliedAt: null, updatedAt: events.at(-1)!.at, nextActionAt, events,
});
const saved = (jobId: number, ago: number, next: string | null = null) => hist(jobId, "saved", [{ stage: "saved", at: daysAgo(ago) }], next);
const job = (id: number, extra: Parameters<typeof record>[1] = {}, company = "Globex") =>
  record({ title: `Role ${id}`, company, postedAt: daysAgo(12) }, { id, stage: "saved", score: score(70), ...extra });

test("saved jobs are listed once they have waited, best first, with the next step", () => {
  const list = waitingToApply(
    [
      job(1), job(2), job(3, { score: score(90) }, "Initech"), job(4, { stage: "applying" }), job(5, { closedAt: daysAgo(1) }),
      job(6, { source: "import" }), job(7), job(8, { score: score(99, true) }), job(9, { duplicateOf: 1 }),
    ],
    [
      saved(1, 5), saved(2, 1), saved(3, 4),
      hist(4, "applying", [{ stage: "saved", at: daysAgo(9) }, { stage: "applying", at: daysAgo(2) }]),
      saved(5, 9), saved(6, 9), saved(7, 9, "2026-06-20"), saved(8, 9), saved(9, 9),
    ],
    { now: NOW, peopleAt: (c) => (c === "Initech" ? 2 : 0) },
  );
  assert.deepEqual(list.map((w) => [w.job.id, w.kind, w.days]), [[3, "ask", 4], [4, "finish", 9], [1, "fresh", 5], [8, "blocked", 9]]);
  assert.equal(list[0]!.listedDays, 12);
  assert.match(list[0]!.advice, /2 people there/);
});

test("notes keep the waiting count, a referral ask changes the advice and old postings are called out", () => {
  const asked = hist(1, "saved", [{ stage: "saved", at: daysAgo(10) }, { stage: "saved", at: daysAgo(6), note: referralAskNote("Sam Example") }], "2026-06-14");
  const [a] = waitingToApply([job(1)], [asked], { now: NOW, peopleAt: () => 3 });
  assert.deepEqual([a!.kind, a!.days, a!.remindedFor], ["asked", 10, "2026-06-14"]);
  const [o] = waitingToApply([job(2, { postedAt: daysAgo(45), repostCount: 1 })], [saved(2, 4)], { now: NOW });
  assert.equal(o!.kind, "old");
  assert.match(o!.advice, /reposted/);
  const restarted = hist(3, "saved", [{ stage: "saved", at: daysAgo(30) }, { stage: "new", at: daysAgo(20) }, { stage: "saved", at: daysAgo(1) }]);
  assert.deepEqual(waitingToApply([job(3)], [restarted], { now: NOW }), []);
  assert.equal(isReferralAsk("Followed up"), false);
  assert.equal(isReferralAsk(null), false);
});

test("the digest lists the queue once and not again under follow-ups", () => {
  const d = buildDigest(
    {
      open: [], tracked: [job(1)], histories: [saved(1, 5, "2026-06-15")],
      followUps: [{ jobId: 1, title: "Role 1", company: "Globex", stage: "saved", date: "2026-06-15", url: "" }],
      alertScore: 70, staleDays: 21, interviews: [], weeklyGoal: 0, offers: [], awaiting: [], today: "2026-06-15",
    },
    daysAgo(1),
    NOW,
  );
  assert.equal(d.toApply.length, 1);
  assert.equal(d.followUpsDue.length, 0);
  assert.equal(digestNotice(d)?.title, "Today: 1 saved job to apply to");
  assert.equal(digestNotice(d)?.body, "Apply: Role 1 — Globex");
  assert.match(digestText(d), /Saved, not applied yet \(1\)\n {2}5d waiting {2}Role 1 — Globex {2}#1/);
});

test("timing bands compare the applied date with the posting date", () => {
  const at = (listed: number | null, applied: number) => timingBand({ listedAt: listed === null ? null : daysAgo(listed), appliedAt: daysAgo(applied), events: [] });
  assert.deepEqual([at(10, 9), at(10, 4), at(20, 5), at(60, 5), at(null, 5), at(1, 9), at(5, 5.5)], [
    "within 2 days", "3–7 days", "8–30 days", "over 30 days", "date unknown", "date unknown", "within 2 days",
  ]);
});
