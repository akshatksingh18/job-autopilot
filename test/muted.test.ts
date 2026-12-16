import { test } from "node:test";
import assert from "node:assert/strict";
import { muteChecker, setMuted, withoutMuted, type MuteSettings } from "../src/core/muted.ts";
import { normalizeConfig } from "../src/config.ts";

const settings = (mutedCompanies: string[], employerAliases: Record<string, string> = {}): MuteSettings => ({ mutedCompanies, employerAliases });

test("a hidden company matches its legal endings and alias, not a different business", () => {
  const muted = muteChecker(settings(["Globex"], { Initech: "Globex Inc" }));
  assert.ok(muted("Globex"));
  assert.ok(muted("globex, Inc."));
  assert.ok(muted("Initech"));
  assert.ok(!muted("Globex Health"));
  assert.ok(!muted("Umbrella"));
  assert.ok(muteChecker(settings(["X"]))("x"));
  assert.ok(!muteChecker(settings([]))("Globex"));
});

test("only untriaged jobs from hidden companies are dropped", () => {
  const jobs = [
    { company: "Globex", stage: null },
    { company: "Globex", stage: "applied" },
    { company: "Globex", stage: "dismissed" },
    { company: "Umbrella", stage: undefined },
  ];
  assert.deepEqual(withoutMuted(jobs, settings(["Globex"])), jobs.slice(1));
  assert.deepEqual(withoutMuted(jobs, settings([])), jobs);
});

test("hiding adds one entry per company and showing removes it under any spelling", () => {
  const hidden = setMuted(settings(["Umbrella"]), "  Globex   Inc ", true);
  assert.deepEqual(hidden, ["Globex Inc", "Umbrella"]);
  assert.deepEqual(setMuted(settings(hidden), "Globex", true), ["Globex", "Umbrella"]);
  assert.deepEqual(setMuted(settings(hidden), "globex", false), ["Umbrella"]);
  assert.deepEqual(setMuted(settings(hidden), "  ", true), hidden);
});

test("the config keeps only usable hidden company names", () => {
  assert.deepEqual(normalizeConfig({ mutedCompanies: [" Globex ", "", 7, "Globex", "a".repeat(201)] }).mutedCompanies, ["Globex"]);
  assert.deepEqual(normalizeConfig({}).mutedCompanies, []);
});
