import assert from "node:assert/strict";
import { test } from "node:test";
import { followUpDraft, nudges } from "../src/core/cadence.ts";
import { callQuestions } from "../src/core/callsheet.ts";
import { companyHistory } from "../src/core/history.ts";
import type { AppHistory } from "../src/core/insights.ts";
import { counterPlan } from "../src/core/offers.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { firstName, parseSaid, type SaidInput } from "../src/core/recruiter.ts";
import { payAdvice } from "../src/core/salary.ts";
import type { JobRecord } from "../src/core/types.ts";

const form = (fields: Record<string, string>) => new URLSearchParams(fields);
const blank: SaidInput = { name: "", contact: "", payLow: null, payHigh: null, sponsorship: null, officeDays: null, hearBy: null };

test("what they told you is read from the form, and nonsense is refused", () => {
  assert.equal(parseSaid(form({})), null);
  assert.deepEqual(parseSaid(form({ name: "  Jordan   Sample ", contact: "jordan@example.com", pay: "150-165k", sponsorship: "no", officeDays: "0", hearBy: "2026-03-13" })), {
    name: "Jordan Sample",
    contact: "jordan@example.com",
    payLow: 150_000,
    payHigh: 165_000,
    sponsorship: "no",
    officeDays: 0,
    hearBy: "2026-03-13",
  });
  assert.deepEqual(parseSaid(form({ pay: "150,000" })), { ...blank, payLow: 150_000 });
  for (const bad of ([{ pay: "lots" }, { pay: "160k-150k" }, { pay: "45" }, { sponsorship: "may" }, { officeDays: "6" }, { hearBy: "2026-02-30" }, { hearBy: "Friday" }] as Record<string, string>[])) {
    assert.equal(typeof parseSaid(form(bad)), "string", JSON.stringify(bad));
  }
  assert.equal(firstName("Jordan Sample"), "Jordan");
  assert.equal(firstName(undefined), "");
});

const app = (over: Partial<AppHistory>): AppHistory => ({
  jobId: 1,
  title: "Robotics Engineer",
  company: "Globex",
  source: "greenhouse",
  score: 80,
  visa: "unknown",
  sponsorInitial: null,
  stage: "screening",
  appliedAt: "2026-03-01T12:00:00.000Z",
  updatedAt: "2026-03-02T12:00:00.000Z",
  nextActionAt: null,
  events: [],
  ...over,
});
const at = (day: string) => Date.parse(`${day}T12:00:00.000Z`);

test("a day they gave replaces the usual wait before a follow-up", () => {
  // Quiet 18 days, which would nudge, but they said by the 25th.
  assert.equal(nudges([app({ hearBy: "2026-03-25" })], { now: at("2026-03-20") }).length, 0);
  // Quiet 3 days, too soon to nudge, but the day they gave has passed.
  const [due] = nudges([app({ hearBy: "2026-03-04" })], { now: at("2026-03-05") });
  assert.equal(due?.kind, "promised");
  assert.match(due!.advice, /2026-03-04/);
  // The application changed after that day, so the date no longer applies.
  assert.equal(nudges([app({ hearBy: "2026-03-01" })], { now: at("2026-03-05") }).length, 0);
});

test("the follow-up note greets the person in touch by first name", () => {
  assert.match(followUpDraft(app({ contactName: "Jordan Sample" })), /\nHello Jordan,\n/);
  assert.match(followUpDraft(app({})), /\nHello,\n/);
});

const job = {
  id: 1,
  title: "Robotics Engineer",
  company: "Globex",
  source: "greenhouse",
  description: "We build robots.",
  locationText: "",
  remote: false,
  workplace: null,
  salary: null,
  country: "us",
  visa: { status: "unknown", evidence: [], everify: false },
  closedAt: null,
  postedAt: null,
  repostCount: 0,
  score: null,
} as unknown as JobRecord;

test("answered questions leave the call sheet", () => {
  const who = { needsSponsorship: true };
  const ask = (said?: SaidInput) => callQuestions(job, who, said, "2026-03-05").map((q) => q.question).join(" | ");
  assert.match(ask(), /sponsorship.*salary range.*remote, hybrid.*next steps/);
  assert.match(ask(blank), /sponsorship.*salary range.*remote, hybrid.*next steps/);
  const told = ask({ ...blank, sponsorship: "yes", payLow: 150_000, officeDays: 0, hearBy: "2026-03-09" });
  assert.doesNotMatch(told, /sponsorship|salary range|remote, hybrid|next steps/);
  assert.match(told, /work on first/);
  assert.match(ask({ ...blank, hearBy: "2026-03-01" }), /next steps/);
});

test("their budget shapes the pay figure and the counter", () => {
  const advice = payAdvice(job, null, undefined, { payLow: 150_000, payHigh: 170_000 });
  assert.deepEqual(advice.range, { low: 160_000, high: 170_000 });
  assert.match(advice.basis[0]!, /they gave you/);
  assert.equal(payAdvice(job, null, undefined, { payLow: null, payHigh: null }).range, null);

  const offer = { base: 155_000, bonus: 0, equityPerYear: 0, signOn: 0, relocation: 0, ptoDays: null, startDate: null, deadline: null, notes: "" };
  assert.equal(counterPlan(offer, null, [], undefined, 170_000).ask, 170_000);
  assert.equal(counterPlan(offer, null, [], undefined, 150_000).ask, null);
});

test("a refusal to sponsor stops the application and follows to other roles there", () => {
  assert.equal(preApplyChecks(job, { refused: true })[0]?.level, "stop");
  assert.equal(preApplyChecks(job, {}).length, 0);
  assert.match(companyHistory([], 0, "other roles", ["Mapping Engineer"]).notes[0]!, /do not sponsor "Mapping Engineer"/);
});
