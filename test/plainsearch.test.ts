import assert from "node:assert/strict";
import { test } from "node:test";
import { plainMatcher, readPlain, withoutFilter } from "../src/core/plainsearch.ts";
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
  for (const text of ["", "machine learning", "Globex", "New York", "Chicago data"]) assert.deepEqual(readPlain(text).read, [], text);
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
