import assert from "node:assert/strict";
import { test } from "node:test";

// Each test file runs in its own process, so this fixes a zone west of UTC for this file only.
process.env.TZ = "America/New_York";

const { addDays, agoText, clockText, dayOf, dayText, isWorkday, localDay, mondayOf, nextWorkday } = await import("../src/core/day.ts");
const { nudges } = await import("../src/core/cadence.ts");
const { weekOf } = await import("../src/core/insights.ts");
const { matches, withDefaults } = await import("../src/core/search.ts");
const { Store } = await import("../src/db/store.ts");

// 21:00 on Sunday 14 June in the zone above; already Monday in UTC.
const EVENING = "2026-06-15T01:00:00.000Z";

test("a day is the local calendar date", () => {
  assert.equal(localDay(new Date(EVENING)), "2026-06-14");
  assert.equal(dayOf(EVENING), "2026-06-14");
  assert.equal(dayOf("2026-06-15"), "2026-06-15", "a plain date is not shifted");
  assert.equal(dayOf("2026-06-15T12:00:00.000Z"), "2026-06-15", "imported dates are stored at noon UTC");
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addDays("2026-03-08", 7), "2026-03-15", "across the clock change");
  assert.equal(mondayOf("2026-06-14"), "2026-06-08");
  const june = new Date("2026-06-20T12:00:00Z");
  assert.equal(dayText(EVENING, june), "Jun 14");
  assert.equal(dayText("2027-01-02", june), "Jan 2, 2027", "another year is named");
  assert.equal(dayText("soon", june), "soon");
  assert.equal(weekOf(EVENING), "2026-06-08");
});

test("a stored time reads on the user's clock, with the year only when it is another one", () => {
  assert.equal(clockText(EVENING, new Date("2026-12-25T12:00:00Z")).replace(/\s/g, " "), "Jun 14, 9:00 PM");
  assert.equal(clockText(EVENING, new Date("2027-01-02T12:00:00Z")).replace(/\s/g, " "), "Jun 14, 2026, 9:00 PM");
});

test("follow-up dates count from the local day", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [{ source: "greenhouse", externalId: "1", title: "ML Engineer", company: "Globex", url: "https://example.com/1", locationText: "Remote", descriptionText: "Build models." }] }, EVENING);
  const id = st.listJobs({})[0]!.id;
  st.setStage(id, "applied", undefined, EVENING, { followUpDays: 7 });
  assert.equal(st.application(id)!.nextActionAt, "2026-06-22", "a Sunday moves to Monday");
  st.snooze(id, 3, EVENING);
  assert.equal(st.application(id)!.nextActionAt, "2026-06-17");
  // Morning and evening of one local day are one follow-up, though UTC calls them two days.
  st.recordFollowUp(id, 7, "2026-06-14T15:00:00.000Z");
  st.recordFollowUp(id, 7, EVENING);
  assert.equal(st.stageEvents(id).filter((e) => e.note === "Followed up").length, 1);
});

test("working days leave out weekends and US holidays, on the day they are kept", () => {
  for (const [day, next] of [["2027-01-01", "2027-01-04"], ["2026-07-03", "2026-07-06"], ["2027-07-05", "2027-07-06"], ["2026-11-26", "2026-11-30"], ["2026-05-25", "2026-05-26"], ["2026-09-07", "2026-09-08"], ["2026-01-19", "2026-01-20"], ["2026-12-25", "2026-12-28"]] as const)
    assert.equal(nextWorkday(day), next, day);
  for (const day of ["2026-12-24", "2027-01-04", "2026-05-18", "2026-11-19", "2026-11-20", "2026-09-14"]) assert.ok(isWorkday(day), day);
});

test("a follow-up dated tomorrow still hides a nudge in the evening", () => {
  const applied = "2026-06-01T12:00:00.000Z";
  const history = { jobId: 1, title: "ML Engineer", company: "Globex", source: "greenhouse", score: 80, visa: "unknown", sponsorInitial: 0, stage: "applied", appliedAt: applied, updatedAt: applied, nextActionAt: "2026-06-15", events: [], resumeVersion: null } as never;
  assert.equal(nudges([history], { now: Date.parse(EVENING) }).length, 0);
  assert.equal(nudges([history], { now: Date.parse("2026-06-15T15:00:00.000Z") }).length, 1);
});

test("a saved search can keep only jobs closing soon", () => {
  const spec = withDefaults({ closingSoon: true, hideBlocked: false });
  const job = (description: string) => ({ title: "ML Engineer", description, remote: true, source: "greenhouse", postedAt: null, firstSeen: "2026-06-01T12:00:00.000Z", score: null, closedAt: null, duplicateOf: null, visa: { status: "unknown" } }) as never;
  const now = Date.parse(EVENING);
  assert.equal(matches(job("Apply by June 14, 2026."), spec, now), true, "closes today, locally");
  assert.equal(matches(job("Apply by June 28, 2026."), spec, now), true);
  assert.equal(matches(job("Apply by June 29, 2026."), spec, now), false, "too far off");
  assert.equal(matches(job("Apply by June 13, 2026."), spec, now), false, "passed");
  assert.equal(matches(job("Build models."), spec, now), false, "no deadline stated");
  assert.equal(matches(job("Build models."), withDefaults({ hideBlocked: false }), now), true);
});

test("how long ago reads in the largest unit that still says enough", () => {
  assert.deepEqual([0.4, 1.9, 12, 59, 61, 245, 364, 366, 800].map(agoText), [
    "today", "yesterday", "12 days ago", "59 days ago", "2 months ago", "8 months ago", "11 months ago", "over a year ago", "over 2 years ago",
  ]);
});
