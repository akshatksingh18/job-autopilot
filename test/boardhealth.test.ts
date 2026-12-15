// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardProblem, problemText, type RunStreak } from "../src/core/boardhealth.ts";
import { digestEmpty, digestNotice, digestText, buildDigest } from "../src/core/digest.ts";
import { Store } from "../src/db/store.ts";
import { NOW, daysAgo } from "./helpers.ts";

const streak = (over: Partial<RunStreak> = {}): RunStreak => ({ failures: 0, failingSince: null, error: null, emptyRuns: 0, emptySince: null, ...over });
const flag = (s: RunStreak) => boardProblem("lever:globex", "Globex", s, NOW);

test("a board is failing after three failures in a row that span a day", () => {
  assert.equal(flag(streak({ failures: 2, failingSince: daysAgo(5) })), undefined, "too few");
  assert.equal(flag(streak({ failures: 9, failingSince: daysAgo(0.5) })), undefined, "too recent");
  const p = flag(streak({ failures: 3, failingSince: daysAgo(2), error: "HTTP 404" }));
  assert.equal(p?.kind, "failing");
  assert.equal(p?.error, "HTTP 404");
  assert.equal(problemText(p!), "failed 3 fetches in a row since 2026-06-13");
});

test("a board is empty after two weeks with no open job, unless it is failing now", () => {
  assert.equal(flag(streak({ emptyRuns: 3, emptySince: daysAgo(13) })), undefined, "too recent");
  assert.equal(flag(streak({ emptyRuns: 2, emptySince: daysAgo(30) })), undefined, "too few");
  const p = flag(streak({ emptyRuns: 4, emptySince: daysAgo(20) }));
  assert.equal(p?.kind, "empty");
  assert.equal(problemText(p!), "no open jobs on 4 fetches since 2026-05-26");
  assert.equal(flag(streak({ emptyRuns: 4, emptySince: daysAgo(20), failures: 1, failingSince: daysAgo(1) })), undefined);
});

test("the fetch log gives the current streaks, reset by a good result", () => {
  const st = new Store(":memory:");
  const run = (days: number, seen: number | null, key = "lever:globex") => {
    const id = st.startRun(key, daysAgo(days));
    st.finishRun(id, seen === null ? { ok: false, error: `down ${days}` } : { ok: true, stats: { seen, added: 0, updated: 0, closed: 0, addedIds: [] } });
  };
  assert.deepEqual(st.runStreak("lever:globex"), streak());
  run(40, null);
  run(30, 5);
  run(20, 0);
  run(10, 0);
  run(5, null);
  run(4, 0);
  assert.deepEqual(st.runStreak("lever:globex"), streak({ emptyRuns: 3, emptySince: daysAgo(20) }), "a failure does not break the empty streak");
  run(3, null);
  run(2, null);
  st.startRun("lever:globex", daysAgo(1)); // unfinished runs are ignored
  run(1, 7, "lever:other");
  assert.deepEqual(st.runStreak("lever:globex"), streak({ failures: 2, failingSince: daysAgo(3), error: "down 2", emptyRuns: 3, emptySince: daysAgo(20) }));
  run(0.5, 2);
  assert.deepEqual(st.runStreak("lever:globex"), streak());
  st.close();
});

test("the digest lists boards that need a look", () => {
  const boards = [flag(streak({ failures: 3, failingSince: daysAgo(2), error: "HTTP 404" }))!];
  const d = buildDigest(
    { open: [], tracked: [], followUps: [], histories: [], alertScore: 70, staleDays: 21, interviews: [], weeklyGoal: 0, offers: [], awaiting: [], boards, today: "2026-06-15" },
    daysAgo(1),
    NOW,
  );
  assert.equal(digestEmpty(d), false);
  assert.equal(digestNotice(d)?.title, "Today: 1 board to check");
  assert.match(digestText(d), /Boards to check \(1\)\n {2}Globex \(lever:globex\): failed 3 fetches in a row since 2026-06-13/);
});
