// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { interviewWhen, isOver, localStamp, parseInterview, stageAfterScheduling, weekProgress, weekStart } from "../src/core/interviews.ts";
import { followUpsIcs } from "../src/core/export.ts";
import type { Config } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { digestFrom } from "../src/today.ts";
import { raw } from "./helpers.ts";

const form = (o: Record<string, string>) => new URLSearchParams(o);

test("interview form input is validated and clamped", () => {
  assert.deepEqual(parseInterview(form({ date: "2026-01-06", time: "14:30", kind: "technical", minutes: "9999", with: " Sam Example ", location: "https://meet.example.com/x" })), {
    at: "2026-01-06T14:30", minutes: 600, kind: "technical", withWhom: "Sam Example", location: "https://meet.example.com/x", notes: "",
  });
  assert.equal(parseInterview(form({ date: "", time: "14:30", kind: "screen" })), "Pick a date for the interview.");
  assert.equal(parseInterview(form({ date: "2026-01-06", time: "25:00", kind: "screen" })), "Pick a time for the interview.");
  assert.equal(parseInterview(form({ date: "2026-01-06", time: "09:00", kind: "lunch" })), "Pick the kind of interview.");
  assert.equal((parseInterview(form({ date: "2026-01-06", time: "09:00", kind: "screen" })) as { minutes: number }).minutes, 45);
});

test("scheduling moves a job forward only", () => {
  assert.equal(stageAfterScheduling("screen", undefined), "screening");
  assert.equal(stageAfterScheduling("screen", "applied"), "screening");
  assert.equal(stageAfterScheduling("screen", "interviewing"), undefined);
  assert.equal(stageAfterScheduling("technical", "screening"), "interviewing");
  assert.equal(stageAfterScheduling("final", "interviewing"), undefined);
  assert.equal(stageAfterScheduling("onsite", "offer"), undefined);
  assert.equal(stageAfterScheduling("onsite", "rejected"), undefined);
});

test("the week starts on Monday and counts applications since then", () => {
  const wed = new Date(2026, 0, 7, 15, 0);
  assert.equal(localStamp(weekStart(wed)), "2026-01-05T00:00");
  assert.equal(localStamp(weekStart(new Date(2026, 0, 11, 23, 0))), "2026-01-05T00:00", "Sunday belongs to the week before");
  const h = (appliedAt: string | null) => ({ appliedAt }) as never;
  const p = weekProgress([h(new Date(2026, 0, 6, 10).toISOString()), h(new Date(2026, 0, 2).toISOString()), h(null)], 10, wed);
  assert.equal(p.applied, 1);
  assert.equal(p.goal, 10);
  assert.equal(interviewWhen("2026-01-06T14:30", wed), "Tue, Jan 6, 2:30 PM");
});

test("Today asks how an interview went as soon as it has ended, not the next day", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1", title: "ML Engineer" })] });
  const job = st.listJobs()[0]!;
  st.setStage(job.id, "screening");
  st.addInterview(job.id, { at: "2026-01-06T10:00", minutes: 30, kind: "screen", withWhom: "", location: "", notes: "" });
  const config = { alertScore: 70, staleDays: 21, weeklyGoal: 0, boards: [], employerAliases: {}, mutedCompanies: [] } as unknown as Config;
  const at = (h: number, m: number) => {
    const d = digestFrom(st, config, "2026-01-05T00:00:00.000Z", new Date(2026, 0, 6, h, m).getTime());
    return [d.interviewsSoon.length, d.awaitingOutcome.length];
  };
  assert.deepEqual(at(9, 0), [1, 0]);
  assert.deepEqual(at(10, 20), [1, 0], "still on");
  assert.deepEqual(at(10, 30), [0, 1]);
  assert.equal(isOver({ at: "2026-01-06T10:00", minutes: 60, kind: "assessment" }, "2026-01-06T10:00"), true, "an assessment ends when it is due");
  st.close();
});

test("a round booked on an application that ended is no longer ahead", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1", title: "ML Engineer" })] });
  const job = st.listJobs()[0]!;
  const round = { minutes: 60, kind: "technical" as const, withWhom: "", location: "", notes: "" };
  st.addInterview(job.id, { at: "2026-01-05T10:00", ...round });
  st.addInterview(job.id, { at: "2026-01-08T10:00", ...round });
  const seen = () => [st.upcomingInterviews("2026-01-06T00:00", "2026-01-13T00:00").length, st.allInterviews("2026-01-06T09:00").map((i) => i.outcome)];
  st.setStage(job.id, "interviewing");
  assert.deepEqual(seen(), [1, [null, null]]);
  st.setStage(job.id, "rejected");
  assert.deepEqual(seen(), [0, [null, "cancelled"]], "the one already held stays as it was");
  st.setStage(job.id, "interviewing");
  assert.deepEqual(seen(), [1, [null, null]]);
  st.close();
});

test("interviews are stored per job, listed by local time and exported as floating calendar events", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1", title: "ML Engineer" })] });
  const job = st.listJobs()[0]!;
  const a = st.addInterview(job.id, { at: "2026-01-06T14:30", minutes: 60, kind: "technical", withWhom: "Sam Example", location: "Room 1, Building 2", notes: "Bring examples" });
  const b = st.addInterview(job.id, { at: "2026-01-05T09:00", minutes: 30, kind: "screen", withWhom: "", location: "", notes: "" });
  assert.deepEqual(st.interviews(job.id).map((i) => i.id), [b, a]);
  assert.deepEqual(st.upcomingInterviews("2026-01-06T00:00", "2026-01-13T00:00").map((i) => [i.id, i.title]), [[a, "ML Engineer"]]);
  assert.equal(st.setInterviewOutcome(job.id, a, "cancelled"), true);
  assert.equal(st.setInterviewOutcome(job.id + 1, a, "passed"), false, "interview must belong to the job");
  assert.deepEqual(st.upcomingInterviews("2026-01-06T00:00", "2026-01-13T00:00"), [], "cancelled ones are not upcoming");
  const ics = followUpsIcs([], Date.UTC(2026, 0, 1), st.allInterviews());
  assert.match(ics, /UID:job-\d+-interview-\d+@job-autopilot\.local\r\nDTSTAMP:20260101T000000Z\r\nDTSTART:20260106T143000\r\nDTEND:20260106T153000/);
  assert.match(ics, /LOCATION:Room 1\\, Building 2/);
  assert.match(ics, /STATUS:CANCELLED/);
  assert.match(ics, /DTSTART:20260105T090000\r\nDTEND:20260105T093000/);
  assert.equal(st.removeInterview(job.id, b), true);
  assert.equal(st.interviews(job.id).length, 1);
  st.close();
});
