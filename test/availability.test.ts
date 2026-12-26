// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { availabilityOptions, availabilityText, clashes, DEFAULT_AVAILABILITY, freeTimes, zoneName } from "../src/core/availability.ts";
import type { UpcomingInterview } from "../src/core/interviews.ts";

const iv = (id: number, at: string, minutes: number, over: Partial<UpcomingInterview> = {}): UpcomingInterview => ({
  id, jobId: id, at, minutes, kind: "technical", outcome: null, withWhom: "", location: "", notes: "", asked: [], title: "ML Engineer", company: "Globex", ...over,
});

test("free times skip the weekend and keep a buffer around booked interviews", () => {
  // 2026-01-09 is a Friday.
  const free = freeTimes([iv(1, "2026-01-12T11:00", 60), iv(2, "2026-01-13T09:00", 480), iv(3, "2026-01-14T10:00", 60, { kind: "assessment" }), iv(4, "2026-01-14T13:00", 60, { outcome: "cancelled" })], "2026-01-09", { ...DEFAULT_AVAILABILITY, days: 3 });
  assert.deepEqual(free, [
    { day: "2026-01-12", ranges: [[540, 645], [735, 1020]] },
    { day: "2026-01-13", ranges: [] },
    { day: "2026-01-14", ranges: [[540, 1020]] },
  ]);
  assert.equal(
    availabilityText(free, "Eastern Time"),
    "I am available at these times (Eastern Time):\n- Monday, January 12: 9:00 AM to 10:45 AM, 12:15 PM to 5:00 PM\n- Wednesday, January 14: 9:00 AM to 5:00 PM",
  );
  assert.equal(availabilityText([{ day: "2026-01-13", ranges: [] }], "Eastern Time"), "");
});

test("a holiday is not offered", () => {
  assert.deepEqual(freeTimes([], "2026-12-30", { ...DEFAULT_AVAILABILITY, days: 2 }).map((d) => d.day), ["2026-12-31", "2027-01-04"]);
});

test("gaps shorter than the block and overlapping bookings leave nothing odd", () => {
  const busy = [iv(1, "2026-01-12T09:30", 60), iv(2, "2026-01-12T10:00", 15), iv(3, "2026-01-12T11:00", 300)];
  assert.deepEqual(freeTimes(busy, "2026-01-11", { days: 1, from: 540, to: 1020, minutes: 30 }), [{ day: "2026-01-12", ranges: [[975, 1020]] }]);
});

test("query options are clamped and a backwards window falls back", () => {
  assert.deepEqual(availabilityOptions(new URLSearchParams("")), DEFAULT_AVAILABILITY);
  assert.deepEqual(availabilityOptions(new URLSearchParams("days=99&from=10:30&to=18:00&minutes=5")), { days: 15, from: 630, to: 1080, minutes: 15 });
  assert.deepEqual(availabilityOptions(new URLSearchParams("days=x&from=18:00&to=09:00&minutes=x")), DEFAULT_AVAILABILITY);
});

test("overlapping upcoming interviews are reported, back-to-back and finished ones are not", () => {
  const all = [iv(1, "2026-01-12T10:00", 60), iv(2, "2026-01-12T10:30", 30), iv(3, "2026-01-12T11:00", 30), iv(4, "2026-01-12T10:00", 60, { outcome: "cancelled" }), iv(5, "2026-01-12T10:00", 60, { kind: "assessment" })];
  const found = clashes(all, "2026-01-10T00:00");
  assert.deepEqual([...found].map(([id, o]) => [id, o.map((i) => i.id)]), [[1, [2]], [2, [1]]]);
  assert.equal(clashes(all, "2026-01-13T00:00").size, 0);
  assert.ok(zoneName("2026-01-12").length > 0);
});
