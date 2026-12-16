// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedBefore, parseQuestions, questionBank } from "../src/core/debrief.ts";
import { prepPrompt } from "../src/ai/kit.ts";
import { followUpsIcs } from "../src/core/export.ts";
import type { InterviewKind, UpcomingInterview } from "../src/core/interviews.ts";
import { Store } from "../src/db/store.ts";
import { raw, record } from "./helpers.ts";

let nextId = 0;
const round = (company: string, kind: InterviewKind, at: string, asked: string[], over: Partial<UpcomingInterview> = {}): UpcomingInterview => ({
  id: ++nextId, jobId: nextId, company, title: "ML Engineer", kind, at, asked, minutes: 45, withWhom: "", location: "", notes: "", outcome: null, ...over,
});

test("questions are read one a line, without list markers or repeats", () => {
  assert.deepEqual(parseQuestions("- Why us?\r\n\n2. Design a feature store\n* why us\n   \n…\nC++ or C?"), ["Why us?", "Design a feature store", "C++ or C?"]);
  assert.equal(parseQuestions(Array.from({ length: 50 }, (_, i) => `Question ${i}`).join("\n")).length, 30);
});

test("the question bank counts interviews and leaves cancelled rounds out", () => {
  const bank = questionBank([
    round("Initech", "screen", "2026-03-02T10:00", ["why us?"]),
    round("Globex", "technical", "2026-01-05T10:00", ["Why us?", "Reverse a list"]),
    round("Hooli", "screen", "2026-04-01T10:00", ["Never held"], { outcome: "cancelled" }),
  ]);
  assert.deepEqual(bank.map((q) => [q.question, q.times, q.companies, q.kinds, q.last.company]), [
    ["why us?", 2, ["Globex", "Initech"], ["technical", "screen"], "Initech"],
    ["Reverse a list", 1, ["Globex"], ["technical"], "Globex"],
  ]);
});

test("before a round: this employer's questions, then the same kind of round elsewhere", () => {
  const all = [
    round("Globex", "screen", "2026-01-05T10:00", ["Why Globex?"]),
    round("Initech", "technical", "2026-02-05T10:00", ["Design a cache", "Why Globex?"]),
    round("Hooli", "onsite", "2026-02-07T10:00", ["Tell me about a conflict"]),
  ];
  const a = askedBefore(all, (c) => c === "Globex", "technical");
  assert.deepEqual(a.here.map((q) => q.question), ["Why Globex?"]);
  assert.deepEqual(a.sameKind.map((q) => q.question), ["Design a cache"]);
  assert.deepEqual(askedBefore(all, (c) => c === "Globex", undefined).sameKind, []);
});

test("questions are stored per interview and reach the prep prompt as context", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1" })] });
  const job = st.listJobs()[0]!;
  const id = st.addInterview(job.id, { at: "2026-01-06T14:30", minutes: 60, kind: "technical", withWhom: "", location: "", notes: "" });
  assert.deepEqual(st.interviews(job.id)[0]!.asked, []);
  assert.equal(st.setInterviewQuestions(job.id + 1, id, ["No"]), false);
  assert.equal(st.setInterviewQuestions(job.id, id, ["Design a cache", "Why us?"]), true);
  assert.deepEqual(st.allInterviews()[0]!.asked, ["Design a cache", "Why us?"]);
  st.close();
  assert.match(prepPrompt(record(), undefined, "Resume", undefined, ["Design a cache"]), /<asked_before>\nDesign a cache\n<\/asked_before>/);
  assert.doesNotMatch(prepPrompt(record(), undefined, "Resume", undefined), /asked_before/);
});

test("offer decision dates go into the calendar as all-day events", () => {
  const due = { jobId: 7, title: "ML Engineer", company: "Globex", date: "2026-01-31", url: "https://example.com/jobs/7" };
  const ics = followUpsIcs([], Date.UTC(2026, 0, 1), [], [], [due]);
  assert.match(ics, /UID:job-7-offer@job-autopilot\.local\r\nDTSTAMP:20260101T000000Z\r\nDTSTART;VALUE=DATE:20260131\r\nDTEND;VALUE=DATE:20260201\r\nSUMMARY:Offer decision due: ML Engineer — Globex/);
});
