import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordCheck } from "../src/core/keywords.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const job = { title: "ML Engineer", description: "Python, PyTorch and Kubernetes in production." };

test("skills the posting names are looked for in the resume, under any of their names", () => {
  const got = keywordCheck(job, PROFILE, "Built services in Python on k8s.");
  assert.equal(got.named, 3);
  assert.deepEqual(got.missing, ["PyTorch"]);
  assert.deepEqual(got.reworded, [{ posting: "Kubernetes", resume: "k8s" }]);
});

test("a skill the posting does not name, or a one-letter name, is left alone", () => {
  const profile = { ...PROFILE, skills: [{ name: "Rust" }, { name: "R" }] };
  assert.deepEqual(keywordCheck({ title: "Analyst", description: "R&D work." }, profile, "Nothing relevant."), { named: 0, missing: [], reworded: [] });
});

test("unsaid skills become a tip before applying", () => {
  const checks = preApplyChecks(record({}, { postedAt: null }), { unsaid: ["PyTorch"], now: NOW });
  assert.deepEqual(checks.map((c) => c.level), ["tip"]);
  assert.match(checks[0]!.text, /never says PyTorch/);
});
