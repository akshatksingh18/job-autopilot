// Made-up postings only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findInterviewSteps } from "../src/core/interviewsteps.ts";
import { findBenefits } from "../src/core/benefits.ts";
import { htmlToText } from "../src/core/text.ts";

test("interview steps are read from a list under their own heading", () => {
  const s = findInterviewSteps("About us\nWe build robots.\n\nOur interview process\n- Intro call with a recruiter (30 min)\n- Take-home exercise\n- Panel interview with the team\n\nBenefits\n- Health insurance");
  assert.deepEqual(s?.steps, ["Intro call with a recruiter (30 min)", "Take-home exercise", "Panel interview with the team"]);
  assert.equal(s?.homework, true);
});

test("steps written with arrows are read, and duties about hiring are not", () => {
  assert.equal(findInterviewSteps("Interview process\nRecruiter call → Coding interview → Final round → Offer")?.steps.length, 4);
  assert.equal(findInterviewSteps("You will improve our hiring process and run interviews.\n- Write Python\n- Ship models"), undefined);
  assert.equal(findInterviewSteps(""), undefined);
});

test("benefits are named with their amounts, and quoted", () => {
  const all = findBenefits("What we offer\n- 401(k) with a 4% company match\n- Medical, dental and vision insurance\n- $1,000 annual learning budget\n- 16 weeks of paid parental leave\n- Competitive salary and equity");
  const keys = all.map((b) => b.key);
  for (const k of ["retirement", "health", "learning", "parental", "equity"]) assert.ok(keys.includes(k as never), k);
  assert.match(all.find((b) => b.key === "retirement")!.label, /4%/);
  assert.match(all.find((b) => b.key === "learning")!.quote, /learning budget/);
});

test("work about benefits, visas or pay is not a benefit", () => {
  for (const d of [
    "Familiarity with compensation programs including equity.",
    "Keep offers fair against internal equity and the market.",
    "Provide oversight and coordination of US immigration support.",
    "Building connections to payment methods and card schemes (Visa, Mastercard) and visa support tools.",
    "Students who require visa support must meet the deadline.",
  ]) assert.deepEqual(findBenefits(d), [], d);
});

test("escaped HTML inside real HTML is cleaned, and a posting that names a tag is left alone", () => {
  assert.equal(htmlToText("<div>&lt;p&gt;We hire.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Python&lt;/li&gt;&lt;/ul&gt;</div>").includes("<"), false);
  assert.match(htmlToText("<p>You know that &lt;/p&gt; closes a paragraph</p>"), /<\/p> closes/);
});
