import assert from "node:assert/strict";
import { test } from "node:test";
import { plainMatcher, readPlain, widerSearches, withoutFilter } from "../src/core/plainsearch.ts";
import { daysAgo, NOW, record } from "./helpers.ts";

const hits = (q: string, ...args: Parameters<typeof record>) => plainMatcher(readPlain(q), NOW)(record(...args));

test("plain words become filters, and the rest stays as words", () => {
  const q = readPlain("Remote ML engineer jobs over $150k this week, not senior or staff, in Germany");
  assert.equal(q.remote, true);
  assert.equal(q.minPay, 150_000);
  assert.equal(q.maxAgeDays, 7);
  assert.deepEqual(q.not, ["senior", "staff"]);
  assert.deepEqual(q.countries, ["Germany"]);
  assert.deepEqual(q.words, ["ML", "engineer"]);
  assert.equal(q.read[0], "“ML engineer” in the title, company or place");
});

test("ordinary searches are left alone and say nothing extra", () => {
  for (const text of ["", "machine learning", "Globex", "data engineers"]) assert.deepEqual(readPlain(text).read, [], text);
  assert.equal(readPlain("401k").minPay, undefined);
  assert.equal(readPlain("join us").countries.length, 0);
  assert.deepEqual(readPlain("in the US").countries, ["United States"]);
  assert.deepEqual(readPlain("New Mexico").countries, []);
  assert.equal(readPlain("remote sensing").remote, undefined);
});

test("the ways people write pay, age, level, fit and exclusions", () => {
  assert.deepEqual(["150k+", "remote,150k", "at least 150,000", "$150,000", "pay 150000"].map((t) => readPlain(t).minPay), Array(5).fill(150_000));
  assert.deepEqual(["today", "last 24 hours", "past 3 days", "within 2 weeks", "last month"].map((t) => readPlain(t).maxAgeDays), [1, 1, 3, 14, 30]);
  assert.equal(readPlain("entry level data").level, "entry");
  assert.equal(readPlain("fit over 60").minFit, 60);
  assert.deepEqual(readPlain('-manager not "machine learning"').not.sort(), ["machine learning", "manager"]);
  assert.equal(readPlain("not remote").onsite, true);
  assert.equal(readPlain("not remote").remote, undefined);
});

test("jobs are kept only when every part holds", () => {
  assert.ok(hits("ml engineer"));
  assert.ok(hits("acme new york"));
  assert.ok(!hits("go"), "a short word must stand alone");
  assert.ok(!hits("remote"));
  assert.ok(hits("remote", { locationText: "Remote, US" }));
  assert.ok(!hits("not senior", { title: "Sr. Machine Learning Engineer" }));
  assert.ok(!hits("over 150k"), "a minimum needs stated pay");
  assert.ok(hits("over 150k", {}, { salary: { min: 140_000, max: 180_000, currency: "USD", interval: "year", origin: "text" } }));
  assert.ok(!hits("this week", { postedAt: daysAgo(9) }));
  assert.ok(hits('"ship models"'));
  assert.ok(!hits('"distributed systems"'));
  assert.ok(hits("in Germany", { locationText: "Berlin" }));
});

test("a company's own name is never read as a filter when asked for as one", () => {
  const q = readPlain('company:"Remote Visa Group", data');
  assert.deepEqual([q.companies, q.words, q.remote, q.sponsor], [["Remote Visa Group"], ["data"], undefined, undefined]);
  assert.ok(hits('company:"ACME" ml'));
  assert.ok(!hits("company:globex"));
});

test("one filter can be taken out without touching the others", () => {
  assert.equal(withoutFilter("ml engineer, remote, this week", "remote"), "ml engineer, this week");
  assert.equal(withoutFilter("remote", "remote"), "");
  assert.equal(withoutFilter("data, sponsors visas", "sponsor"), "data");
  for (const [text, key] of [["remote, this week, pay stated", "age"], ["pay stated, data", "payStated"]] as const) assert.ok(!readPlain(withoutFilter(text, key)).taken.some((t) => t.key === key));
});

test("places are known by the names people use, and any of several will do", () => {
  const at = (q: string, locationText: string, title = "ML Engineer") => hits(q, { locationText, title });
  assert.ok(at("nyc", "Brooklyn, NY") && at("new york", "NYC office") && !at("nyc", "Boston, MA"));
  assert.ok(at("bay area", "Palo Alto, CA") && !at("bay area", "Los Angeles, CA"));
  assert.ok(at("texas", "Austin, US") && at("TX", "US, TX, Remote") && at("jobs in texas", "Dallas, United States") && !at("texas", "Boston, MA"));
  assert.ok(!at("california", "Toronto, CA"), "CA is Canada here");
  assert.ok(at("seattle or boston", "Boston, MA") && !at("seattle or boston", "Chicago, IL"));
  assert.ok(at("austin, texas", "Austin, US") && !at("austin texas", "Dallas, TX"), "a town with its state is the town");
  assert.ok(at("texas engineer", "Boston, MA", "Engineer, Texas Accounts"), "the words still count in a title");
  assert.deepEqual(readPlain("Kansas City").places.map((p) => p.name), ["Kansas City"]);
  for (const text of ["go", "in ca", "la vista", "washington"]) assert.equal(readPlain(text).places.length, 0, text);
  assert.equal(readPlain("london").elsewhere, true);
  assert.equal(readPlain("boston").elsewhere, false);
});

test("a state's code after its town belongs to the town, whatever follows", () => {
  for (const [q, words, place] of [
    ["seattle wa python", ["python"], "Seattle"],
    ["boston ma data engineer", ["data", "engineer"], "Boston"],
    ["seattle ar engineer", ["ar", "engineer"], "Seattle"],
    ["portland or data", ["data"], "Portland"],
  ] as const) {
    const r = readPlain(q);
    assert.deepEqual([r.words, r.places.map((p) => p.name)], [words, [place]], q);
  }
});

test("remote or a place takes either, and remote in a place needs both", () => {
  const at = (q: string, locationText: string) => hits(q, { locationText });
  assert.ok(at("remote or new york", "New York, NY") && at("remote or in new york", "Remote, US") && !at("remote or new york", "Boston, MA"));
  assert.ok(!at("remote, new york", "New York, NY"));
  assert.ok(at("germany or new york", "New York, NY") && at("germany or new york", "Berlin"));
  assert.equal(readPlain("remote or new york").read[0], "remote or in New York");
});

test("words joined by or need one side", () => {
  const titled = (q: string, title: string) => hits(q, { title });
  assert.ok(titled("backend or data engineer", "Backend Developer") && titled("backend or data engineer", "Data Engineer") && !titled("backend or data engineer", "Designer"));
  assert.ok(titled("designers", "Product Designer"), "a plural finds one");
  assert.deepEqual(readPlain("engineer or scientist at globex").words, ["globex"]);
  assert.deepEqual(readPlain("senior or staff data engineer").either, [[["senior", "data", "engineer"], ["staff", "data", "engineer"]]]);
});

test("what a job must not be", () => {
  assert.ok(!hits("not globex", { company: "Globex Labs" }) && hits("not globex", { company: "Initech" }));
  assert.ok(!hits("not in india", { locationText: "Bengaluru, India" }) && hits("not in india", { locationText: "New York; Bengaluru, India" }));
  assert.ok(!hits("not in seattle or boston", { locationText: "Boston, MA" }));
  assert.ok(!hits("no internships", { title: "Data Intern" }) && !hits("not contract or part time", { title: "Engineer (Contract)" }));
  assert.ok(!hits("full time", { title: "Engineer (Part-Time)" }) && hits("full time"));
  assert.deepEqual(readPlain("smart contract engineer").kinds, []);
  assert.deepEqual(readPlain("contract manager").words, ["contract", "manager"]);
  const clearance = record({ descriptionText: "An active Secret clearance is required." });
  assert.ok(!plainMatcher(readPlain("no clearance"), NOW)(clearance) && plainMatcher(readPlain("data"), NOW)(record({ title: "Data Engineer" })));
  const phd = { descriptionText: "Requirements\nPhD in computer science required." };
  assert.ok(!hits("no phd required", phd) && !hits("no degree", phd) && hits("no degree"));
});

test("years, pay ceilings and ranges, and other everyday ways to ask", () => {
  assert.deepEqual(["under 3 years experience", "less than 2 years", "0-2 years", "up to 4 yrs", "no experience", "at least 5 years"].map((t) => readPlain(t).maxYears), [2, 1, 2, 4, 0, undefined]);
  assert.ok(hits("up to 3 years", {}, { minYears: 3 }) && !hits("up to 3 years", {}, { minYears: 5 }));
  const pay = (t: string) => [readPlain(t).minPay, readPlain(t).maxPay, readPlain(t).words.length];
  assert.deepEqual(["160k or more", "$100k-150k", "100k to 150k", "$100,000 - $150,000", "under 150k", "150k or less", "paid over 200000"].map(pay), [[160_000, undefined, 0], [100_000, undefined, 0], [100_000, undefined, 0], [100_000, undefined, 0], [undefined, 150_000, 0], [undefined, 150_000, 0], [200_000, undefined, 0]]);
  assert.ok(readPlain("h1b sponsorship").sponsor && readPlain("opt friendly").sponsor && readPlain("stem opt").everify && readPlain("closing soon").closing);
  assert.equal(readPlain("less than 3 days old").maxAgeDays, 3);
  assert.equal(readPlain("posted 2 days ago").maxAgeDays, 2);
  assert.ok(readPlain("work from home").remote && readPlain("in-person").onsite);
  assert.deepEqual(["remote us", "data engineer, us", "join us"].map((t) => readPlain(t).countries.length), [1, 1, 0]);
  assert.deepEqual(["dallas tx or austin tx", "boston ml", "portland, or"].map((t) => [readPlain(t).places.length, readPlain(t).words.join()]), [[2, ""], [1, "ml"], [1, ""]]);
  assert.ok(readPlain("chicago or remote").eitherPlace, "\"or\" after a town is not Oregon");
});

test("a question asked the way people talk keeps only what it says about the job", () => {
  const left = (t: string) => {
    const q = readPlain(t);
    return [q.words.join(" "), q.maxAgeDays, !!q.payStated];
  };
  for (const [text, ...want] of [
    ["what are the best jobs for me this week?", "", 7, false],
    ["show me the top 5 roles that match my resume", "", undefined, false],
    ["which jobs should i apply to today", "", 1, false],
    ["any good ML jobs?", "ML", undefined, false],
    ["can you find backend jobs that pay well", "backend", undefined, true],
    ["highest paying ML roles", "ML", undefined, true],
    ["is there anything new at Globex?", "Globex", 7, false],
    ["the most recent AI jobs", "AI", 7, false],
    ["new jobs since yesterday", "", 2, false],
    ["latest jobs posted in the last 3 days", "", 3, false],
    ["do you have anything at Initech", "Initech", undefined, false],
    ["strong matches", "", undefined, false],
  ] as const) assert.deepEqual(left(text), want, text);
  assert.ok(readPlain("jobs i can do from home").remote);
  // Names and job words that look like them.
  for (const text of ["Best Buy", "best buy", "Good Harbor", "top secret", "New Harbor", "Match Group", "CAN bus", "Software Engineer I", "fitness", "new business"]) assert.deepEqual(left(text), [text, undefined, false], text);
});

test("a filter that finds nothing can look in the postings instead", () => {
  assert.deepEqual(widerSearches("llm engineer, remote"), [
    { words: "llm", text: '"llm" engineer, remote' },
    { words: "engineer", text: 'llm "engineer", remote' },
    { words: "llm engineer", text: '"llm" "engineer", remote' },
  ]);
  assert.deepEqual(widerSearches("remote"), []);
});
