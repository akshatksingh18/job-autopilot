// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStatedPay, payAdvice, rangeText } from "../src/core/salary.ts";
import { counterPlan, parseOffer, type OfferInput } from "../src/core/offers.ts";
import { Store } from "../src/db/store.ts";
import type { PayBenchmark, Salary } from "../src/core/types.ts";
import { raw } from "./helpers.ts";

const job = (salary: Salary | null, country: "US" | "other" | "unknown" = "US") => ({ salary, country });
const posted = (min: number, max: number, extra: Partial<Salary> = {}): Salary => ({ min, max, interval: "year", origin: "text", ...extra });
const filed = (over: Partial<PayBenchmark> = {}): PayBenchmark => ({
  employer: "GLOBEX", years: [2026], scope: "all states", n: 12, total: 40,
  p25: 130_000, p50: 150_000, p75: 170_000, pw: 120_000, level: "II", titles: ["Software Engineer"], verdict: "unstated", ...over,
});

test("a posted range suggests its upper half, ahead of the filings", () => {
  const a = payAdvice(job(posted(120_000, 160_000)), filed(), 100_000);
  assert.deepEqual(a.range, { low: 140_000, high: 160_000 });
  assert.match(a.basis[0]!, /posted \$120,000–\$160,000/);
  assert.deepEqual(a.cautions, []);
  assert.match(a.say, /\$140,000–\$160,000 in base salary/);
  assert.match(payAdvice(job(posted(100_000, 120_000)), filed(), undefined).cautions[0]!, /above the posted top/);
});

test("hourly pay is annualised", () => {
  const a = payAdvice(job(posted(50, 60, { interval: "hour" })), undefined);
  assert.deepEqual(a.range, { low: 114_000, high: 125_000 });
  assert.match(a.basis[0]!, /2,080 hours/);
});

test("without a posted range the employer's filings give the figure, if there are enough", () => {
  assert.deepEqual(payAdvice(job(null), filed()).range, { low: 150_000, high: 170_000 });
  assert.equal(payAdvice(job(null), filed({ n: 2 })).range, null);
  const none = payAdvice(job(null), null);
  assert.equal(none.range, null);
  assert.equal(none.say, "What base salary range is budgeted for this role?");
});

test("the profile minimum is a floor, and says so when the figures stop short of it", () => {
  const a = payAdvice(job(posted(90_000, 110_000)), undefined, 130_000);
  assert.deepEqual(a.range, { low: 130_000, high: 130_000 });
  assert.match(a.cautions[0]!, /under your \$130,000 minimum/);
  assert.match(a.say, /around \$130,000/);
  assert.deepEqual(payAdvice(job(posted(100_000, 160_000)), undefined, 140_000).range, { low: 140_000, high: 160_000 });
  assert.match(payAdvice(job(null), undefined, 130_000).cautions[0]!, /Ask for their range first/);
});

test("a figure under the filings' prevailing wage is called out", () => {
  const a = payAdvice(job(posted(90_000, 110_000)), filed({ pw: 125_000 }));
  assert.ok(a.cautions.some((c) => c.includes("prevailing wage")));
});

test("another currency is judged on its own range only", () => {
  const a = payAdvice(job(posted(60_000, 80_000, { currency: "EUR" }), "other"), filed(), 130_000);
  assert.deepEqual(a.range, { low: 70_000, high: 80_000 });
  assert.match(a.say, /EUR 70,000–EUR 80,000/);
  assert.equal(payAdvice(job(null, "other"), filed(), 130_000).range, null);
});

test("the figure you told them is read as one amount or a range", () => {
  assert.deepEqual(parseStatedPay("150k"), { low: 150_000, high: null });
  assert.deepEqual(parseStatedPay("$150,000 - $165,000"), { low: 150_000, high: 165_000 });
  assert.deepEqual(parseStatedPay("150-165k"), { low: 150_000, high: 165_000 });
  assert.deepEqual(parseStatedPay("150k to 150k"), { low: 150_000, high: null });
  for (const bad of ["", "lots", "165k-150k", "75", "1-2-3"]) assert.equal(typeof parseStatedPay(bad), "string", bad);
  assert.equal(rangeText(150_000, null), "$150,000");
});

test("an offer under what you told them counts as a reason to ask for more", () => {
  const offer = parseOffer(new URLSearchParams({ base: "140k" })) as OfferInput;
  const plan = counterPlan(offer, undefined, [], { low: 150_000 });
  assert.equal(plan.ask, 150_000);
  assert.match(plan.anchors[0]!.label, /what you told them/);
  assert.equal(counterPlan(offer, undefined, [], { low: 140_000 }).ask, null);
});

test("the figure is kept per job, replaced and removed", () => {
  const store = new Store(":memory:");
  store.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1" })] });
  const id = store.listJobs({ stages: ["new"] })[0]!.id;
  assert.equal(store.statedPay(id), undefined);
  store.saveStatedPay(id, { low: 150_000, high: 165_000 });
  store.saveStatedPay(id, { low: 155_000, high: null });
  assert.equal(store.statedPay(id)!.low, 155_000);
  assert.equal(store.statedPay(id)!.high, null);
  assert.equal(store.removeStatedPay(id), true);
  assert.equal(store.removeStatedPay(id), false);
  store.close();
});
