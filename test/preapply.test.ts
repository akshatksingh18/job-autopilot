import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/db/store.ts";
import { preApplyChecks, referralAdvice, wasSent } from "../src/core/preapply.ts";
import type { JobRecord, ScoreResult } from "../src/core/types.ts";
import { NOW, daysAgo, raw } from "./helpers.ts";

function job(over: Partial<JobRecord> = {}): JobRecord {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "a", title: "ML Engineer" })] }, daysAgo(1));
  const stored = st.listJobs({ includeInactive: true })[0]!;
  st.close();
  return { ...stored, postedAt: daysAgo(2), ...over };
}

const score = (over: Partial<ScoreResult>): ScoreResult => ({ total: 50, parts: [], flags: [], blocked: false, ...over });

test("an ordinary fresh posting has nothing to report", () => {
  assert.deepEqual(preApplyChecks(job(), { now: NOW }), []);
});

test("the same job under another company name is a warning, and a stop once applied to there", () => {
  const copy = { company: "Globex Staffing", title: "AI Engineer" };
  assert.deepEqual(preApplyChecks(job(), { copies: [copy], now: NOW }).map((c) => [c.level, /through one of them only/.test(c.text)]), [["warn", true]]);
  const [sent] = preApplyChecks(job(), { copies: [{ ...copy, application: { stage: "applied", appliedAt: daysAgo(3) } }], now: NOW });
  assert.equal(sent!.level, "stop");
  assert.match(sent!.text, /same job at Globex Staffing on /);
  const [own] = preApplyChecks(job(), { copies: [{ company: job().company, title: "Engineer, AI" }], now: NOW });
  assert.match(own!.text, /^Another site lists nearly the same text as “Engineer, AI”/);
});

test("a sent application is the only thing reported, whatever happened to it", () => {
  const closed = job({ closedAt: daysAgo(1), repostCount: 2 });
  const got = preApplyChecks(closed, { application: { stage: "rejected", appliedAt: daysAgo(9) }, people: 3, now: NOW });
  assert.deepEqual(got.map((c) => c.level), ["stop"]);
  assert.match(got[0]!.text, new RegExp(`already applied to this job on ${daysAgo(9).slice(0, 10)}`));
  assert.equal(wasSent({ stage: "applying", appliedAt: null }), false);
  assert.equal(wasSent({ stage: "ghosted", appliedAt: null }), true);
});

test("blockers come first, then cautions, then things to do first", () => {
  const blocked = job({
    closedAt: daysAgo(1),
    postedAt: daysAgo(45),
    repostCount: 1,
    visa: { ...job().visa, status: "no_sponsorship", evidence: ["we do not sponsor visas"] },
    score: score({
      blocked: true,
      parts: [{ key: "cap", label: "Hard mismatch", points: -10, max: 0, detail: "Asks 8+ years: total capped at 45" }],
      flags: ["Asks 8+ years", "Avoid: crypto", "Mentions E-Verify"],
    }),
  });
  const got = preApplyChecks(blocked, {
    application: { stage: "dismissed", appliedAt: null },
    earlier: [{ stage: "applied", appliedAt: daysAgo(60) }],
    historyNotes: ["A history caution."],
    people: 2,
    now: NOW,
  });
  assert.deepEqual(got.map((c) => c.level), ["stop", "stop", "stop", "warn", "warn", "warn", "warn", "warn", "tip", "tip"]);
  const all = got.map((c) => c.text).join("\n");
  assert.match(all, /another posting/);
  assert.match(all, /we do not sponsor visas/);
  assert.match(all, /Hard mismatch: Asks 8\+ years/);
  assert.equal(all.match(/Asks 8\+ years/g)!.length, 1, "the cap's reason is not listed twice");
  assert.match(all, /Avoid: crypto/);
  assert.doesNotMatch(all, /E-Verify/);
  assert.match(all, /Posted 45 days ago/);
  assert.match(all, /know 2 people at/);
});

test("a referral already asked for is not suggested again", () => {
  const [tip, ...rest] = preApplyChecks(job(), { people: 1, now: NOW });
  assert.match(tip!.text, /before you apply/);
  assert.equal(rest.length, 0);
  assert.deepEqual(preApplyChecks(job(), { people: 1, asked: true, now: NOW }), []);
});

test("people you know are asked before applying, and the advice follows the application", () => {
  assert.match(referralAdvice(undefined, false), /^Ask one person before you apply/);
  assert.match(referralAdvice({ stage: "applying", appliedAt: null }, false), /^Ask one person before you apply/);
  assert.match(referralAdvice({ stage: "saved", appliedAt: null }, true), /Give it a few days/);
  assert.match(referralAdvice({ stage: "applied", appliedAt: daysAgo(1) }, false), /can still add a referral/);
  assert.doesNotMatch(referralAdvice({ stage: "applied", appliedAt: daysAgo(1) }, true), /worth asking/);
  assert.match(referralAdvice({ stage: "rejected", appliedAt: daysAgo(30) }, false), /another role/);
});

test("export rules that leave out a visa holder are a warning for someone who needs a visa", () => {
  const listed = job({ description: "Applicant must be a (i) U.S. citizen or national, (ii) refugee, or be eligible to obtain the required authorizations." });
  assert.deepEqual(preApplyChecks(listed, { now: NOW }), []);
  const [check, ...more] = preApplyChecks(listed, { needsSponsorship: true, now: NOW });
  assert.match(check!.text, /^Export rules: .*government licence.*“Applicant must be a \(i\) U\.S\. citizen/);
  assert.deepEqual(more, []);
  const vague = job({ description: "This position requires access to source code subject to U.S. export control laws." });
  assert.deepEqual(preApplyChecks(vague, { now: NOW }), []);
  const [asked] = preApplyChecks(vague, { needsSponsorship: true, now: NOW });
  assert.equal(asked!.level, "tip");
  assert.match(asked!.text, /some nationalities may need/);
});

test("an employer that places people elsewhere is worth a question, for someone who needs a visa", () => {
  const places = { year: 2026, n: 10, placed: 8 };
  assert.deepEqual(preApplyChecks(job(), { places, now: NOW }), []);
  const got = preApplyChecks(job(), { places, needsSponsorship: true, now: NOW });
  assert.match(got[0]!.text, /FY2026 \(8 of 10\) send people to work at another company/);
  const agency = preApplyChecks(job({ description: "Our client is seeking an engineer." }), { places, needsSponsorship: true, now: NOW });
  assert.equal(agency.length, 1);
  assert.match(agency[0]!.text, /may be a staffing agency.*sign your visa papers/);
});

test("a feed's ad whose text names another employer is worth a check", () => {
  const ad = (over: object) => preApplyChecks(job({ source: "jobfound", company: "Umbrella Fitness", ...over }), { now: NOW }).map((c) => c.text).join("\n");
  assert.match(ad({ description: "Globex Advisors is hiring a Software Engineer to build services." }), /^Listed under Umbrella Fitness, but the text says Globex Advisors is hiring/);
  // The employer itself, its initials, a plain sentence, and a team named on the employer's own board.
  for (const description of ["Umbrella is hiring an engineer.", "UF is seeking an engineer.", "This role is looking for an owner. The team is hiring."]) assert.equal(ad({ description }), "", description);
  assert.equal(ad({ source: "ashby", description: "Hive is hiring a backend engineer." }), "");
});
