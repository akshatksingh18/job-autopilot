import assert from "node:assert/strict";
import { test } from "node:test";
import { countryCounts, visaRoute } from "../src/core/countries.ts";
import { countriesOf } from "../src/core/places.ts";
import { excerpt } from "../src/core/excerpt.ts";
import { findAnything } from "../src/core/find.ts";
import { fitReasons, fitWord } from "../src/core/fitwords.ts";
import { passNote, passReasonOf, passTallies } from "../src/core/passreasons.ts";
import { setupSteps } from "../src/core/setup.ts";
import { goalStreak, streakText } from "../src/core/streak.ts";
import { parseAside, remaining, setAside, todayQueue, type TodayItem } from "../src/core/todayqueue.ts";
import { answerRate, whatToChange } from "../src/core/whattochange.ts";
import type { Insights } from "../src/core/insights.ts";
import type { SkillGaps } from "../src/core/skillgaps.ts";
import { needYou, nextStep, type AppRow } from "../src/web/applications.ts";
import type { Digest } from "../src/core/digest.ts";
import type { JobRecord } from "../src/core/types.ts";

const digest = (d: Partial<Digest>): Digest =>
  ({
    since: "2026-01-01T00:00:00.000Z", newMatches: [], newAlsoIn: new Map(), followUpsDue: [], quiet: [], stale: [], closing: [], toApply: [], changed: [], closedTracked: [],
    interviewsSoon: [], overlapping: new Map(), awaitingOutcome: [], offerDeadlines: [], racing: 0, boards: [], week: { applied: 0, goal: 0 }, ...d,
  }) as unknown as Digest;
const job = (over: Partial<JobRecord>): JobRecord =>
  ({ id: 1, title: "Data Scientist", company: "Globex", locationText: "Austin, TX", visa: { status: "unknown", evidence: [] }, score: { total: 80, blocked: false, parts: [], flags: [] }, stage: null, closedAt: null, duplicateOf: null, ...over }) as JobRecord;

test("today is one queue: most urgent first, one entry per job", () => {
  const d = digest({
    newMatches: [job({ id: 1 }), job({ id: 2, title: "Analyst" })],
    newAlsoIn: new Map([[1, "also in Austin, TX"]]),
    interviewsSoon: [{ id: 7, jobId: 1, title: "Data Scientist", company: "Globex", at: "2026-03-02T10:00", kind: "screen", minutes: 30, withWhom: null }] as never,
  });
  const q = todayQueue(d, { today: "2026-03-01" });
  assert.deepEqual(q.map((i) => [i.jobId, i.tag]), [[1, "Interview tomorrow"], [2, "New job"]]);
  assert.deepEqual([q[1]!.look?.id, q[1]!.done.label], [q[1]!.jobId, "Leave it in Jobs"]);
  assert.equal(q[0]!.go.href, "/job/1#prep");
  assert.equal(q[0]!.also?.href, "/practice?job=1");
});

test("entries set aside come back in three days, or stay gone when done", () => {
  const items = ["a", "b"].map((key) => ({ key }) as TodayItem);
  let aside = setAside({}, "a", "later", "2026-03-01");
  aside = setAside(aside, "b", "done", "2026-03-01");
  const keys = (day: string) => remaining(items, aside, day).map((i) => i.key);
  assert.deepEqual(keys("2026-03-01"), []);
  assert.deepEqual(keys("2026-03-03"), []);
  assert.deepEqual(keys("2026-03-04"), ["a"]);
  assert.deepEqual(parseAside("not json"), {});
  assert.deepEqual(parseAside('{"a":"done","b":4}'), { a: "done" });
});

test("the weekly goal streak counts full weeks, and this week once it is met", () => {
  assert.deepEqual(goalStreak([2, 10, 11, 3, 10, 10, 10], 10), { current: 2, best: 3 });
  assert.deepEqual(goalStreak([10, 10, 0], 10), { current: 2, best: 2 });
  assert.deepEqual(goalStreak([5], 0), { current: 0, best: 0 });
  assert.equal(streakText({ current: 2, best: 3 }), "2 weeks in a row at your goal. Your best is 3.");
  assert.equal(streakText({ current: 0, best: 0 }), "");
});

test("a fit reads as a word and reasons, with what speaks against it kept", () => {
  const parts = [
    { key: "title", label: "Title", points: 25, max: 25, detail: "matches data scientist" },
    { key: "skills", label: "Skills", points: 5, max: 35, detail: "1 of 9 skills" },
    { key: "location", label: "Location", points: 6, max: 10, detail: "hybrid" },
  ];
  const j = job({ visa: { status: "no_sponsorship", evidence: [] } as never, score: { total: 72, blocked: false, parts, flags: ["Contract"] } as never });
  assert.equal(fitWord(j.score), "Good fit");
  assert.equal(fitWord({ ...j.score!, blocked: true }), "Something rules this out");
  const r = fitReasons(j, { needsSponsorship: true, knows: 1 });
  assert.deepEqual(r.filter((x) => x.ok).map((x) => x.text), ["Title: matches data scientist", "You know someone there"]);
  assert.equal(r.filter((x) => !x.ok).length, 3);
  assert.ok(!r.some((x) => x.text.startsWith("Location")));
  const half = (points: number) => fitReasons(job({ score: { total: 60, blocked: false, parts: [{ ...parts[1]!, points }], flags: [] } as never }), { needsSponsorship: false });
  assert.deepEqual([half(20), half(16)].map((x) => x.map((y) => y.ok)), [[true], [false]], "a middling skills match is still said");
  const level = { key: "seniority", label: "Level", points: 2, max: 10, detail: "Level not stated in title; asks 5+ years" };
  const once = fitReasons(job({ score: { total: 60, blocked: false, parts: [level], flags: ["Asks 5+ years", "Contract"] } as never }), { needsSponsorship: false });
  assert.deepEqual(once.map((x) => x.text), ["Contract", "Level not stated in title; asks 5+ years"], "the years are said once");
});

test("pass reasons are read back from the timeline and add up to advice", () => {
  assert.equal(passReasonOf(passNote("Pay")), "Pay");
  assert.equal(passReasonOf("Not for me: something else"), undefined);
  assert.equal(passReasonOf(null), undefined);
  const t = passTallies(["Pay", "Location", "Pay", "Pay"]);
  assert.deepEqual(t.map((x) => [x.reason, x.count, !!x.advice]), [["Pay", 3, true], ["Location", 1, false]]);
});

test("locations are filed by country, without mistaking US places for others", () => {
  assert.deepEqual(countriesOf("Berlin, Germany"), ["Germany"]);
  assert.deepEqual(countriesOf("São Paulo"), ["Brazil"]);
  assert.deepEqual(countriesOf("Albuquerque, New Mexico"), ["United States"]);
  assert.deepEqual(countriesOf("Paris, TX"), ["United States"]);
  assert.deepEqual(countriesOf("Toronto, CA"), ["Canada"]);
  assert.deepEqual(countriesOf("New York or London, United Kingdom"), ["United States", "United Kingdom"]);
  assert.deepEqual(countriesOf("London; New York; Toronto"), ["United States", "United Kingdom", "Canada"]);
  assert.deepEqual(countriesOf("Remote - US; Paris, TX"), ["United States"]);
  assert.deepEqual(countriesOf(""), []);
  assert.deepEqual(countryCounts([{ locationText: "Dublin" }, { locationText: "Galway" }, { locationText: "Tokyo" }]), [{ name: "Ireland", count: 2 }, { name: "Japan", count: 1 }]);
  assert.match(visaRoute("Germany")!.text, /Blue Card/);
  assert.equal(visaRoute("United States"), undefined);
});

test("find looks through pages, companies, people and jobs", () => {
  const hits = findAnything("glo", {
    jobs: () => [job({ id: 3 }), job({ id: 4, title: "Global Analyst", company: "Initech" }), job({ id: 5, duplicateOf: 3 })],
    pages: [{ label: "Progress", href: "/insights" }],
    people: [{ name: "Gloria Rivera", company: "Initech", title: "Engineer" }],
    stageLabel: String,
  });
  assert.deepEqual(hits.map((h) => `${h.kind}:${h.label}`), ["Company:Globex", "Person:Gloria Rivera", "Job:Global Analyst", "Job:Data Scientist"]);
  const pages = [{ label: "Hidden companies", href: "/searches#hidden", also: "hide mute" }, { label: "Light or dark", href: "/profile#appearance", also: "mode theme" }];
  const found = (q: string) => findAnything(q, { jobs: () => [job({ id: 3 })], pages, people: [], stageLabel: String }).map((h) => h.label);
  assert.deepEqual(found("hide a company"), ["Hidden companies"], "everyday words lead to the part of a page");
  assert.deepEqual(found("dark mode"), ["Light or dark"]);
  assert.deepEqual(found("data scientist at globex"), ["Data Scientist"], "a title and a company together");
  assert.deepEqual(found("how to"), []);
  assert.deepEqual(findAnything("  ", { jobs: () => assert.fail("not read"), pages: [], people: [], stageLabel: String }), []);
});

test("setup steps ask for sponsor data only when it matters, and a long text is cut at a sentence", () => {
  const f = { titles: 1, resume: false, sources: 0, needsSponsorship: false, sponsorData: false, people: false, answers: 0, contact: false, alerts: false };
  assert.equal(setupSteps(f).length, 7);
  assert.equal(setupSteps({ ...f, needsSponsorship: true }).length, 8);
  assert.equal(setupSteps(f).find((s) => !s.done)!.href, "/materials#resume");
  assert.equal(setupSteps({ ...f, resume: true, sources: 1, people: true }).find((s) => !s.done)!.href, "/profile#contact");
  assert.equal(excerpt("First sentence here. Second one is longer than the rest.", 30), "First sentence here.");
  assert.equal(excerpt("short", 30), "short");
});

test("what to change needs clear evidence, and the answer rate enough applications", () => {
  const seg = (label: string, applied: number, responded: number) => ({ label, applied, responded, interviewed: 0 });
  const d = (applied: number, answered: number, byTiming: ReturnType<typeof seg>[]) =>
    ({ funnel: [{ key: "applied", label: "Applied", count: applied }, { key: "answered", label: "Heard back", count: answered }], byTiming, byScore: [], byResumeVersion: [] }) as unknown as Insights;
  const gaps = { read: 12, gaps: [{ skill: "Terraform", jobs: 9, must: 4, examples: [] }] } as unknown as SkillGaps;
  const tips = whatToChange(d(30, 10, [seg("within 2 days", 12, 7), seg("8–30 days", 18, 3)]), gaps);
  assert.match(tips[0]!.text, /^Apply sooner\. .*7 of 12\.$/);
  assert.match(tips[1]!.text, /^Terraform is asked for by 9 of the 12 jobs/);
  assert.deepEqual(whatToChange(d(9, 2, [seg("within 2 days", 4, 2), seg("8–30 days", 5, 0)]), { read: 0, gaps: [] }), []);
  assert.equal(whatToChange(d(9, 2, []), { read: 0, gaps: [] }, ["Most rejections came after a screen."])[0]!.text, "Most rejections came after a screen.");
  const gap = (term: string, resume: string | null, jobs: number) => ({ term, resume, jobs, examples: [] });
  const unsaid = whatToChange(d(9, 2, []), { read: 0, gaps: [] }, [], { checked: 20, gaps: [gap("Kafka", null, 9), gap("Rust", null, 2), gap("Kubernetes", "k8s", 12)] });
  assert.deepEqual(unsaid.map((t) => t.text), ["Your resume never says Kafka (asked for by 9), going by the 20 open jobs that suit you best. Add it if it is true of you."]);
  assert.equal(answerRate(d(30, 10, [])), "About 1 in 3 applications gets an answer");
  assert.match(answerRate(d(3, 1, [])), /too few/);
});

test("each application says where it stands and whose turn it is", () => {
  const row = (stage: string, over: Partial<AppRow> = {}): AppRow => ({ job: job({ id: 9, stage: stage as never }), appliedAt: null, updatedAt: "2026-03-01T10:00:00.000Z", nextActionAt: null, ...over });
  const step = (r: AppRow, racing = false) => nextStep(r, "2026-03-10T09:00", racing);
  assert.equal(step(row("saved")).go?.label, "Apply");
  assert.equal(step(row("offer", { deadline: "2026-03-14" }), true).go?.label, "Compare or ask for time");
  assert.match(step(row("offer", { deadline: "2026-03-14" })).line, /in 4 days/);
  assert.equal(step(row("applied", { nextActionAt: "2026-03-12" })).go, undefined);
  assert.match(step(row("applied", { nextActionAt: "2026-03-12" })).line, /^Next check-in in 2 days$/);
  assert.equal(step(row("applied", { nextActionAt: "2026-03-10", draft: "Hello" })).draft, "Hello");
  assert.equal(step(row("applied", { nextActionAt: "2026-02-01", draft: "Hello", silent: true })).end, true, "an old check-in date does not ask for one more");
  const quiet = step(row("applied", { appliedAt: "2026-03-01T10:00:00.000Z", quiet: { kind: "first", quietDays: 9 }, draft: "Hello" }));
  assert.match(quiet.line, /^Applied 9 days ago, time to check in$/);
  assert.equal(quiet.draft, "Hello");
  assert.match(step(row("screening", { quiet: { kind: "status", quietDays: 8 } })).line, /no news for 8 days, time to check in$/);
  assert.equal(step(row("applied", { quiet: { kind: "close", quietDays: 9 } })).end, true, "after two check-ins there is nothing left to send");
  assert.match(step(row("applied", { silent: true })).line, /likely no answer/);
  assert.equal(needYou([row("applied"), row("applied", { silent: true }), row("rejected", { silent: true })], false, "2026-03-10T09:00").length, 1);
  const interview = { at: "2026-03-10T09:30", minutes: 30, kind: "screen", jobId: 9 } as never;
  assert.equal(step(row("interviewing", { interview })).go?.label, "Prepare");
  assert.equal(step(row("interviewing", { undated: true })).go?.label, "Add the date");
  assert.equal(step(row("interviewing")).go, undefined, "the last round was recorded, so it is their turn");
  assert.equal(step(row("interviewing", { interview: { at: "2026-03-10T08:30", minutes: 30, kind: "screen", jobId: 9 } as never })).go?.label, "Record how it went", "it ended a moment ago");
});
