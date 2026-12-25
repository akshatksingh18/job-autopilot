import { test } from "node:test";
import assert from "node:assert/strict";
import { daysToRejection, endings, reachedBeforeEnd, readRejection, type Rejection } from "../src/core/outcomes.ts";
import { IMPORT_UNDATED_NOTE } from "../src/core/applications.ts";
import type { AppHistory } from "../src/core/insights.ts";
import { Store } from "../src/db/store.ts";
import { daysAgo, raw } from "./helpers.ts";

test("a rejection message gives its reason and the sentence that says it", () => {
  const read = (text: string) => readRejection(text).reason;
  assert.equal(read("Hi Sam. Unfortunately we are unable to offer visa sponsorship for this role. We went with other candidates."), "sponsorship");
  assert.equal(read("This role is no longer open."), "closed");
  assert.equal(read("The position has been put on hold. Thank you."), "closed");
  assert.equal(read("We are looking for someone with more production experience."), "experience");
  assert.equal(read("You do not meet the minimum qualifications for this job."), "skills");
  assert.equal(read("We cannot offer relocation at this time."), "location");
  assert.equal(read("Your salary expectations are above our band."), "pay");
  assert.deepEqual(readRejection("Dear Sam,\n\nThank you for applying. We have decided to move forward with other candidates."), {
    reason: "others",
    quote: "We have decided to move forward with other candidates.",
  });
  assert.equal(read("We will not be moving forward with your application."), "others");
  assert.equal(read("We decided to move forward with candidates whose experience more closely matches our needs."), "others");
  assert.equal(read("The team chose to go with an internal candidate."), "others");
  // Boilerplate about experience is not a stated reason.
  assert.equal(read("We had many applicants whose experience was impressive."), "none");
  assert.deepEqual(readRejection("Thanks for your time."), { reason: "none", quote: "" });
});

const event = (stage: string, ago: number, note: string | null = null) => ({ stage, at: daysAgo(ago), note });
function app(jobId: number, stages: [string, number][], over: Partial<AppHistory> = {}): AppHistory {
  const events = stages.map(([s, ago]) => event(s, ago));
  return {
    jobId,
    title: "Engineer",
    company: `Globex ${jobId}`,
    source: "greenhouse",
    score: 70,
    visa: "unknown",
    sponsorInitial: null,
    stage: events.at(-1)!.stage as AppHistory["stage"],
    appliedAt: events.find((e) => e.stage === "applied")?.at ?? null,
    updatedAt: events.at(-1)!.at,
    nextActionAt: null,
    events,
    ...over,
  };
}

test("how far an application got and how quickly it was turned down", () => {
  const h = app(1, [["applied", 10], ["screening", 5], ["rejected", 1]]);
  assert.equal(reachedBeforeEnd(h), "screening");
  assert.equal(daysToRejection(h), 9);
  assert.equal(reachedBeforeEnd(app(2, [["applied", 3], ["interviewing", 2], ["rejected", 1]])), "interviewing");
  assert.equal(daysToRejection({ appliedAt: null, events: [event("rejected", 1)] }), null);
  assert.equal(daysToRejection({ appliedAt: daysAgo(9), events: [event("rejected", 1, IMPORT_UNDATED_NOTE)] }), null);
});

test("endings by stage and reason, with a note only once there is a pattern", () => {
  const quick = [1, 2, 3, 4].map((id) => app(id, [["applied", 10], ["rejected", 9]]));
  const later = app(5, [["applied", 30], ["interviewing", 20], ["rejected", 10]]);
  const ghost = app(6, [["applied", 40], ["ghosted", 5]]);
  const unsent = app(7, [["saved", 4], ["withdrawn", 3]]);
  const reasons = new Map<number, Rejection>([
    [1, { reason: "sponsorship", quote: "" }],
    [2, { reason: "sponsorship", quote: "" }],
    [3, { reason: "others", quote: "" }],
    [6, { reason: "others", quote: "" }],
  ]);
  const e = endings([...quick, later, ghost, unsent], reasons);
  assert.equal(e.rejected, 5);
  assert.equal(e.quick, 4);
  assert.deepEqual(e.byStage.map((s) => [s.stage, s.rejected, s.ghosted, s.withdrawn]), [["applied", 4, 1, 0], ["screening", 0, 0, 0], ["interviewing", 1, 0, 0]]);
  assert.deepEqual(e.byReason.map((r) => [r.reason, r.count, r.beforeScreen]), [["sponsorship", 2, 2], ["others", 1, 1]]);
  assert.deepEqual(e.unrecorded.map((u) => u.jobId), [4, 5]);
  assert.equal(e.notes.length, 3);
  assert.deepEqual(endings(quick.slice(0, 2), new Map()).notes, []);
});

test("a reason is kept only while the application stays rejected", () => {
  const store = new Store(":memory:");
  store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw()] });
  const id = store.listJobs()[0]!.id;
  store.setStage(id, "applied");
  store.setStage(id, "rejected");
  store.saveRejection(id, { reason: "pay", quote: "Too high." });
  store.saveRejection(id, { reason: "others", quote: "" });
  assert.deepEqual(store.rejections().get(id), { reason: "others", quote: "" });
  store.setStage(id, "rejected", "noted again");
  assert.equal(store.rejections().size, 1);
  store.setStage(id, "interviewing");
  assert.equal(store.rejections().size, 0);
  store.close();
});
