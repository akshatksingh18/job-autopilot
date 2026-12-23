import { test } from "node:test";
import assert from "node:assert/strict";
import { callQuestions, findCalls, type CallCandidate } from "../src/core/callsheet.ts";
import { record } from "./helpers.ts";

const row = (jobId: number, company: string, title: string, stage: CallCandidate["stage"], updatedAt: string): CallCandidate => ({ jobId, company, title, stage, updatedAt });

test("finds by every typed word, live applications first, then the latest touched", () => {
  const rows = [
    row(1, "Globex", "ML Engineer", "rejected", "2026-06-10"),
    row(2, "Globex", "Data Scientist", "applied", "2026-06-01"),
    row(3, "Initech", "ML Engineer", "screening", "2026-06-05"),
  ];
  assert.deepEqual(findCalls(rows, "").map((r) => r.jobId), [3, 2, 1]);
  assert.deepEqual(findCalls(rows, "GLOBEX").map((r) => r.jobId), [2, 1]);
  assert.deepEqual(findCalls(rows, "glob engineer").map((r) => r.jobId), [1]);
  assert.deepEqual(findCalls(rows, "umbrella"), []);
});

test("asks about what the posting leaves out, and only that", () => {
  const who = { needsSponsorship: true, prefersEVerify: true };
  const silent = record({ descriptionText: "We build robots.", locationText: "New York, NY" });
  const asked = callQuestions(silent, who).map((q) => q.question).join(" | ");
  assert.match(asked, /H-1B/);
  assert.match(asked, /E-Verify/);
  assert.match(asked, /salary range/);
  assert.match(asked, /remote, hybrid or in the office/);
  assert.match(asked, /next steps/);
  assert.match(asked, /report to, and how big/);
  assert.doesNotMatch(asked, /still open|listed again/);

  const full = record({
    descriptionText: "We sponsor H-1B visas and use E-Verify. Salary: $150,000 - $170,000 per year. You will report to the Head of Data.",
    locationText: "Remote (US)",
  });
  assert.deepEqual(callQuestions(full, who).map((q) => q.question), [
    "What would the person in this role work on first?",
    "What are the next steps and the timeline?",
  ]);
  assert.doesNotMatch(callQuestions(silent, { needsSponsorship: false }).map((q) => q.question).join(), /sponsor|E-Verify/);
});

test("asks whether a closed or relisted role is still there, and about hybrid days", () => {
  const who = { needsSponsorship: false };
  const gone = record({}, { closedAt: "2026-06-14T00:00:00Z", repostCount: 2 });
  assert.deepEqual(callQuestions(gone, who).slice(0, 2).map((q) => q.question), ["Is this role still open?", "What is the search still looking for?"]);
  const hybrid = record({ descriptionText: "A hybrid role." }, { remote: false, workplace: "hybrid" });
  assert.match(callQuestions(hybrid, who).map((q) => q.question).join(), /days a week/);
  const stated = record({ descriptionText: "This hybrid role is in the office 3 days a week." }, { remote: false, workplace: "hybrid" });
  assert.doesNotMatch(callQuestions(stated, who).map((q) => q.question).join(), /days a week/);
});
