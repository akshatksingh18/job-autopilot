import { test } from "node:test";
import assert from "node:assert/strict";
import { findOnCall, findShifts, findTravel } from "../src/core/conditions.ts";
import { findExcludedStates, residencyShortfall } from "../src/core/residency.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { matches, rejectReason, withDefaults } from "../src/core/search.ts";
import { scoreJob } from "../src/core/score.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const travel = (text: string) => {
  const t = findTravel(text);
  return t ? (t.amount === "percent" ? t.percent : t.amount) : undefined;
};

test("the share of travel a posting states, taking the highest", () => {
  assert.equal(travel("Willingness to travel up to 25% to customer sites."), 25);
  assert.equal(travel("Travel: 10%"), 10);
  assert.equal(travel("Travel requirements: approximately 20-30%"), 30);
  assert.equal(travel("This role involves 50% travel."), 50);
  assert.equal(travel("You will spend up to 40% of your time traveling."), 40);
  assert.equal(travel("Expect occasional travel. Some weeks require you to travel up to 15%."), 15);
  assert.equal(travel("Occasional travel to our offsites."), "occasional");
  assert.equal(travel("No travel is required."), "none");
  for (const [text, percent] of [
    ["Travel up to ~30%", 30],
    ["Travel as needed (up to 40%) to oversee sites.", 40],
    ["Estimated travel at 25% to partners.", 25],
    ["25-50% variable travel to sites.", 50],
    ["Travel is anticipated at 40% for testing.", 40],
    ["Travel between 25% and 50% is required.", 50],
    ["Travel expected to be 25-50%", 50],
    ["Travel: [40–60%] to factories.", 60],
    ["A minimum travel expectation of 50%.", 50],
    ["Travel to customers 20 - 30% of the time", 30],
    ["Up to 60% of travel required on rotation.", 60],
  ] as const) assert.equal(travel(text), percent, text);
});

test("paid travel, travel businesses and other percentages are not travel you do", () => {
  assert.equal(travel("We cover 100% travel to the yearly offsite."), undefined);
  assert.equal(travel("100% travel reimbursement for offsites."), undefined);
  assert.equal(travel("Our travel platform grew 40% last year."), undefined);
  assert.equal(travel("Prior experience in AI or travel is not required."), undefined);
  assert.equal(travel("Travel benefits and a 401k with a 4% match."), undefined);
  assert.equal(travel("We are a travel company. 100% remote."), undefined);
  assert.equal(findTravel("Intro.\n- Ability to travel 30% of the time\n- Python")?.quote, "Ability to travel 30% of the time");
});

test("on-call and shift duties, skipping denials and paging products", () => {
  assert.ok(findOnCall("You will join the on-call rotation."));
  assert.ok(findOnCall("Participate in a 24/7 on-call schedule."));
  assert.equal(findOnCall("There is no on-call rotation."), undefined);
  assert.equal(findOnCall("Our platform runs on-call rotations for thousands of companies."), undefined);
  assert.equal(findOnCall("You will build incident tooling."), undefined);
  assert.ok(findShifts("This position requires working night and weekend shifts."));
  assert.ok(findShifts("Must be available for weekend work."));
  assert.equal(findShifts("We don't work weekends."), undefined);
  assert.equal(findShifts("We do not believe in the sustainability of overnight shifts."), undefined);
  assert.equal(findShifts("We shift work to the client side."), undefined);
});

test("states a posting will not hire in", () => {
  const states = (text: string) => findExcludedStates(text)?.states.join(" ");
  assert.equal(states("We are unable to hire in California, New York, or Colorado at this time."), "CA NY CO");
  assert.equal(states("This role is not open to residents of TX."), "TX");
  assert.equal(states("We cannot consider applicants residing in the following states: WA, OR"), "WA OR");
  assert.equal(states("We can’t currently employ people who live in Hawaii and Alaska."), "HI AK");
  assert.equal(states("We are not able to hire in Canada."), undefined);
  assert.equal(states("We do not accept applications from recruiters."), undefined);
  assert.equal(states("We are not hiring in San Francisco."), undefined);
});

const home = (location: string, locations: string[] = []) => ({ ...PROFILE, locations, contact: { location } });
const job = (text: string) => record({ locationText: "Remote, US", descriptionText: `Python and PyTorch. ${text}` });

test("a remote job that will not hire in your state is capped and raised", () => {
  const j = job("We are unable to hire in Texas.");
  assert.equal(residencyShortfall(j, home("Austin, TX")), "Remote not open to TX");
  assert.equal(residencyShortfall(j, home("Boston, MA")), undefined);
  assert.equal(residencyShortfall(j, home("Austin, TX", ["New York"])), undefined);
  const score = scoreJob(j, home("Austin, TX"), NOW);
  assert.equal(score.mismatch, "Remote not open to TX");
  assert.ok(score.total <= 45);
  const checks = preApplyChecks({ ...j, score }, { now: NOW }).filter((c) => c.text.includes("not open to TX"));
  assert.equal(checks.length, 1);
});

test("saved searches can limit travel and hide on-call or shift work", () => {
  const heavy = job("Travel up to 50%.");
  const some = job("Occasional travel.");
  const paged = job("Join our on-call rotation.");
  assert.equal(rejectReason(heavy, withDefaults({ maxTravel: 25 }), NOW), "travel");
  assert.equal(matches(heavy, withDefaults({ maxTravel: 50 }), NOW), true);
  assert.equal(matches(some, withDefaults({ maxTravel: 10 }), NOW), true);
  assert.equal(rejectReason(some, withDefaults({ maxTravel: 0 }), NOW), "travel");
  assert.equal(matches(job("Python."), withDefaults({ maxTravel: 0, hideOnCall: true }), NOW), true);
  assert.equal(rejectReason(paged, withDefaults({ hideOnCall: true }), NOW), "on call or shifts");
});

test("heavy travel and shift work are tips before applying", () => {
  const texts = (t: string) => preApplyChecks(job(t), { now: NOW }).map((c) => c.text).join("\n");
  assert.match(texts("Travel up to 40%."), /travel up to 40%/);
  assert.doesNotMatch(texts("Travel up to 10%."), /travel up to/);
  assert.match(texts("Rotating shifts apply; expect weekend shifts."), /shift work/);
});
