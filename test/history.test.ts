import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/db/store.ts";
import { companyHistory, type CompanyApplication } from "../src/core/history.ts";
import { NOW, daysAgo, raw } from "./helpers.ts";

const app = (over: Partial<CompanyApplication>): CompanyApplication => ({
  jobId: 1, title: "Role", stage: "applied", appliedAt: null, rejectedAt: null, closed: false, ...over,
});

test("two other recent applications suggest focus; old or withdrawn ones do not count", () => {
  const h = companyHistory([
    app({ jobId: 1, appliedAt: daysAgo(3) }),
    app({ jobId: 2, appliedAt: daysAgo(10) }),
    app({ jobId: 3, appliedAt: daysAgo(60) }),
    app({ jobId: 4, appliedAt: daysAgo(2), stage: "withdrawn" }),
  ], NOW);
  assert.deepEqual(h.rows.map((r) => r.jobId), [4, 1, 2, 3]);
  assert.equal(h.notes.length, 1);
  assert.match(h.notes[0]!, /2 other roles here in the last 30 days/);
  assert.deepEqual(companyHistory([app({ appliedAt: daysAgo(3) })], NOW).notes, []);
});

test("a recent rejection warns about waiting before reapplying; an old one does not", () => {
  const recent = companyHistory([app({ stage: "rejected", title: "Data Scientist", appliedAt: daysAgo(40), rejectedAt: daysAgo(20) })], NOW);
  assert.match(recent.notes[0]!, /rejected for "Data Scientist" 20 days ago/);
  assert.deepEqual(companyHistory([app({ stage: "rejected", appliedAt: daysAgo(300), rejectedAt: daysAgo(200) })], NOW).notes, []);
});

test("a recorded rejection reason says what to check; sponsorship does not age", () => {
  const rejected = (jobId: number, days: number, reason: "experience" | "sponsorship" | "others", quote = "") =>
    app({ jobId, title: `Role ${jobId}`, stage: "rejected", appliedAt: daysAgo(days + 5), rejectedAt: daysAgo(days), rejection: { reason, quote } });
  const notes = companyHistory([rejected(1, 120, "experience"), rejected(2, 200, "experience"), rejected(3, 500, "sponsorship", "We cannot sponsor visas."), rejected(4, 100, "others")], NOW).notes;
  assert.equal(notes.length, 2, "one note per reason, and none for a stock rejection");
  assert.match(notes[0]!, /"Role 1" cited experience or level\. Compare/);
  assert.match(notes[1]!, /"Role 3" cited work authorisation: “We cannot sponsor visas\.” Make sure/);
  assert.deepEqual(companyHistory([rejected(1, 400, "experience")], NOW).notes, []);
});

test("the store lists other applications at the employer, by name or alias, without duplicates of this job", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [
    raw({ externalId: "a", title: "ML Engineer" }),
    raw({ externalId: "b", title: "Data Scientist" }),
    raw({ externalId: "c", title: "Analyst" }),
    raw({ externalId: "d", title: "Designer", company: "Acme Robotics Inc" }),
  ] }, daysAgo(5));
  st.upsertListing({ listingKey: "lever:beta", complete: true, jobs: [raw({ externalId: "e", title: "Welder", company: "Beta" })] }, daysAgo(5));
  const id = (title: string) => st.listJobs({ text: title, includeInactive: true })[0]!.id;
  st.setStage(id("Data Scientist"), "applied", undefined, daysAgo(4));
  st.setStage(id("Analyst"), "saved", undefined, daysAgo(4));
  st.setStage(id("Designer"), "applied", undefined, daysAgo(3));
  st.setStage(id("Designer"), "rejected", undefined, daysAgo(1));
  st.setStage(id("Welder"), "applied", undefined, daysAgo(2));
  const here = st.companyApplications(st.getJob(id("ML Engineer"))!);
  assert.deepEqual(here.map((r) => [r.title, r.stage]).sort(), [["Data Scientist", "applied"], ["Designer", "rejected"]], "saved and other employers are left out");
  assert.equal(here.find((r) => r.title === "Designer")?.rejectedAt, daysAgo(1));
  assert.deepEqual(st.companyApplications(st.getJob(id("ML Engineer"))!, { "Acme Robotics": "Beta" }).length, 3, "an alias adds the other employer's applications");
  st.close();
});
