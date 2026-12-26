import assert from "node:assert/strict";
import test from "node:test";
import { availabilityOptions, availabilityText, inZone } from "../src/core/availability.ts";
import { parseInterview, theirTime } from "../src/core/interviews.ts";
import { readMail } from "../src/core/mail.ts";
import { convertStamp, findZone, localZone } from "../src/core/zones.ts";

const NY = "America/New_York";
const LA = "America/Los_Angeles";
const INDIA = "Asia/Kolkata";
// A zone that is never the computer's in the tests that need a different one.
const OTHER = localZone() === INDIA ? NY : INDIA;

test("wall-clock times convert between zones, following summer time", () => {
  assert.equal(convertStamp("2026-01-12T14:00", LA, NY), "2026-01-12T17:00");
  assert.equal(convertStamp("2026-07-13T09:00", NY, "UTC"), "2026-07-13T13:00");
  assert.equal(convertStamp("2026-01-13T09:00", NY, INDIA), "2026-01-13T19:30");
  assert.equal(convertStamp("2026-01-13T23:30", NY, INDIA), "2026-01-14T10:00");
  // London moves its clocks three weeks after New York.
  assert.equal(convertStamp("2026-03-16T12:00", NY, "Europe/London"), "2026-03-16T16:00");
  // 02:30 does not exist on the spring-forward morning.
  assert.equal(convertStamp("2026-03-08T02:30", NY, "UTC"), "2026-03-08T07:30");
});

test("a zone is read after a clock time or in brackets, not from stray capitals", () => {
  assert.equal(findZone("Let us talk at 2pm PT on Tuesday."), LA);
  assert.equal(findZone("Due by 5:00 p.m. EST."), NY);
  assert.equal(findZone("All times are shown in Central Standard Time."), "America/Chicago");
  assert.equal(findZone("14:00 (CET)"), "Europe/Berlin");
  assert.equal(findZone("We meet in Central European Summer Time."), "Europe/Berlin");
  assert.equal(findZone("The CT scanner team and our PT clinic."), undefined);
  assert.equal(findZone("3pm IST"), undefined);
  assert.equal(findZone("10:00 GMT+5:30"), undefined);
});

test("an interview given in another zone is stored in local time and remembers theirs", () => {
  const parsed = parseInterview(new URLSearchParams({ date: "2026-01-12", time: "14:00", kind: "screen", zone: OTHER }));
  assert.ok(typeof parsed !== "string");
  assert.equal(parsed.zone, OTHER);
  assert.equal(parsed.at, convertStamp("2026-01-12T14:00", OTHER, undefined));
  assert.match(theirTime(parsed), /^Mon, Jan 12, (?:2026, )?2:00 PM /);
  for (const zone of ["", "Mars/Olympus", localZone()]) {
    const own = parseInterview(new URLSearchParams({ date: "2026-01-12", time: "14:00", kind: "screen", zone }));
    assert.ok(typeof own !== "string");
    assert.equal(own.at, "2026-01-12T14:00");
    assert.equal(theirTime(own), "");
  }
});

test("free times are written in the other side's zone, across midnight too", () => {
  const free = [{ day: "2026-01-12", ranges: [[9 * 60, 17 * 60]] as [number, number][] }];
  assert.deepEqual(inZone(free, LA, NY), [{ day: "2026-01-12", ranges: [[6 * 60, 14 * 60]] }]);
  const far = inZone(free, INDIA, NY);
  assert.deepEqual(far, [{ day: "2026-01-12", ranges: [[19 * 60 + 30, 27 * 60 + 30]] }]);
  assert.match(availabilityText(far, "India Time"), /Monday, January 12: 7:30 PM to 3:30 AM \(next day\)/);
  assert.equal(availabilityOptions(new URLSearchParams({ tz: LA })).zone, LA);
  assert.equal(availabilityOptions(new URLSearchParams({ tz: "nowhere" })).zone, undefined);
});

test("an assessment deadline with a zone is converted and says so", () => {
  const word = OTHER === INDIA ? "PT" : "ET";
  const zone = OTHER === INDIA ? LA : NY;
  const r = readMail(`Please complete the online assessment by January 20, 2026 at 5:00 PM ${word}.`, new Date("2026-01-05T12:00:00Z"));
  assert.equal(r.kind, "assessment");
  const expected = zone === localZone() ? "2026-01-20T17:00" : convertStamp("2026-01-20T17:00", zone, undefined);
  assert.equal(`${r.due?.date}T${r.due?.time}`, expected);
  assert.equal(r.due?.zone, zone === localZone() ? undefined : zone);
  assert.equal(readMail("We would like to schedule a call with you. Slots are in Pacific Time.").zone, LA);
});
