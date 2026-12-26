// Reading a posting's own words: places, visa lines, pay and years, plus one line per role.

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDigest } from "../src/core/digest.ts";
import { parseSalaryText, payWords } from "../src/core/enrich.ts";
import { inferMinYears } from "../src/core/years.ts";
import { countriesOf, inferCountry } from "../src/core/places.ts";
import { alsoIn, onePerRole, otherPlaces, sameRoles } from "../src/core/roles.ts";
import type { JobRecord } from "../src/core/types.ts";
import { detectVisa } from "../src/core/visa.ts";
import { parseGreenhouse } from "../src/sources/ats.ts";
import { daysAgo, NOW, record } from "./helpers.ts";

test("a place names its country, and any US place in a list counts as the US", () => {
  const cases: [string, "US" | "other" | "unknown"][] = [
    ["Remote (US/Canada)", "US"], ["Remote (US); Remote (Canada)", "US"], ["Remote, AMER", "US"], ["Norwalk, CT", "US"], ["Atlanta, Georgia", "US"],
    ["東京", "other"], ["Toronto, Ontario", "other"], ["Malmö", "other"], ["Kaunas", "other"], ["Porto", "other"],
    ["Hybrid", "unknown"], ["", "unknown"], ["Remote", "unknown"],
  ];
  for (const [text, want] of cases) assert.equal(inferCountry(text), want, text);
  assert.deepEqual(countriesOf("Berlin, Germany; Austin, TX").sort(), ["Germany", "United States"]);
});

test("a Greenhouse location that only says how the work is done is replaced by the job's places", () => {
  const job = (over: object) => parseGreenhouse({ jobs: [{ id: 1, title: "Data Engineer", absolute_url: "https://example.com/1", content: "", ...over }] }, { kind: "greenhouse", token: "globex", company: "Globex" } as never)[0]!;
  const listed = job({ location: { name: "Hybrid" }, metadata: [{ name: "Job Posting Location", value: ["Austin, TX", "Denver, CO"] }], offices: [{ name: "AMER" }] });
  assert.equal(listed.locationText, "Austin, TX; Denver, CO");
  assert.equal(listed.workplace, "hybrid");
  assert.equal(job({ location: { name: "In-Office" }, metadata: [{ name: "Location type", value: "In-Office" }], offices: [{ name: "Lisbon" }] }).locationText, "Lisbon");
  assert.equal(job({ location: { name: "Hybrid" } }).locationText, "Hybrid");
  const named = job({ location: { name: "Boston, MA" }, offices: [{ name: "HQ" }] });
  assert.equal(named.locationText, "Boston, MA");
  assert.equal(named.workplace, undefined);
});

test("visa lines count for what they say, not for the words in them", () => {
  const status = (text: string, country?: "US" | "other") => detectVisa(text, country).status;
  assert.equal(status("Candidates must be able to receive controlled technology without sponsorship for an export license."), "unknown");
  assert.equal(status("Work authorization that does not require company sponsorship now or in the future."), "no_sponsorship");
  assert.equal(status("Sorry, no sponsorship is currently available."), "no_sponsorship");
  assert.equal(status("This role does not include employment sponsorship."), "no_sponsorship");

  assert.equal(status("- Active U.S. Government TS/SCI clearance."), "clearance_required");
  assert.equal(status("Candidates have active Top Secret / Sensitive Compartmented Information (TS/SCI) security clearance."), "clearance_required");
  assert.equal(status("Candidates with an active Secret clearance are strongly encouraged to apply."), "unknown");
  assert.equal(status("No security clearance is required."), "unknown");
  assert.equal(status("Requirements\n- Five years of Python\nNice to have:\n- Active Secret security clearance"), "unknown");
  assert.equal(status("An active Secret clearance is a plus.\nYou must possess an active clearance to start."), "clearance_required", "a later line still counts");

  assert.equal(status("What you need\n- U.S. citizenship and a driving licence"), "citizenship_required");
  assert.equal(status("This position requires U.S. person status."), "citizenship_required");

  assert.equal(status("Benefits\n- Health cover\n- Visa sponsorship\n- Lunch"), "sponsors");
  assert.equal(status("We offer visa sponsorship and will help you relocate."), "sponsors");
  assert.equal(status("We can consider H-1B transfers."), "sponsors");
  assert.equal(status("Visa sponsorship: we do sponsor visas!"), "sponsors");
  assert.equal(status("Visa sponsorship is not available."), "no_sponsorship");
  const oneCountry = "We can sponsor visas to Germany; for any other country, you need the right to work.";
  assert.equal(status(oneCountry, "US"), "no_sponsorship");
  assert.equal(status(oneCountry, "other"), "sponsors");
});

test("pay is read in the currency and period the posting uses", () => {
  const pay = (text: string) => {
    const s = parseSalaryText(text);
    return s && [s.min, s.max, s.currency, s.interval];
  };
  assert.deepEqual(pay("The range is 108,750 USD – 214,500 USD."), [108_750, 214_500, "USD", "year"]);
  assert.deepEqual(pay("USD $167,143 - USD $200,572"), [167_143, 200_572, "USD", "year"]);
  assert.deepEqual(pay("€54,000-68,000 gross"), [54_000, 68_000, "EUR", "year"]);
  assert.deepEqual(pay("£140,000 – £200,000"), [140_000, 200_000, "GBP", "year"]);
  assert.deepEqual(pay("$175,800 — $241,800 CAD"), [175_800, 241_800, "CAD", "year"]);
  assert.deepEqual(pay("between $125,000 and $140,000"), [125_000, 140_000, "USD", "year"]);
  assert.deepEqual(pay("$250,000.00 per year to $265,000.00 per year"), [250_000, 265_000, "USD", "year"]);
  assert.deepEqual(pay("$135-155K"), [135_000, 155_000, "USD", "year"]);
  assert.deepEqual(pay("$55–60/hour"), [55, 60, "USD", "hour"]);
  assert.deepEqual(pay("$125,000 - $150,000 hourly equivalent"), [125_000, 150_000, "USD", "year"]);
  assert.deepEqual(pay("Canada: CAD 100,000 - CAD 120,000. United States: $150,000 - $180,000"), [150_000, 180_000, "USD", "year"], "US dollars first");
  assert.deepEqual(pay("Salary: 12-18 LPA"), [1_200_000, 1_800_000, "INR", "year"]);
  assert.deepEqual(pay("Compensation: Approximately ₹50 LPA CTC"), [5_000_000, 5_000_000, "INR", "year"]);
  assert.deepEqual(pay("Base Salary: $300,000"), [300_000, 300_000, "USD", "year"], "exactly that, not at least that");
  assert.deepEqual(pay("The base salary for this role starts at $240,000."), [240_000, undefined, "USD", "year"]);
  assert.deepEqual(pay("Salary: EUR 150K + equity"), [150_000, 150_000, "EUR", "year"], "equity on top is not more salary");
  assert.deepEqual(pay("Compensation will be paid at $51.75/HR + Bonus."), [51.75, 51.75, "USD", "hour"]);
  assert.deepEqual(pay("US: $174000 - $252000 (USD) + 15% bonus"), [174_000, 252_000, "USD", "year"]);
  assert.deepEqual(pay("Salary Range - $120,000 - $140,000 (CAD)"), [120_000, 140_000, "CAD", "year"]);
  assert.deepEqual(pay("- Compensation will be $45/hour"), [45, 45, "USD", "hour"]);
  assert.deepEqual(pay("The base salary range is $143,00 to $210,000."), [143_000, 210_000, "USD", "year"], "a dropped zero");
  assert.deepEqual(pay("$188,000 to $275,00"), [188_000, 275_000, "USD", "year"]);
  assert.equal(pay("Lunch is 15,00 - 20,00 EUR"), undefined, "two short figures are not thousands");
  assert.deepEqual(pay("The base salary range for this role is $220,000+"), [220_000, undefined, "USD", "year"]);
  assert.deepEqual(pay("Compensation\n\nUSD 250K+ (+ equity)"), [250_000, undefined, "USD", "year"]);
  assert.equal(pay("The base salary range starts at $220,000 for some"), undefined, "no plus sign, no figure");
  assert.deepEqual(pay("Compensation will be paid in the range of up to $46.25/HR + Bonus."), [undefined, 46.25, "USD", "hour"]);
  assert.equal(pay("Paid interviews. A $500 stipend, and rates of $5 per hour of compute"), undefined);
  assert.equal(pay("We raised $100 million to $200 million"), undefined);
  assert.equal(pay("We grew from 100 to 250 people in 2024"), undefined);
  assert.equal(pay("Revenue of $20-50M"), undefined);
});

test("pay is worded as a range, a lowest, a highest or an exact figure", () => {
  const words = (text: string) => payWords(parseSalaryText(text));
  assert.equal(words("$140,000 - $170,000"), "$140,000 to $170,000");
  assert.equal(words("Compensation: USD 250K+"), "from $250,000");
  assert.equal(words("Base Salary: £80,000"), "GBP 80,000");
  assert.equal(words("Compensation will be up to $46.25/HR + Bonus."), "up to $46.25 per hour");
  assert.equal(payWords(undefined), "");
});

test("years asked for are read in the ways postings write them", () => {
  const cases: [string, number | undefined][] = [
    ["- 5+ years in a hands-on data role", 5], ["- 5 to 8 years as a software engineer", 5], ["Years of Experience: 12+ years", 12],
    ["At least five years of progressive professional experience", 5], ["5 or more years of experience", 5],
    ["Experience: 0–2 years", 0], ["You have less than two years of engineering experience.", 0],
    ["- 8+ years of experience in backend work\n- 2+ years managing engineers", 8],
    ["We started over 20 years ago in Austin", undefined], ["- 5 years of employment earns a sabbatical", undefined], ["For 25 years, building bridges", undefined],
  ];
  for (const [text, want] of cases) assert.equal(inferMinYears(text), want, text);
});

const TEXT = ["You will build the pipelines that feed our models every day.", "You will work with the platform team on tooling and tests.", "We ask for solid Python and some years of production work."];
const role = (id: number, locationText: string, over: Partial<JobRecord> = {}) =>
  record({}, { id, dedupeKey: `k${id}`, title: "Data Engineer", company: "Globex", locationText, description: TEXT.join("\n"), firstSeen: daysAgo(0.1), score: { total: 80 - id, blocked: false, parts: [], flags: [] }, ...over });

test("a role posted once per city is one line that names the other places", () => {
  const jobs = [
    role(1, "Austin, TX"), role(2, "Denver, CO"), role(3, "Boston, MA"),
    role(4, "Reno, NV", { description: "Another team altogether, with a posting text of its own." }),
    role(5, "Miami, FL", { title: "Data Engineer (Payments)", description: [...TEXT.slice(0, 2), "This one is about payments and card networks."].join("\n") }),
    role(6, "Tulsa, OK", { company: "Initech" }),
    role(7, "Provo, UT", { visa: { status: "no_sponsorship", evidence: [], everify: false } }),
  ];
  const roles = sameRoles(jobs);
  assert.deepEqual(roles.get(1)!.map((j) => j.id), [1, 2, 3]);
  assert.deepEqual(onePerRole(jobs, roles).map((j) => j.id), [1, 4, 5, 6, 7]);
  assert.deepEqual(otherPlaces(jobs[1]!, jobs).map((j) => j.id), [1, 3]);
  assert.equal(alsoIn([jobs[1]!, jobs[2]!]), "also in Denver, CO and 1 more place");
  assert.equal(alsoIn([]), "");
  // A posting that lists several places counts each once, and never cuts a name in half.
  assert.equal(alsoIn([role(8, "Europe; Denver, CO; United Kingdom"), role(9, "Reno, NV; Europe")], "Denver, CO; Austin, TX"), "also in Europe and 2 more places");
});

test("the digest counts a role once, and skips one you already keep in another city", () => {
  const input = { tracked: [], followUps: [], histories: [], alertScore: 60, staleDays: 21, interviews: [], weeklyGoal: 0, offers: [], awaiting: [], today: "2026-06-15" };
  const d = buildDigest({ ...input, open: [role(1, "Austin, TX"), role(2, "Denver, CO")] }, daysAgo(1), NOW);
  assert.deepEqual(d.newMatches.map((j) => j.id), [1]);
  assert.equal(d.newAlsoIn.get(1), "also in Denver, CO");
  const kept = buildDigest({ ...input, open: [role(1, "Austin, TX"), role(2, "Denver, CO", { stage: "saved" })] }, daysAgo(1), NOW);
  assert.deepEqual(kept.newMatches, []);
  const passed = buildDigest({ ...input, open: [role(1, "Austin, TX"), role(2, "Denver, CO", { stage: "dismissed" })] }, daysAgo(1), NOW);
  assert.deepEqual(passed.newMatches.map((j) => j.id), [1]);
});
