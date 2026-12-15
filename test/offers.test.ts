// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysUntil, firstYear, money, offerChecks, parseOffer, stageAfterOffer, yearly, type OfferRow } from "../src/core/offers.ts";
import { buildDigest, digestText } from "../src/core/digest.ts";
import type { PayBenchmark } from "../src/core/types.ts";
import { Store } from "../src/db/store.ts";
import { NOW, daysAgo, raw } from "./helpers.ts";

const form = (o: Record<string, string>) => new URLSearchParams(o);

test("offer amounts accept plain numbers, commas, dollars, k and m", () => {
  assert.equal(money("150000"), 150000);
  assert.equal(money("$150,000"), 150000);
  assert.equal(money("152.5k"), 152500);
  assert.equal(money("1.2M"), 1200000);
  assert.equal(money(""), 0);
  assert.equal(money("lots"), undefined);
  assert.equal(money("-5"), undefined);
  assert.equal(money("999m"), undefined);
});

test("the offer form is validated", () => {
  const o = parseOffer(form({ base: "150k", bonus: "15,000", equity: "40k", signOn: "20k", relocation: "", startDate: "2026-03-02", deadline: "2026-01-20", ptoDays: "20", notes: " Hybrid " }));
  assert.deepEqual(o, { base: 150000, bonus: 15000, equityPerYear: 40000, signOn: 20000, relocation: 0, ptoDays: 20, startDate: "2026-03-02", deadline: "2026-01-20", notes: "Hybrid" });
  assert.equal(firstYear(o as never), 225000);
  assert.equal(yearly(o as never), 205000);
  assert.equal(parseOffer(form({ base: "" })), "Enter the base salary.");
  assert.equal(parseOffer(form({ base: "100k", bonus: "some" })), "Bonus must be an amount such as 150000 or 150k.");
  assert.equal(parseOffer(form({ base: "100k", deadline: "soon" })), "The decision deadline must be a date.");
  assert.equal(parseOffer(form({ base: "100k", ptoDays: "2.5" })), "Paid days off must be a whole number of days.");
});

test("recording an offer moves a job to Offer but never past an outcome", () => {
  assert.equal(stageAfterOffer(undefined), "offer");
  assert.equal(stageAfterOffer("interviewing"), "offer");
  assert.equal(stageAfterOffer("offer"), undefined);
  assert.equal(stageAfterOffer("accepted"), undefined);
  assert.equal(stageAfterOffer("rejected"), undefined);
});

test("an offer is checked against the employer's similar certified filings", () => {
  const pay: PayBenchmark = { employer: "ACME", years: [2025], scope: "NY", n: 12, total: 40, p25: 120000, p50: 140000, p75: 160000, pw: 130000, level: "II", titles: [], verdict: "unstated" };
  const base = { bonus: 0, equityPerYear: 0, signOn: 0, relocation: 0, ptoDays: null, startDate: null, deadline: null, notes: "" };
  const low = offerChecks({ ...base, base: 110000 }, pay);
  assert.equal(low.length, 2);
  assert.match(low[0]!.text, /under the \$130k median prevailing wage/);
  assert.match(low[1]!.text, /below the middle half \(\$120k–\$160k\) of 12 similar certified filings \(NY\)/);
  assert.deepEqual(offerChecks({ ...base, base: 145000 }, pay).map((c) => c.text), ["Base is at or above the $140k median of 12 similar certified filings (NY)."]);
  assert.equal(offerChecks({ ...base, base: 170000 }, pay)[0]?.tone, "good");
  assert.deepEqual(offerChecks({ ...base, base: 1 }, null), []);
  assert.deepEqual(offerChecks({ ...base, base: 1 }, { ...pay, n: 0 }), []);
});

test("offers are stored per job and their deadlines and missing interview outcomes reach the digest", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1", title: "ML Engineer" }), raw({ externalId: "2", title: "Data Engineer" })] });
  const [a, b] = st.listJobs().sort((x, y) => x.id - y.id);
  const o = { base: 150000, bonus: 0, equityPerYear: 0, signOn: 0, relocation: 0, ptoDays: null, startDate: null, deadline: "2026-06-18", notes: "" };
  st.saveOffer(a!.id, o);
  st.saveOffer(b!.id, { ...o, base: 170000, deadline: "2026-07-30" });
  st.saveOffer(a!.id, { ...o, bonus: 30000 });
  assert.equal(st.offer(a!.id)?.bonus, 30000, "saving again updates");
  st.setStage(a!.id, "offer");
  st.setStage(b!.id, "offer");
  const offers: OfferRow[] = st.offers();
  assert.deepEqual(offers.map((x) => [x.title, x.stage]), [["ML Engineer", "offer"], ["Data Engineer", "offer"]], "best usual year first (180k over 170k)");
  const iv = st.addInterview(a!.id, { at: "2026-06-12T10:00", minutes: 45, kind: "final", withWhom: "", location: "", notes: "" });
  assert.deepEqual(st.interviewsAwaiting("2026-06-01T00:00", "2026-06-15T09:00").map((i) => i.id), [iv]);
  st.setInterviewOutcome(a!.id, iv, "passed");
  assert.deepEqual(st.interviewsAwaiting("2026-06-01T00:00", "2026-06-15T09:00"), []);
  st.setInterviewOutcome(a!.id, iv, null);
  const d = buildDigest(
    { open: [], tracked: [], followUps: [], histories: [], alertScore: 70, staleDays: 21, interviews: [], weeklyGoal: 0, offers, awaiting: st.interviewsAwaiting("2026-06-01T00:00", "2026-06-15T09:00"), today: "2026-06-15" },
    daysAgo(1),
    NOW,
  );
  assert.deepEqual(d.offerDeadlines.map((x) => x.title), ["ML Engineer"], "only deadlines within a week");
  assert.match(digestText(d), /Offer deadlines \(1\)\n {2}2026-06-18 {2}ML Engineer — /);
  assert.match(digestText(d), /Interview outcomes to record \(1\)/);
  assert.equal(daysUntil("2026-06-18", "2026-06-15"), 3);
  assert.equal(st.removeOffer(a!.id), true);
  assert.equal(st.offer(a!.id), undefined);
  st.close();
});
