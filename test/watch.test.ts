import { test } from "node:test";
import assert from "node:assert/strict";
import { watchChecker, watchReason, watchSuggestions } from "../src/core/watch.ts";
import { skillGaps, type ReadJob } from "../src/core/skillgaps.ts";
import { readRequirements } from "../src/ai/kit.ts";
import { PROFILE } from "./helpers.ts";

test("a watched board covers shorter, longer, unspaced and aliased names", () => {
  const watched = watchChecker(["acmerobotics", "Globex"], { Initech: "Globex" });
  assert.ok(watched("Acme Robotics"));
  assert.ok(watched("Globex Corporation"));
  assert.ok(watched("Globex Research Labs"));
  assert.ok(watched("Initech"));
  assert.ok(!watched("Umbrella"));
  assert.ok(!watched("Glob"));
});

test("suggests unwatched employers, own applications first", () => {
  const out = watchSuggestions({
    watched: ["Globex"],
    tracked: [
      { company: "Initech", stage: "applied" },
      { company: "Initech Inc", stage: "saved" },
      { company: "Globex", stage: "applied" },
      { company: "Hooli", stage: "dismissed" },
    ],
    contacts: [
      { company: "Umbrella", count: 2 },
      { company: "Self-employed", count: 4 },
      { company: "Stealth Startup", count: 1 },
      { company: "Vandelay", count: 1 },
    ],
    feedJobs: [
      { company: "Stark", score: 82 },
      { company: "Stark", score: 90 },
      { company: "Wayne", score: 40 },
    ],
    alertScore: 70,
    ignored: new Set(["vandelay"]),
  });
  assert.deepEqual(out.map((s) => s.company), ["Initech", "Stark", "Umbrella"]);
  assert.equal(out[0]?.applied, 1);
  assert.equal(out[0]?.saved, 1);
  assert.equal(out[1]?.feedBest, 90);
  assert.equal(watchReason(out[0]!), "1 application · 1 saved job");
  assert.equal(watchReason(out[2]!), "2 people you know");
});

const read = (jobId: number, mustSkills: string[], niceSkills: string[] = [], dedupeKey = `k${jobId}`): ReadJob => ({
  jobId,
  title: "ML Engineer",
  company: `Co ${jobId}`,
  dedupeKey,
  requirements: readRequirements({ mustSkills, niceSkills }),
});

test("counts skills asked for that neither the profile nor the resume shows", () => {
  const reads = [
    read(1, ["Rust", "Python"], ["Terraform"]),
    read(2, ["rust", "Kafka"], ["Terraform", "Rust"]),
    read(3, ["Kafka"]),
    read(4, ["Rust"], [], "k1"),
    read(5, []),
  ];
  const { read: counted, gaps } = skillGaps(reads, PROFILE, "Built streaming pipelines on Kafka.");
  assert.equal(counted, 3);
  assert.deepEqual(gaps.map((g) => [g.skill, g.jobs, g.must]), [["Rust", 2, 2], ["Terraform", 2, 0]]);
  assert.deepEqual(gaps[0]?.examples.map((e) => e.jobId), [1, 2]);
});
