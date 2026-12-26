// Synthetic test data only; fictional companies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkKey, parseApplications, parseDay, stageFromStatus } from "../src/core/applications.ts";
import { computeInsights } from "../src/core/insights.ts";
import { Store } from "../src/db/store.ts";
import { NOW, PROFILE, raw } from "./helpers.ts";

const CSV = `Company,Position,Status,Date Applied,Last Update,Link,Location,Notes
Globex,Data Scientist,Applied,2026-06-01,,,,"Sent, with cover note"
Initech,ML Engineer,Rejected after interview,05/02/2026,,,,
Umbrella,Analyst,Phone screen,3 May 2026,2026-06-10,,,
Hooli,Platform Engineer,Wishlist,,,,,
Acme Robotics,Machine Learning Engineer,Submitted,"Jun 5, 2026",,,,
Soylent,Engineer,Pondering,2026-06-01,,,,
Soylent,Engineer 2,Applied,,,,,
Soylent,Engineer 3,Applied,31/12/2025,,,,
Soylent,Engineer 4,Applied,2027-01-01,,,,
,Engineer 5,Applied,2026-06-01,,,,
`;

const parsed = () => parseApplications(CSV, NOW);

test("statuses and dates are read, and nothing unclear is guessed", () => {
  assert.equal(stageFromStatus("Offer declined"), "withdrawn");
  assert.equal(stageFromStatus("Offer"), "offer");
  assert.equal(stageFromStatus("not applied"), "saved");
  assert.equal(stageFromStatus("online-assessment"), "screening");
  assert.equal(stageFromStatus("No response"), "ghosted");
  assert.equal(stageFromStatus("maybe"), undefined);
  assert.equal(parseDay("2026-06-01T09:00:00Z"), "2026-06-01");
  assert.equal(parseDay("6/1/26"), "2026-06-01");
  assert.equal(parseDay("2026-02-30"), undefined);
  assert.equal(parseDay("last week"), undefined);

  const { rows, skipped, headerFound } = parsed();
  assert.equal(headerFound, true);
  assert.deepEqual(rows.map((r) => [r.company, r.stage, r.appliedOn]), [
    ["Globex", "applied", "2026-06-01"],
    ["Initech", "rejected", "2026-05-02"],
    ["Umbrella", "screening", "2026-05-03"],
    ["Hooli", "saved", null],
    ["Acme Robotics", "applied", "2026-06-05"],
  ]);
  assert.equal(rows[0]?.notes, "Sent, with cover note");
  assert.deepEqual(skipped.map((s) => s.row), [6, 7, 8, 9, 10]);
  assert.match(skipped[0]!.reason, /unknown status "Pondering"/);
  assert.equal(parseApplications("a,b\n1,2\n", NOW).headerFound, false);
});

test("LinkedIn's export, other trackers and copied spreadsheet cells are read", () => {
  const read = (text: string) => parseApplications(text, NOW).rows.map((r) => [r.company, r.title, r.stage, r.appliedOn]);
  assert.deepEqual(
    read('Application Date,Contact Email,Contact Phone Number,Company Name,Job Title,Job Url,Resume Name,Question And Answers\n"5/8/26, 5:04 PM",a@b.example,,Globex,ML Engineer,https://jobs.example/1,r.pdf,"Q: a, b | A: c"\n'),
    [["Globex", "ML Engineer", "applied", "2026-05-08"]],
  );
  assert.deepEqual(read("Job Position,Company,Status,Date Saved,Date Applied\nData Engineer,Initech,Negotiating,05/01/2026,05/03/2026\n"), [["Initech", "Data Engineer", "offer", "2026-05-03"]]);
  assert.deepEqual(read("Company\tRole\tStatus\tApplied\nHooli, Inc.\tSRE\tOA\tThu, May 7 2026\n"), [["Hooli, Inc.", "SRE", "screening", "2026-05-07"]]);
  assert.deepEqual(read("Company;Role;Applied\nUmbrella;Analyst;2026/05/07\n"), [["Umbrella", "Analyst", "applied", "2026-05-07"]]);
  assert.equal(parseDay("May 7, 2026 2:00 PM (CDT)"), "2026-05-07");
  assert.equal(parseDay("Monday"), undefined);
});

test("this app's own export reads back, including guarded cells", () => {
  const { rows } = parseApplications("company,title,stage,applied,updated\nGlobex,'-Lead-,ghosted,2026-05-01,2026-06-01\n", NOW);
  assert.deepEqual(rows.map((r) => [r.title, r.stage, r.updatedOn]), [["-Lead-", "ghosted", "2026-06-01"]]);
});

test("links compare without tracking parameters", () => {
  assert.equal(linkKey("https://Example.com/jobs/1/?utm_source=x#top"), linkKey("http://example.com/jobs/1"));
  assert.notEqual(linkKey("https://example.com/jobs?gh_jid=1"), linkKey("https://example.com/jobs?gh_jid=2"));
  assert.equal(linkKey("javascript:alert(1)"), "");
});

function seeded(): Store {
  const store = new Store(":memory:");
  store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw()] });
  return store;
}
const NOW_ISO = new Date(NOW).toISOString();

test("a dry run reports what would happen and saves nothing", () => {
  const store = seeded();
  const outcomes = store.importApplications(parsed().rows, { dryRun: true, now: NOW_ISO });
  assert.deepEqual(outcomes.map((o) => o.result), ["new", "new", "new", "new", "matched"]);
  assert.equal(store.applicationHistories().length, 0);
  assert.equal(store.listJobs({ includeInactive: true }).length, 1);
  store.close();
});

test("imported applications are tracked, kept out of open postings and never imported twice", () => {
  const store = seeded();
  const outcomes = store.importApplications(parsed().rows, { now: NOW_ISO });
  assert.equal(outcomes[4]?.jobId, store.listJobs()[0]?.id);
  assert.equal(store.applicationHistories().length, 5);
  assert.equal(store.listJobs().length, 1);
  assert.equal(store.counts().open, 1);
  assert.equal(store.companySummaries().length, 1);
  store.rescoreAll(PROFILE, { now: NOW });
  assert.equal(store.getJob(outcomes[0]!.jobId)?.score, null);

  const globex = store.application(outcomes[0]!.jobId);
  assert.equal(globex?.appliedAt?.slice(0, 10), "2026-06-01");
  assert.equal(globex?.nextActionAt, null);
  assert.equal(globex?.notes, "Sent, with cover note");
  assert.equal(store.application(outcomes[2]!.jobId)?.updatedAt.slice(0, 10), "2026-06-10");

  // The undated rejection counts as a response but not towards how long responses take.
  const insights = computeInsights(store.applicationHistories(), { now: NOW });
  assert.equal(insights.responses, 1);
  assert.equal(insights.medianDaysToResponse, 38);

  store.setStage(outcomes[0]!.jobId, "interviewing");
  assert.ok(store.importApplications(parsed().rows, { now: NOW_ISO }).every((o) => o.result === "tracked"));
  assert.equal(store.application(outcomes[0]!.jobId)?.stage, "interviewing");
  store.close();
});

test("a posting that appears later takes over the imported record and its history", () => {
  const store = seeded();
  const [globex] = store.importApplications(parsed().rows.slice(0, 1), { now: NOW_ISO });
  const posting = raw({ source: "lever", externalId: "g-1", company: "Globex", title: "Data Scientist", url: "https://example.com/globex/1" });
  const stats = store.upsertListing({ listingKey: "lever:globex", complete: true, jobs: [posting] });
  assert.equal(stats.added, 0);
  const job = store.getJob(globex!.jobId);
  assert.equal(job?.source, "lever");
  assert.equal(job?.url, "https://example.com/globex/1");
  assert.equal(job?.locationText, "New York, NY");
  assert.match(job?.description ?? "", /Python/);
  assert.equal(job?.stage, "applied");
  assert.equal(store.stageEvents(globex!.jobId).length, 1);
  assert.equal(store.listJobs({ includeInactive: true }).length, 2);
  store.close();
});

test("a different location is a different opening", () => {
  const store = seeded();
  const [here, elsewhere] = store.importApplications(
    parseApplications("company,title,location,status,applied\nGlobex,Engineer,Boston,applied,2026-06-01\nGlobex,Engineer,Austin,applied,2026-06-01\n", NOW).rows,
    { now: NOW_ISO },
  );
  assert.notEqual(here?.jobId, elsewhere?.jobId);
  assert.equal(elsewhere?.result, "new");
  store.close();
});
