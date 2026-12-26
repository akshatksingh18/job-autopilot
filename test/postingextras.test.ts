// Synthetic posting text; employers and people are invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAiRules } from "../src/core/airules.ts";
import { callQuestions } from "../src/core/callsheet.ts";
import { findFunding } from "../src/core/funding.ts";
import { findHireChecks } from "../src/core/hirechecks.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { findSuccess } from "../src/core/success.ts";
import { findCompanySize, findReportsTo, findTeamSize } from "../src/core/team.ts";
import { record } from "./helpers.ts";

const use = (t: string) => findAiRules(t)?.use?.kind;

test("rules on using AI to apply are told apart", () => {
  assert.equal(use("To keep this fair, we do not permit the use of AI tools during any stage of the application and interview process."), "no");
  assert.equal(use("We're happy for you to use AI for interview prep, but please don't use it to generate answers during live interviews."), "limits");
  assert.equal(use("You may use AI tools on the take-home; you own the result."), "yes");
  assert.equal(use("Guidance on Candidates' AI Usage: learn about our policy for using AI in our application process."), "guide");
});

test("work with AI, and AI the employer does not rely on, are not rules", () => {
  assert.equal(findAiRules("You will build AI tools for hiring teams and recruiters."), undefined);
  assert.equal(findAiRules("The successful candidate will combine deep AI policy expertise with product sense."), undefined);
  assert.equal(findAiRules("Evaluate any AI-assisted hiring tools for our clients."), undefined);
  assert.equal(use("We do not rely on AI to make decisions about candidates."), undefined);
  assert.equal(findAiRules("We build robots."), undefined);
});

test("AI that reads applications is shown with any way out of it", () => {
  const r = findAiRules("We use AI tools in our recruiting process to review applications. You can opt out of AI review by writing to us.");
  assert.match(r!.screening!.quote, /recruiting process/);
  assert.match(r!.screening!.optOut!, /opt out/);
  assert.equal(r!.use, undefined);
});

test("a ban on AI is a warning before applying, a guide only a tip", () => {
  const checks = (descriptionText: string) => preApplyChecks(record({ descriptionText })).filter((c) => /\bAI\b/.test(c.text));
  assert.equal(checks("We do not allow the use of AI in applications.")[0]?.level, "warn");
  assert.equal(checks("Please read our guidelines on using AI in your application.")[0]?.level, "tip");
  assert.equal(checks("You may use AI tools on the take-home.").length, 0);
});

test("who the role reports to, not what is reported or who reports to them", () => {
  const who = (t: string) => findReportsTo(t)?.who;
  assert.equal(who("You will report to the Director of Data Science and work with product."), "Director of Data Science");
  assert.equal(who("Reporting to our VP, People, this role owns payroll."), "VP, People");
  assert.equal(who("This role reports directly to the CTO."), "CTO");
  assert.equal(who("About you\nReports to: Manager, Field Production\nLocation: Leeds"), "Manager, Field Production");
  assert.equal(who("Reporting To: Sr. Manager – Pricing Experience: 2–4 years Education: any"), "Sr. Manager – Pricing");
  assert.equal(who("Reports to: Head of Growth · New York, NY"), "Head of Growth");
  assert.equal(who("You will report to Initech's Head of Data, in Leeds."), "Head of Data");
  assert.equal(who("You'll report to the Senior Manager, Global Benefits and support the team."), "Senior Manager, Global Benefits");
  assert.equal(who("A role with no direct reports, reporting to the Sr. Director of Finance."), "Sr. Director of Finance");
  assert.equal(who("Build dashboards and reporting to Finance and Sales leaders."), undefined);
  assert.equal(who("Present reports to the customer every week."), undefined);
  assert.equal(who("Your direct reports report to the regional manager."), undefined);
});

test("team size, told apart from the company's and from past experience", () => {
  assert.deepEqual([findTeamSize("You will join a team of four in Leeds.")?.size, findTeamSize("You will join a team of four in Leeds.")?.lead], ["four", false]);
  assert.deepEqual([findTeamSize("Lead a team of 5 to 10 engineers.")?.size, findTeamSize("Lead a team of 5 to 10 engineers.")?.lead], ["5–10", true]);
  for (const t of ["We are a team of 400+ people.", "A 1,500-strong team.", "Experience leading a team of 6 engineers.", "A team of 3 years standing."]) assert.equal(findTeamSize(t), undefined, t);
});

test("company size is the whole employer's, not a department's", () => {
  const size = (t: string) => findCompanySize(t)?.size;
  assert.equal(size("We're a team of 60+ and growing fast!"), "60+");
  assert.equal(size("Today we are about 200 people, remote-first."), "About 200");
  assert.equal(size("We're still a ~50-person team."), "About 50");
  assert.equal(size("Our team of more than 2,500 employees works across Europe."), "Over 2,500");
  for (const t of ["We're a team of 115+ Product Designers.", "Stand up a 20-person team.", "Our customers have 5,000 employees.", "We are a team of engineers.", "We're a 10 year old company."]) assert.equal(size(t), undefined, t);
});

test("funding is what the employer says about itself", () => {
  const label = (t: string) => findFunding(t)?.label;
  assert.equal(label("Globex (NASDAQ: GLBX) makes sensors."), "Listed on the stock market (GLBX)");
  assert.equal(label("Quill, part of Globex Holdings (NYSE: GLBX), makes pens."), "Part of a listed company (GLBX)");
  assert.equal(label("We've raised over $250 million from investors."), "Says it raised $250M");
  assert.equal(label("Backed by a $40M Series C led by Example Ventures."), "Series C, $40M");
  assert.equal(label("We're profitable and bootstrapped."), "Pays its own way, no outside investors named");
  assert.equal(label("We've raised $38.5MM so far."), "Says it raised $38.5M");
  assert.equal(label("A scale-up with $96M raised from investors."), "Says it raised $96M");
  assert.equal(label("Globex is backed by leading investors including Example Ventures and Sample Capital."), "Names its investors");
  assert.equal(label("Python APIs backed by Postgres and Redis."), undefined);
  assert.equal(label("Experience at a Series B startup is a plus."), undefined);
  assert.equal(label("Knowledge of Nasdaq rules."), undefined);
});

test("checks an offer depends on, not the recruiter's duties", () => {
  assert.deepEqual(findHireChecks("Offers are contingent on a background check and a drug test.").map((c) => c.kind), ["background", "drug"]);
  assert.deepEqual(findHireChecks("Coordinate background checks for candidates."), []);
  assert.deepEqual(findHireChecks("We will never ask you to pay for a background check."), []);
});

test("goals are read under their heading, with the period each belongs to", () => {
  const s = findSuccess("We build robots.\n\nWHAT SUCCESS LOOKS LIKE\nIn your first 30 days:\n- Meet the team\n- Ship a small fix\nIn your first 6 months, you will:\n- Own the pipeline\n\nWho you are\n- Curious");
  assert.equal(s?.heading, "What success looks like");
  assert.deepEqual(s?.goals, ["In your first 30 days: Meet the team", "In your first 30 days: Ship a small fix", "In your first 6 months: Own the pipeline"]);
  assert.equal(findSuccess("Benefits\n- Cover from the first month\n- 25 days off"), undefined);
  assert.equal(findSuccess("We measure success carefully.\nAbout you\n- Curious"), undefined);
});

test("the call sheet asks about stated goals, and who you would work for when nobody is named", () => {
  const ask = (descriptionText: string) => callQuestions(record({ descriptionText }), { needsSponsorship: false }).map((q) => q.question).join(" | ");
  const stated = ask("You will report to the Head of Data.\n\nHow we will measure success\n- Faster reports\n- Fewer errors");
  assert.match(stated, /goals in the posting/);
  assert.doesNotMatch(stated, /work on first|report to/);
});
