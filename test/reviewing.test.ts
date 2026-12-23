import assert from "node:assert/strict";
import { test } from "node:test";
import { findApplyRules, limitLabel, limitUse } from "../src/core/applylimits.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { inPersonInterview, payWithCommission, readAsTheyArrive } from "../src/core/reviewing.ts";
import { alsoIn } from "../src/core/roles.ts";
import { scoreJob } from "../src/core/score.ts";
import { html } from "../src/web/html.ts";
import { applyingFacts, commissionNote, everifyNote, stepsPanel } from "../src/web/views.ts";
import { daysAgo, NOW, PROFILE, record } from "./helpers.ts";

const show = (part: Parameters<typeof html>[1]): string => html`${part}`.value;

test("a cap on applications is read with its period", () => {
  const cap = (text: string) => {
    const l = findApplyRules(text)?.limit;
    return l && [l.max, l.days, l.soft, limitLabel(l)];
  };
  assert.deepEqual(cap("Candidates may submit up to 5 applications during any rolling 30-day period."), [5, 30, false, "Up to 5 applications in 30 days"]);
  assert.deepEqual(cap("Candidates are limited to 6 applications within a 90-day period."), [6, 90, false, "Up to 6 applications in 90 days"]);
  assert.deepEqual(cap("We can only consider one application in 30 days."), [1, 30, false, "One application in 30 days"]);
  assert.deepEqual(cap("Each candidate is limited to 10 applications across all open jobs within a 6-month period."), [10, 182, false, "Up to 10 applications in 6 months"]);
  assert.deepEqual(cap("We suggest only reapplying once per year."), [1, 365, true, "One application in a year (advice, not a rule)"]);
  assert.deepEqual(cap("Please avoid applying more than once every 6 months."), [1, 182, true, "One application in 6 months (advice, not a rule)"]);
});

test("a wait before applying again is read, and other talk of applications is not", () => {
  assert.equal(findApplyRules("Candidates may not reapply to the same role within 90 days of receiving a rejection.")?.reapply?.days, 90);
  assert.equal(findApplyRules("If you were unsuccessful, please wait 6 months before applying again.")?.reapply?.days, 182);
  assert.equal(findApplyRules("If you were not selected, you may reapply when the next recruitment season begins in 2027.")?.reapply?.days, null);
  for (const text of [
    "This does not limit the applications our recruiters may review.",
    "175,000 new developers sign up every month to build applications.",
    "The review of applications may take up to 3 months.",
    "You do not need to reapply.",
    "Deploy up to 5 applications to production.",
  ]) assert.equal(findApplyRules(text), undefined, text);
});

test("your own applications are counted against the cap", () => {
  const limit = findApplyRules("Candidates may submit up to 2 applications during any 30-day period.")!.limit!;
  assert.deepEqual(limitUse(limit, [daysAgo(40), daysAgo(3)], NOW), { used: 1, freeOn: null });
  assert.deepEqual(limitUse(limit, [daysAgo(3), daysAgo(20), daysAgo(40)], NOW), { used: 2, freeOn: daysAgo(-10).slice(0, 10) });
});

test("the checks before applying use the cap and the wait", () => {
  const job = record({ descriptionText: "Candidates may submit up to 1 application during any 30-day period. Candidates may not reapply within 90 days of receiving a rejection." });
  const texts = (input: object) => preApplyChecks(job, { now: NOW, ...input }).map((c) => `${c.level}: ${c.text}`).join("\n");
  assert.match(texts({}), /tip: They limit how often you can apply/);
  assert.match(texts({ sentAt: [daysAgo(5)] }), /stop: You sent 1 application here in the last 30 days, and they allow 1\. The next one fits from /);
  assert.match(texts({ rejectedAt: [daysAgo(50)] }), /warn: They turned you down on .* ask people to wait/);
  assert.doesNotMatch(texts({ rejectedAt: [daysAgo(100)] }), /turned you down/);
  const facts = show(applyingFacts(job));
  assert.match(facts, /Application limit<\/dt><dd>One application in 30 days/);
  assert.match(facts, /Applying again<\/dt><dd>Wait 90 days/);
});

test("applications read as they arrive are worth sending sooner", () => {
  for (const text of ["Applications will be reviewed on a rolling basis.", "We hire interns on a rolling basis until all roles are filled.", "Applicants are strongly encouraged to apply early."]) assert.equal(readAsTheyArrive(text), text);
  for (const text of ["Support candidates through the early application process.", "Maintain forecasts on a rolling basis."]) assert.equal(readAsTheyArrive(text), undefined, text);
  const job = record({ descriptionText: "Applications will be reviewed on a rolling basis." });
  assert.ok(preApplyChecks(job, { now: NOW }).some((c) => c.level === "tip" && c.text.startsWith("Sooner is better here")));
  assert.match(show(applyingFacts(job)), /When to apply/);
});

test("an in-person interview is told apart from arranging interviews", () => {
  const yes = "Applicants who progress to the offer stage may be asked to attend an in-person interview at one of our offices.";
  assert.equal(inPersonInterview(yes), yes);
  assert.ok(inPersonInterview("3 technical rounds, one round face-to-face interview at the office"));
  for (const text of ["- Coordinate onsite interviews for candidates.", "You will schedule in-person interviews.", "Your virtual onsite interview may include four rounds."]) assert.equal(inPersonInterview(text), undefined, text);
  assert.match(show(stepsPanel(record({ descriptionText: yes }))), /may be in person, so ask who pays/);
});

test("pay that counts commission says so, only when the sentence gives the shown figures", () => {
  const paid = (description: string) => record({}, { description, salary: { min: 200000, max: 250000, currency: "USD", interval: "year", origin: "text" } });
  assert.ok(payWithCommission(paid("The range is $200,000 - $250,000 OTE.")));
  assert.ok(payWithCommission(paid("On target earnings of 200k to 250k.")));
  assert.equal(payWithCommission(paid("Pay is $200,000 - $250,000. For sales roles, the range provided is the role's On Target Earnings.")), undefined);
  assert.equal(payWithCommission(paid("Bonus or commission may apply.")), undefined);
  assert.match(show(commissionNote(paid("The range is $200,000 - $250,000 OTE."))), /fixed salary is lower/);
});

test("an internship is capped unless it is one of your levels", () => {
  const job = record({ title: "Machine Learning Engineer Intern", descriptionText: "Python, PyTorch and Kubernetes." });
  assert.equal(scoreJob(job, PROFILE, NOW).mismatch, "An internship, not one of your levels");
  assert.ok(scoreJob(job, PROFILE, NOW).total <= 45);
  assert.equal(scoreJob(job, { ...PROFILE, seniority: ["intern", "entry"] }, NOW).mismatch, undefined);
});

test("hourly pay is written as it was posted", () => {
  const detail = (salary: object) => scoreJob(record({}, { salary: { currency: "USD", origin: "text", ...salary } as never }), PROFILE, NOW).parts.find((p) => p.key === "salary")!.detail;
  assert.match(detail({ min: 45, max: 60, interval: "hour" }), /^USD 45-60\/hour/);
  assert.match(detail({ min: 120000, max: 150000, interval: "year" }), /^USD 120k-150k\/year/);
});

test("other postings of a role at the same place are counted, not named as another place", () => {
  const at = (id: number, locationText: string) => record({ locationText }, { id });
  assert.equal(alsoIn([at(2, "Austin, TX")], "Austin, TX"), "2 postings");
  assert.equal(alsoIn([at(2, "Austin, TX"), at(3, "Reno, NV")], "Austin, TX"), "also in Reno, NV");
});

test("the E-Verify line links the official lookup", () => {
  const html = show(everifyNote(record({ company: "Globex" })));
  assert.match(html, /does not mention E-Verify/);
  assert.match(html, /https:\/\/www\.e-verify\.gov\/e-verify-employer-search/);
});
