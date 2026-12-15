import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestExclusions, type TuningInput } from "../src/core/tuning.ts";
import { withDefaults } from "../src/core/search.ts";
import { PROFILE } from "./helpers.ts";

const job = (title: string, company = "Globex") => ({ title, company });
const search = (id: number, exclude: string[] = [], enabled = true) => ({ id, name: `s${id}`, enabled, spec: withDefaults({ exclude }) });

function input(titles: string[], over: Partial<TuningInput> = {}): TuningInput {
  return { dismissed: titles.map((t) => job(t)), kept: [], open: [], profile: PROFILE, searches: [], ignored: [], ...over };
}

const terms = (i: TuningInput) => suggestExclusions(i).map((s) => s.term);

test("suggests a word dismissed in three distinct roles, with its effect on untriaged jobs", () => {
  const i = input(["Warehouse Associate", "Warehouse Lead", "Senior Warehouse Planner"], { open: [job("Warehouse Clerk"), job("Data Scientist")] });
  assert.deepEqual(suggestExclusions(i), [{ term: "warehouse", dismissed: 3, searches: [], open: 1, examples: ["Warehouse Clerk"] }]);
});

test("two dismissals or one role repeated across locations are not enough", () => {
  assert.deepEqual(terms(input(["Warehouse Associate", "Warehouse Lead"])), []);
  assert.deepEqual(terms(input(["Warehouse Associate", "Warehouse Associate", "Warehouse Associate"])), []);
});

test("words from kept jobs and from wanted titles and skills are never suggested", () => {
  const titles = ["Field Data Manager", "Field Python Manager", "Field Manager"];
  assert.deepEqual(terms(input(titles)), ["field", "manager"]);
  assert.deepEqual(terms(input(titles, { kept: [job("Field Engineer")] })), ["manager"]);
});

test("a phrase replaces its words only when they never appear apart", () => {
  const together = ["Account Executive East", "Account Executive West", "Account Executive North"];
  assert.deepEqual(terms(input(together)), ["account executive"]);
  const apart = [...together, "Executive Assistant"];
  assert.deepEqual(terms(input(apart)), ["executive", "account"]);
});

test("skips terms already avoided, ignored or excluded by every enabled search", () => {
  const titles = ["Warehouse A1", "Warehouse B2", "Warehouse C3"];
  assert.deepEqual(terms(input(titles, { profile: { ...PROFILE, avoidKeywords: ["warehouse"] } })), []);
  assert.deepEqual(terms(input(titles, { ignored: ["warehouse"] })), []);
  assert.deepEqual(terms(input(titles, { searches: [search(1, ["warehouse"]), search(2, [], false)] })), []);
  assert.deepEqual(suggestExclusions(input(titles, { searches: [search(1, ["warehouse"]), search(2)] }))[0]?.searches, [{ id: 2, name: "s2" }]);
});
