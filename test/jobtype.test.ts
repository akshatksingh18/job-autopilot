import { test } from "node:test";
import assert from "node:assert/strict";
import { jobType, payWarnings } from "../src/core/jobtype.ts";
import { rejectReason, matches, withDefaults } from "../src/core/search.ts";
import { scoreJob } from "../src/core/score.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const type = (title: string, description = "Python.", employmentType: string | null = null) => jobType({ title, description, employmentType });
const kinds = (...args: Parameters<typeof type>) => type(...args)?.kinds;
const warnings = (description: string, title = "Data Engineer") => payWarnings({ title, description }).map((w) => w.kind);

test("the source's employment field is read in each source's spelling", () => {
  assert.deepEqual(kinds("Engineer", "Python.", "FullTime"), []);
  assert.deepEqual(kinds("Engineer", "Python.", "fulltime permanent"), []);
  assert.deepEqual(kinds("Engineer", "Python.", "PartTime"), ["part-time"]);
  assert.deepEqual(kinds("Engineer", "Python.", "Intern"), ["internship"]);
  for (const title of ["Data Intern", "Engineer, Robots (Internship)", "Summer Intern, MS/PhD"]) assert.deepEqual(kinds(title, "Python."), ["internship"], title);
  for (const title of ["Intern Program Manager", "Internal Tools Engineer"]) assert.equal(kinds(title, "Python."), undefined, title);
  assert.deepEqual(kinds("Engineer", "Python.", "parttime fixed term"), ["temporary", "part-time"]);
  assert.deepEqual(kinds("Engineer", "Python.", "freelance"), ["contract"]);
  assert.equal(type("Engineer", "Python.", "Regular"), undefined);
  assert.equal(type("Engineer"), undefined);
});

test("titles say contract in brackets or at an end, but not when the job is about contracts", () => {
  for (const title of ["Recruiter (Contract)", "Recruiter, Contract", "Data Engineer - 12-month contract", "Contract Data Engineer", "Engineer [Contract to hire]"]) {
    assert.ok(kinds(title)?.includes("contract"), title);
  }
  for (const title of ["Contract Manager", "Legal Contract Manager, Public Sector", "Contract Negotiator", "Smart Contract Engineer", "Contractor Security Officer"]) {
    assert.equal(type(title), undefined, title);
  }
  assert.equal(type("Engineer [Contract to hire]")?.toHire, true);
});

test("the text counts only when it describes this job", () => {
  assert.deepEqual(kinds("Recruiter", "About us. This is a six month contract with potential to extend. Apply now.", "FullTime"), ["contract"]);
  assert.equal(type("Recruiter", "This is a six month contract with potential to extend.")?.quote, "This is a six month contract with potential to extend.");
  assert.deepEqual(kinds("Writer", "Please note: this is a part-time independent contractor position."), ["contract", "part-time"]);
  assert.deepEqual(kinds("Analyst", "Engagement: 9 month contract\nHours: Full-time"), ["contract"]);
  assert.deepEqual(kinds("Engineer", "This is a fixed-term position for 12 months."), ["temporary"]);
  for (const text of [
    "Long-term, full-time role (not a fixed-term contract).",
    "This is not a contract position.",
    "You will own contract negotiations with vendors.",
    "The benefits listed do not apply to fixed-term opportunities.",
    "This is a great opportunity to build contract management tooling.",
    "We work with part-time students.",
  ]) {
    assert.equal(type("Engineer", text), undefined, text);
  }
});

test("pay warnings need the job itself to be unpaid, commission only or charging the candidate", () => {
  assert.deepEqual(warnings("This is an unpaid internship."), ["unpaid"]);
  assert.deepEqual(warnings("Compensation is equity only until we raise."), ["equity"]);
  assert.deepEqual(warnings("This role is 100% commission-based."), ["commission"]);
  assert.deepEqual(warnings("Python.", "Sales Rep (Commission Only)"), ["commission"]);
  assert.deepEqual(warnings("Trainees must pay a $500 training fee before starting."), ["fee"]);
  for (const text of [
    "Help finance teams follow up on unpaid balances and unpaid services.",
    "This is not a commission-only role.",
    "We will never ask candidates to pay a training fee.",
    "Candidates will never pay a registration fee.",
  ]) {
    assert.deepEqual(warnings(text), [], text);
  }
});

test("saved searches can keep only permanent paid jobs, and unstated ones stay", () => {
  const spec = withDefaults({ permanentOnly: true });
  const reason = "not a permanent paid job";
  assert.equal(rejectReason(record({ employmentType: "Contract" }), spec, NOW), reason);
  assert.equal(rejectReason(record({ descriptionText: "Commission-only role." }), spec, NOW), reason);
  assert.equal(matches(record({ employmentType: "Full-time" }), spec, NOW), true);
  assert.equal(matches(record(), spec, NOW), true);
  assert.equal(matches(record({ employmentType: "Contract" }), withDefaults({}), NOW), true);
});

test("a job that pays no wage is capped for someone with a minimum salary", () => {
  const job = record({ descriptionText: "Python and PyTorch. This is an unpaid position." });
  const score = scoreJob(job, PROFILE, NOW);
  assert.equal(score.total, 40);
  assert.equal(score.mismatch, "Unpaid");
  assert.equal(score.flags.filter((f) => f === "Unpaid").length, 1);
  const open = scoreJob(job, { ...PROFILE, minSalary: undefined }, NOW);
  assert.ok(open.total > 40);
  assert.ok(open.flags.includes("Unpaid"));
});

test("before applying, contract work and missing pay are said once each with their words", () => {
  const job = record({ descriptionText: "Python. This is a 6-month contract. This is an unpaid position." });
  job.score = scoreJob(job, PROFILE, NOW);
  const texts = preApplyChecks(job, { now: NOW }).map((c) => c.text);
  assert.ok(texts.some((t) => t.startsWith("Unpaid: the posting says")));
  assert.ok(texts.some((t) => t.includes("(contract): “This is a 6-month contract.”")));
  assert.ok(!texts.some((t) => t.startsWith("Hard mismatch: Unpaid")));
  const intern = record({ employmentType: "Intern" });
  assert.ok(!preApplyChecks(intern, { now: NOW }).some((c) => c.text.startsWith("Not a permanent")));
});
