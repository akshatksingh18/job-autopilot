import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationAsks } from "../src/core/asks.ts";
import { findShifts, findTravel } from "../src/core/conditions.ts";
import { inferWorkplace } from "../src/core/enrich.ts";
import { plainMatcher, readPlain } from "../src/core/plainsearch.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { findDegree, findOfficeDays } from "../src/core/requirements.ts";
import { statedWorkplace } from "../src/core/workplace.ts";
import { parseAshby } from "../src/sources/ats.ts";
import { parseHnHeader, parseHnThread, rolesInBody } from "../src/sources/feeds.ts";
import { officeNote, workplaceFact } from "../src/web/views.ts";
import { html } from "../src/web/html.ts";
import { record } from "./helpers.ts";

const show = (part: Parameters<typeof html>[1]): string => html`${part}`.value;

test("Ashby's workplace type outranks its remote flag, which is also set on hybrid jobs", () => {
  const read = (over: object) => parseAshby({ jobs: [{ id: "a", title: "ML Engineer", jobUrl: "https://example.com/a", ...over }] }, { ats: "ashby", token: "acme" })[0]!.workplace;
  assert.equal(read({ workplaceType: "Hybrid", isRemote: true }), "hybrid");
  assert.equal(read({ workplaceType: "OnSite", isRemote: true }), "onsite");
  assert.equal(read({ workplaceType: "Remote", isRemote: false }), "remote");
  assert.equal(read({ isRemote: true }), "remote");
  assert.equal(read({ workplaceType: null, isRemote: false }), undefined);
});

test("the posting's words say where the work happens when the source does not", () => {
  const says = (text: string) => statedWorkplace(text)?.workplace;
  for (const text of ["#LI-Hybrid", "This is a hybrid role based in Austin.", "Location: Bristol (Hybrid)", "We follow a hybrid work model.", "Be in our office 3 days a week."]) assert.equal(says(text), "hybrid", text);
  for (const text of ["#LI-Onsite", "This role is in person in Austin.", "We're an in-office company.", "In our office five days a week."]) assert.equal(says(text), "onsite", text);
  for (const text of ["#LI-REMOTE", "This is a full-time remote role.", "Location: Remote within the United States", "This is a fully remote position."]) assert.equal(says(text), "remote", text);
  for (const text of [
    "Deploy to cloud or hybrid environments.",
    "The role is hybrid cloud focused.",
    "This is a hybrid technical and commercial role.",
    "Work with our remote colleagues.",
    "Lead the on-site team during visits.",
    "#LI-Remote #LI-Hybrid",
    "Location: Remote. Fully remote work is not available for this team.",
    "",
  ]) assert.equal(says(text), undefined, text);
  assert.equal(statedWorkplace("Join us.\nThis is a hybrid role based in Austin. Apply now.")?.quote, "This is a hybrid role based in Austin.");
});

test("the source's field comes first, then the place, then the words; remote or hybrid counts as remote", () => {
  const at = (workplace: "remote" | undefined, locationText: string, descriptionText = "") => inferWorkplace({ workplace, locationText, title: "", descriptionText });
  assert.deepEqual(at("remote", "Austin", "#LI-Hybrid"), { remote: true, workplace: "remote" });
  assert.deepEqual(at(undefined, "Remote (US)", "#LI-Hybrid"), { remote: true, workplace: "remote" });
  assert.deepEqual(at(undefined, "Austin, TX", "#LI-Hybrid"), { remote: false, workplace: "hybrid" });
  assert.equal(at(undefined, "REMOTE or HYBRID").workplace, "remote");
  assert.equal(at(undefined, "REMOTE, HYBRID, and ONSITE (US)").workplace, "remote");
  assert.equal(at(undefined, "ONSITE (in person, not remote)").workplace, "onsite");
  assert.equal(at(undefined, "Austin; Hybrid").workplace, "hybrid");
  assert.equal(at(undefined, "Distributed").workplace, "remote");
  const titled = (title: string) => inferWorkplace({ workplace: undefined, locationText: "Austin, TX", title }).workplace;
  assert.equal(titled("Engineer (Remote)"), "remote");
  for (const t of ["Engineer, Distributed Systems", "Remote Sensing Scientist"]) assert.equal(titled(t), undefined, t);
});

test("more ways of stating office days are read, and visits, interviews and perks are not", () => {
  const days = (text: string) => findOfficeDays(text)?.days;
  const cases: [string, number | undefined][] = [
    ["A 5-day in-office role.", 5],
    ["4 days onsite/week", 4],
    ["We ask for 2 days in office.", 2],
    ["3-4 days onsite.", 3],
    ["A four-day in-office schedule.", 4],
    ["Expect 3 in-office days per week.", 3],
    ["In the office three or more days per week.", 3],
    ["Acme | In-office 4 days | $150k", 4],
    ["A one-day onsite with the team.", undefined],
    ["The process ends with a 2 days onsite interview.", undefined],
    ["Office lunch (5 days per week).", undefined],
    ["Meals on in-office days.", undefined],
    ["Day 1 onboarding in our office.", undefined],
  ];
  for (const [text, want] of cases) assert.equal(days(text), want, text);
});

test("Hacker News headers give the role, place and way of working", () => {
  const read = (line: string) => Object.values(parseHnHeader(line));
  assert.deepEqual(read("Globex | Tokyo, Japan | Senior Infrastructure Engineer | Full-time | HYBRID | https://example.com/jobs/engineer"), ["Globex", "Senior Infrastructure Engineer", "Tokyo, Japan; HYBRID"]);
  assert.deepEqual(read("Globex (https://example.com) | Software Engineers (Backend) | San Francisco | ONSITE | $160k"), ["Globex", "Software Engineers (Backend)", "San Francisco; ONSITE"]);
  assert.deepEqual(read("Initech | example.com | Multiple Roles | London (UK)"), ["Initech", "Multiple roles", "London (UK)"]);
  assert.deepEqual(read("Full Stack Engineer | Initech | NYC Onsite | $200k"), ["Initech", "Full Stack Engineer", "NYC Onsite"]);
  assert.deepEqual(read("Initech | REMOTE (Canada) | U.S. citizens | Full-time"), ["Initech", "", "REMOTE (Canada)"]);
  assert.deepEqual(read("Initech | https://example.ai | Remote"), ["Initech", "", "Remote"]);
  for (const name of ["Initech YC'25", "Initech, YC W24", "*Initech Is Hiring: AI Engineers & Designers*", "Backed by Umbrella Capital, Initech is the operations platform"]) assert.equal(read(`${name} | Remote`)[0], "Initech", name);
  assert.equal(read("Initech | Two roles: Data Engineer + ML Engineer | Remote")[1], "Data Engineer + ML Engineer");
  assert.equal(read("Initech | 4 roles - Cloud, Backend Engineer | Remote")[1], "Cloud, Backend Engineer");
});

test("a Hacker News post that names no role in its header takes the ones it lists", () => {
  assert.equal(rolesInBody(["Open roles:", "- Senior Product Engineer (Incidents) - remote", "- Support Engineer: https://example.com", "- We love engineers."]), "Senior Product Engineer, Support Engineer");
  assert.equal(rolesInBody(["We are hiring a Senior Platform Engineer. In this role you ship."]), "Senior Platform Engineer");
  assert.equal(rolesInBody(["We build things."]), "");
  const jobs = parseHnThread({
    children: [
      { id: 1, text: "Initech | Remote<p>- Data Scientist<p>- ML Engineer" },
      { id: 2, text: "SEEKING WORK | Remote | Python" },
      { id: 3, text: "Globex | Berlin<p>Mail us." },
      { id: 4, text: "Forward Deployed Engineer | Agents<p>Remote: Yes<p>Willing to relocate: No<p>Résumé/CV: Ask" },
    ],
  });
  assert.deepEqual(jobs.map((j) => j.title), ["Data Scientist, ML Engineer", "Role not named"]);
});

test("roles in a Hacker News post are read from numbered, linked, inline and plain wording", () => {
  assert.equal(rolesInBody(["*1. AI Engineer:* build agents", "*2. Data Engineer:* build pipelines"]), "AI Engineer, Data Engineer");
  assert.equal(rolesInBody(["Staff SWE, Platform (NYC) https://example.com/1", "Senior Engineer - Core: https://example.com/2"]), "Staff SWE, Platform, Senior Engineer");
  assert.equal(rolesInBody(["We're hiring across: Growth Marketing Manager, Forward Deployed Engineer"]), "Growth Marketing Manager, Forward Deployed Engineer");
  assert.equal(rolesInBody(["We have the following openings * Security Engineer * Product Engineer"]), "Security Engineer, Product Engineer");
  assert.equal(rolesInBody(["We are looking for a founding software engineer to join us."]), "Founding software engineer");
  assert.equal(rolesInBody(["We talk to engineers every day: https://example.com", "Looking for a new way to work?"]), "");
});

test("travel, shifts, degrees and wording asks are read as people write them", () => {
  assert.equal(findTravel("Occasional travel to client sites, up to 25%")?.percent, 25);
  assert.equal(findTravel("Occasional travel to client sites.")?.amount, "occasional");
  assert.equal(findShifts("Work occasional evenings or weekends."), undefined);
  assert.equal(findShifts("Join an on-call rotation with weekend work."), undefined);
  assert.ok(findShifts("Rotating shifts, with extra cover as needed."));
  assert.equal(findDegree("BS in Statistics or demonstrated equivalency of experience and education required.")?.orExperience, true);
  assert.deepEqual(applicationAsks({ description: "For a disability accommodation, email us with “Accommodation” in the subject line." }).filter((a) => a.kind === "wording"), []);
});

test("hybrid is a filter word, alone or beside remote", () => {
  const hybrid = record({ workplace: "hybrid" });
  const remote = record({ workplace: "remote" });
  const keep = (q: string) => [hybrid, remote].map((j) => plainMatcher(readPlain(q))(j));
  assert.deepEqual(keep("hybrid"), [true, false]);
  assert.deepEqual(keep("remote or hybrid"), [true, true]);
  assert.deepEqual(keep("remote"), [false, true]);
  assert.equal(readPlain("hybrid cloud").hybrid, undefined);
});

test("rows and the job page say how the work is done, and a remote label the posting disputes is raised", () => {
  const hybrid = record({ workplace: "hybrid", descriptionText: "This is a hybrid role." });
  assert.match(show(officeNote(hybrid)), />Hybrid</);
  assert.equal(show(officeNote(record({ locationText: "Remote (US)" }))), "");
  assert.match(show(workplaceFact(hybrid)), /<dd>Hybrid<div class="muted small">“This is a hybrid role\.”/);
  const disputed = record({ workplace: "remote", descriptionText: "You will be in our office 3 days a week." });
  assert.match(show(workplaceFact(disputed)), /<dd>Remote, but the posting reads as hybrid/);
  const warned = (j: typeof disputed) => preApplyChecks(j).some((c) => c.level === "warn" && c.text.startsWith("Listed as remote, but the posting reads as hybrid"));
  assert.ok(warned(disputed));
  // How a company works in general does not dispute one job's label.
  assert.ok(!warned(record({ workplace: "remote", descriptionText: "Benefits include a flexible hybrid work model." })));
  assert.ok(!warned(record({ workplace: "remote", descriptionText: "This is a fully remote position." })));
});

test("on-site, hybrid and remote are read in the ways job posts put them", () => {
  const says = (t: string) => statedWorkplace(t)?.workplace;
  assert.equal(says("This role is based onsite in our Austin office."), "onsite");
  assert.equal(says("In this salaried, 100% on-site position, you will run diagnostics."), "onsite");
  assert.equal(says("Globex is hiring a full-time, in-office clerk."), "onsite");
  assert.equal(says("This hybrid role is based in our Boston office."), "hybrid");
  assert.equal(says("This role can be based remotely in Canada."), "remote");
  assert.equal(says("Benefits\n- 100% remote"), "remote");
  assert.equal(says("This hybrid role combines sales and research."), undefined);
  assert.equal(says("Tell us if this role can be remote for you."), undefined);
  assert.equal(says("Manage remote teams and on-site vendors."), undefined);
});
