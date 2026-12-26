// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, digestDue, digestNotice, digestSince, digestText } from "../src/core/digest.ts";
import { localDay } from "../src/core/day.ts";
import { todayQueue } from "../src/core/todayqueue.ts";
import type { ScoreResult } from "../src/core/types.ts";
import { NOW, daysAgo, record } from "./helpers.ts";

const score = (total: number, blocked = false) => ({ total, blocked, parts: [], flags: [] }) as unknown as ScoreResult;

const input = {
  open: [
    record({ title: "Fresh strong" }, { id: 1, firstSeen: daysAgo(0.5), score: score(85) }),
    record({ title: "Fresh weak" }, { id: 2, firstSeen: daysAgo(0.5), score: score(40) }),
    record({ title: "Old strong" }, { id: 3, firstSeen: daysAgo(3), score: score(90) }),
    record({ title: "Fresh blocked" }, { id: 4, firstSeen: daysAgo(0.5), score: score(95, true) }),
    record({ title: "Fresh but saved" }, { id: 5, firstSeen: daysAgo(0.5), score: score(88), stage: "saved" }),
    record({ title: "Fresher strong" }, { id: 6, firstSeen: daysAgo(0.2), score: score(92) }),
  ],
  tracked: [
    record({ title: "Saved, closed today" }, { id: 7, stage: "saved", closedAt: daysAgo(0.3) }),
    record({ title: "Saved, closed long ago" }, { id: 8, stage: "saved", closedAt: daysAgo(10) }),
    record({ title: "Applying, open" }, { id: 9, stage: "applying" }),
  ],
  followUps: [
    { jobId: 10, title: "Due role", company: "Acme", stage: "applied", date: "2026-06-14", url: "" },
    { jobId: 11, title: "Later role", company: "Acme", stage: "applied", date: "2026-06-20", url: "" },
  ],
  histories: [
    {
      jobId: 12, title: "Quiet role", company: "Beta", source: "lever" as const, score: 70, visa: "unknown" as const, sponsorInitial: null,
      stage: "applied" as const, appliedAt: daysAgo(30), updatedAt: daysAgo(30), nextActionAt: null, events: [], resumeVersion: null,
    },
  ],
  alertScore: 70,
  staleDays: 21,
  interviews: [],
  weeklyGoal: 0,
  offers: [],
  awaiting: [],
  today: "2026-06-15",
};

test("the digest gathers new strong matches, due follow-ups, closed saved jobs and ghosted applications", () => {
  const d = buildDigest(input, daysAgo(1), NOW);
  assert.deepEqual(d.newMatches.map((j) => j.title), ["Fresher strong", "Fresh strong"]);
  assert.deepEqual(d.followUpsDue.map((f) => f.title), ["Due role"]);
  assert.deepEqual(d.closedTracked.map((j) => j.title), ["Saved, closed today"]);
  assert.deepEqual(d.stale.map((h) => h.title), ["Quiet role"]);
  const n = digestNotice(d, "http://127.0.0.1:4517/today");
  assert.equal(n?.title, "Today: 2 new matches, 1 follow-up due, 1 saved job closed, 1 likely ghosted");
  assert.match(n?.body ?? "", /^Follow up: Due role — Acme\n92 · Fresher strong/);
  assert.equal(n?.url, "http://127.0.0.1:4517/today");
  assert.match(digestText(d), /Follow-ups due \(1\)\n {2}2026-06-14 {2}Due role — Acme {2}#10/);
});

test("an empty digest stays quiet", () => {
  const d = buildDigest({ ...input, open: [], tracked: [], followUps: [], histories: [], interviews: [], offers: [], awaiting: [] }, daysAgo(1), NOW);
  assert.equal(digestNotice(d), undefined);
  assert.match(digestText(d), /^Nothing needs you since /);
});

test("the digest window and the once-a-day rule", () => {
  assert.equal(digestSince(undefined, NOW), daysAgo(1));
  assert.equal(digestSince(daysAgo(2), NOW), daysAgo(2));
  assert.equal(digestSince(daysAgo(30), NOW), daysAgo(7), "capped to a week");
  assert.equal(digestSince("garbage", NOW), daysAgo(1));
  const at = (h: number) => new Date(2026, 5, 15, h, 30);
  assert.equal(digestDue({ hour: 9, notify: true, lastDay: undefined, now: at(8) }), false, "before the hour");
  assert.equal(digestDue({ hour: 9, notify: true, lastDay: undefined, now: at(9) }), true);
  assert.equal(digestDue({ hour: 9, notify: true, lastDay: localDay(at(9)), now: at(15) }), false, "already shown today");
  assert.equal(digestDue({ hour: 9, notify: true, lastDay: "2026-06-14", now: at(10) }), true);
  assert.equal(digestDue({ hour: null, notify: true, lastDay: undefined, now: at(10) }), false, "off");
  assert.equal(digestDue({ hour: 9, notify: false, lastDay: undefined, now: at(10) }), false, "notifications off");
});

import { followUpDraft, followUpsSent, nudges, FOLLOW_UP_NOTE } from "../src/core/cadence.ts";

const hist = (jobId: number, stage: "applied" | "screening" | "interviewing" | "rejected", quiet: number, nextActionAt: string | null = null) => ({
  jobId, title: `Role ${jobId}`, company: "Globex", source: "lever" as const, score: 70, visa: "unknown" as const, sponsorInitial: null,
  stage, appliedAt: daysAgo(40), updatedAt: daysAgo(quiet), nextActionAt, events: [], resumeVersion: null,
});

test("nudges pick quiet applications by stage and age, longest first", () => {
  const list = nudges(
    [hist(1, "applied", 3), hist(2, "applied", 8), hist(3, "applied", 16), hist(4, "applied", 30), hist(5, "screening", 8), hist(6, "interviewing", 6),
      hist(7, "interviewing", 25), hist(8, "rejected", 40), hist(9, "applied", 10, "2099-01-01")],
    { now: NOW },
  );
  assert.deepEqual(list.map((n) => [n.history.jobId, n.kind]), [[7, "stalled"], [3, "second"], [2, "first"], [5, "status"], [6, "timeline"]]);
});

test("a slower own wait to the next stage delays the first nudge, never hastens it", () => {
  const slow = [{ from: "applied", to: "screening", median: 11, cases: 3 }];
  const apps = [hist(1, "applied", 8), hist(2, "applied", 12), hist(3, "screening", 8)];
  assert.deepEqual(nudges(apps, { now: NOW, waits: slow }).map((n) => n.history.jobId), [2, 3], "applied waits 11 days; screening unchanged");
  const few = [{ from: "applied", to: "screening", median: 11, cases: 2 }];
  assert.equal(nudges(apps, { now: NOW, waits: few }).length, 3, "under 3 cases is ignored");
  const fast = [{ from: "applied", to: "screening", median: 2, cases: 5 }];
  assert.equal(nudges([hist(4, "applied", 5)], { now: NOW, waits: fast }).length, 0, "never earlier than the usual 7 days");
  const huge = [{ from: "applied", to: "screening", median: 60, cases: 5 }];
  assert.equal(nudges([hist(5, "applied", 15)], { now: NOW, waits: huge }).length, 1, "capped at 14 days");
});

test("a long missed check-in gives way to silence, and a booked round to neither", () => {
  const apps = [hist(1, "applied", 40, "2026-05-20"), hist(2, "applied", 40, "2026-06-12"), { ...hist(3, "applied", 40), round: "2026-06-18T10:00" }, { ...hist(4, "interviewing", 8), round: "2026-06-18T10:00" }];
  const due = apps.slice(0, 2).map((h) => ({ jobId: h.jobId, title: h.title, company: h.company, stage: h.stage, date: h.nextActionAt!, url: "" }));
  const d = buildDigest({ ...input, open: [], tracked: [], followUps: due, histories: apps }, daysAgo(1), NOW);
  assert.deepEqual(d.stale.map((h) => h.jobId), [1]);
  assert.deepEqual(d.followUpsDue.map((f) => f.jobId), [2], "one of your own from this week still counts");
  assert.deepEqual(d.quiet, []);
});

test("many silent applications are one thing to do, and an overdue offer stays on the list", () => {
  const offer = { jobId: 90, title: "Data Engineer", company: "Initech", stage: "offer", base: 100_000, deadline: "2026-06-12", updatedAt: daysAgo(9) };
  const queue = (n: number) => todayQueue(buildDigest({ ...input, open: [], tracked: [], followUps: [], histories: Array.from({ length: n }, (_, i) => hist(i + 1, "applied", 40)), offers: [offer as never] }, daysAgo(1), NOW), { today: input.today });
  assert.match(queue(1)[0]!.text, /Your answer was due Jun 12(, 2026)?: record what you decided/);
  assert.deepEqual(queue(3).slice(1).map((i) => i.done.kind), ["no-response", "no-response", "no-response"]);
  assert.deepEqual(queue(4).slice(1).map((i) => [i.title, i.done.kind]), [["4 applications with no answer", "all-no-response"]]);
});

test("quiet applications reach the digest, its text and notice", () => {
  const d = buildDigest({ ...input, open: [], tracked: [], followUps: [], histories: [hist(2, "applied", 8)] }, daysAgo(1), NOW);
  assert.equal(d.quiet.length, 1);
  assert.equal(digestNotice(d)?.title, "Today: 1 quiet application");
  assert.match(digestText(d), /Quiet applications \(1\)\n {2}8d quiet {2}Role 2 — Globex {2}#2/);
});

test("recorded follow-ups change the advice and reset when the stage moves", () => {
  const sent = (stage: string) => ({ stage, at: daysAgo(9), note: FOLLOW_UP_NOTE });
  const one = { ...hist(1, "applied", 8), events: [sent("applied")] };
  const two = { ...hist(2, "screening", 8), events: [sent("screening"), sent("screening")] };
  const moved = { ...hist(3, "interviewing", 6), events: [sent("screening"), { stage: "interviewing", at: daysAgo(6), note: null }] };
  assert.equal(followUpsSent(moved), 0);
  const list = nudges([one, two, moved], { now: NOW });
  assert.deepEqual(list.map((n) => [n.history.jobId, n.kind, n.sent]), [[1, "second", 1], [2, "close", 2], [3, "timeline", 0]]);
});

test("a follow-up draft fits the stage and is signed when a name is known", () => {
  const applied = followUpDraft({ stage: "applied", title: "ML Engineer", company: "Globex", appliedAt: "2030-01-02T10:00:00.000Z" }, "Sam Example");
  assert.match(applied, /^Subject: Following up: ML Engineer\n/);
  assert.match(applied, /I applied for the ML Engineer role at Globex on January 2, 2030 and/);
  assert.match(applied, /Thank you,\nSam Example$/);
  assert.match(followUpDraft({ stage: "screening", title: "ML Engineer", company: "Globex", appliedAt: null }), /next step[\s\S]*Thank you,$/);
});

test("unsaved matches closing within a week are listed, unless already listed as new", () => {
  const closes = (id: number, date: string, extra: object = {}) =>
    record({ title: `Role ${id}`, descriptionText: `Apply by ${date}.` }, { id, firstSeen: daysAgo(5), score: score(80), ...extra });
  const open = [
    closes(1, "June 20, 2026"),
    closes(2, "June 15, 2026"),
    closes(3, "June 30, 2026"),
    closes(4, "June 14, 2026"),
    closes(5, "June 17, 2026", { stage: "saved" }),
    closes(6, "June 17, 2026", { score: score(40) }),
    closes(7, "June 17, 2026", { firstSeen: daysAgo(0.5) }),
  ];
  const d = buildDigest({ ...input, open, tracked: [], followUps: [], histories: [] }, daysAgo(1), NOW);
  assert.deepEqual(d.closing.map((c) => [c.job.id, c.days]), [[2, 0], [1, 5]]);
  assert.deepEqual(d.newMatches.map((j) => j.id), [7]);
  assert.match(digestNotice(d)?.title ?? "", /2 matches closing soon/);
  assert.match(digestText(d), /Closing soon, not saved \(2\)\n {2}2026-06-15 {2}Role 2/);
});
