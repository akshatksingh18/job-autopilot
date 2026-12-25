// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeInsights, scoreBand, sponsorshipSignal, weekOf, type AppHistory } from "../src/core/insights.ts";
import { csvCell, followUpsIcs, toCsv } from "../src/core/export.ts";
import { Store } from "../src/db/store.ts";
import { raw } from "./helpers.ts";

const NOW = Date.parse("2026-06-15T12:00:00Z");
const d = (iso: string) => `${iso}T10:00:00.000Z`;

function app(over: Partial<AppHistory>): AppHistory {
  return {
    jobId: 1,
    title: "ML Engineer",
    company: "Acme",
    source: "greenhouse",
    score: 80,
    visa: "unknown",
    sponsorInitial: null,
    stage: "applied",
    appliedAt: d("2026-06-01"),
    updatedAt: d("2026-06-01"),
    nextActionAt: null,
    events: [{ stage: "applied", at: d("2026-06-01") }],
    ...over,
  };
}

test("computeInsights builds the funnel, segments, response time and stale list", () => {
  const apps = [
    app({ jobId: 1, stage: "interviewing", score: 90, visa: "sponsors", events: [{ stage: "applied", at: d("2026-06-01") }, { stage: "screening", at: d("2026-06-05") }, { stage: "interviewing", at: d("2026-06-10") }] }),
    app({ jobId: 2, stage: "rejected", source: "lever", sponsorInitial: 3, events: [{ stage: "applied", at: d("2026-06-02") }, { stage: "rejected", at: d("2026-06-04") }], appliedAt: d("2026-06-02") }),
    app({ jobId: 3, stage: "applied", score: 55, appliedAt: d("2026-05-01"), updatedAt: d("2026-05-01"), events: [{ stage: "applied", at: d("2026-05-01") }] }),
    app({ jobId: 4, stage: "applied", score: 55, appliedAt: d("2026-05-01"), updatedAt: d("2026-05-01"), nextActionAt: "2026-06-20" }),
    app({ jobId: 5, stage: "saved", appliedAt: null, events: [{ stage: "saved", at: d("2026-06-01") }] }),
  ];
  const ins = computeInsights(apps, { now: NOW, staleDays: 21 });
  assert.deepEqual(ins.funnel.map((f) => f.count), [4, 2, 1, 1, 0]);
  assert.equal(ins.funnel[1]?.rate, 0.5);
  assert.equal(ins.medianDaysToResponse, 3);
  assert.equal(ins.responses, 2);
  assert.deepEqual(ins.stale.map((h) => h.jobId), [3]);
  assert.deepEqual(ins.byScore.map((s) => [s.label, s.applied, s.responded]), [["85+", 1, 1], ["70–84", 1, 1], ["50–69", 2, 0]]);
  assert.equal(ins.bySource[0]?.label, "greenhouse");
  assert.deepEqual(ins.bySponsorship.map((s) => s.label), ["posting sponsors", "employer files new H-1Bs", "no H-1B data"]);
  assert.equal(ins.weekly.length, 8);
  assert.equal(ins.weekly.reduce((a, w) => a + w.count, 0), 4);
});

test("stageWaits takes medians between first arrivals at consecutive stages", () => {
  const ev = (...xs: [string, string][]) => xs.map(([stage, day]) => ({ stage, at: d(day) }));
  const apps = [
    app({ jobId: 1, events: ev(["applied", "2026-06-01"], ["screening", "2026-06-05"], ["interviewing", "2026-06-12"]) }),
    app({ jobId: 2, events: ev(["applied", "2026-06-01"], ["screening", "2026-06-07"]) }),
    app({ jobId: 3, events: ev(["applied", "2026-06-01"], ["interviewing", "2026-06-03"]) }),
  ];
  const w = computeInsights(apps, { now: NOW }).stageWaits;
  assert.deepEqual(w, [
    { from: "applied", to: "screening", median: 5, cases: 2 },
    { from: "screening", to: "interviewing", median: 7, cases: 1 },
  ]);
  assert.deepEqual(computeInsights([], { now: NOW }).stageWaits, []);
});

test("insight helpers", () => {
  assert.equal(weekOf(new Date(2026, 5, 14, 23).toISOString()), "2026-06-08", "Sunday evening, local time");
  assert.equal(weekOf(new Date(2026, 5, 15, 1).toISOString()), "2026-06-15", "Monday early, local time");
  assert.equal(scoreBand(null), "unscored");
  assert.equal(scoreBand(70), "70–84");
  assert.equal(sponsorshipSignal({ visa: "no_sponsorship", sponsorInitial: 50 }), "posting restricts");
  assert.equal(sponsorshipSignal({ visa: "unknown", sponsorInitial: 0 }), "no recent new H-1Bs");
});

test("follow-ups export as valid all-day iCalendar events", () => {
  const ics = followUpsIcs(
    [
      { jobId: 7, title: "Data Scientist, Growth; Ads", company: "Acme", stage: "applied", date: "2026-06-30", url: "https://example.com/jobs/7" },
      { jobId: 8, title: "Bad", company: "X", stage: "applied", date: "not-a-date", url: "javascript:alert(1)" },
    ],
    NOW,
  );
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260630\r\nDTEND;VALUE=DATE:20260701/);
  assert.ok(ics.includes("SUMMARY:Follow up: Data Scientist\\, Growth\\; Ads — Acme"));
  assert.match(ics, /UID:job-7-follow-up@job-autopilot\.local/);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.ok(!ics.includes("javascript"));
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
});

test("CSV export quotes fields and neutralises formulas", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-2+3"), "'-2+3");
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"');
  assert.equal(csvCell(null), "");
  assert.equal(toCsv(["a", "b"], [[1, "x\ny"]]), 'a,b\r\n1,"x\ny"\r\n');
});

test("news answers the check-in planned before it", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1" }), raw({ externalId: "2", title: "Data Scientist" })] });
  const [a, b] = st.listJobs({}).map((j) => j.id) as [number, number];
  st.setStage(a, "applied", undefined, "2026-06-15T12:00:00.000Z", { followUpDays: 7 });
  st.setStage(a, "applied", "A note", "2026-06-16T12:00:00.000Z");
  assert.equal(st.application(a)?.nextActionAt, "2026-06-22", "the same stage again is no news");
  st.setStage(a, "screening", undefined, "2026-06-18T12:00:00.000Z");
  assert.equal(st.application(a)?.nextActionAt, null, "they replied, so there is nothing to chase");
  st.updateApplication(a, { nextActionAt: "2026-07-01" });
  st.setStage(a, "interviewing", undefined, "2026-06-20T12:00:00.000Z");
  assert.equal(st.application(a)?.nextActionAt, "2026-07-01", "a later reminder of one's own stays");
  st.setStage(b, "saved", undefined, "2026-06-15T12:00:00.000Z");
  st.addInterview(b, { at: "2026-06-25T10:00", minutes: 30, kind: "screen", withWhom: "", location: "", notes: "" }, "2026-06-15T12:00:00.000Z");
  assert.equal(st.applicationHistories().find((h) => h.jobId === b)?.round, "2026-06-25T10:00");
});

test("moving to applied sets a follow-up date unless one is ahead", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1" }), raw({ externalId: "2", title: "Data Scientist" })] });
  const [a, b] = st.listJobs({}).map((j) => j.id);
  st.setStage(a!, "applied", undefined, "2026-06-15T12:00:00.000Z", { followUpDays: 7 });
  assert.equal(st.application(a!)?.nextActionAt, "2026-06-22");
  st.updateApplication(b!, { nextActionAt: "2026-07-01" });
  st.setStage(b!, "applied", undefined, "2026-06-15T12:00:00.000Z", { followUpDays: 7 });
  assert.equal(st.application(b!)?.nextActionAt, "2026-07-01");
  const hist = st.applicationHistories();
  assert.equal(hist.length, 2);
  assert.deepEqual(st.followUps().map((f) => f.date), ["2026-06-22", "2026-07-01"]);
  st.close();
});
