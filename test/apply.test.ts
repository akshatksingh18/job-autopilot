import { test } from "node:test";
import assert from "node:assert/strict";
import "../extension/classify.js";
import { fillAnswers, jobRefFromUrl } from "../src/core/apply.ts";
import { cleanQuestions, openQuestions, pageKey } from "../src/core/formquestions.ts";
import { normalizeProfile } from "../src/config.ts";

interface Answer {
  question: string;
  answer: string;
}
const F = (globalThis as unknown as { JapFill: {
  classifyField(label: string, hints?: string): string | null;
  valueFor(key: string, pack: unknown): string | undefined;
  chooseOption(options: string[], value: string): number;
  chooseCountry(options: string[], value: string): number;
  chooseLocation(options: string[], value: string): number;
  locationQuery(value: string): string;
  matchAnswer(label: string, answers: Answer[]): Answer | undefined;
} }).JapFill;

const PACK = {
  contact: { firstName: "Sam", lastName: "Example", email: "sam@example.com", phone: "555-0100", linkedin: "https://www.linkedin.com/in/example" },
  workAuth: { needsSponsorship: true, authorizedToWork: true },
  answers: [
    { question: "Why do you want to work here?", answer: "Because of the mission.", from: "job" },
    { question: "What is your notice period?", answer: "Two weeks.", from: "bank" },
  ],
};

test("application page URLs map to the stored ATS job", () => {
  assert.deepEqual(jobRefFromUrl("https://job-boards.greenhouse.io/acme/jobs/4012345?gh_src=x"), { source: "greenhouse", externalId: "4012345" });
  assert.deepEqual(jobRefFromUrl("https://boards.greenhouse.io/embed/job_app?for=acme&token=777"), { source: "greenhouse", externalId: "777" });
  assert.deepEqual(jobRefFromUrl("https://careers.acme.com/open?gh_jid=55"), { source: "greenhouse", externalId: "55" });
  const id = "0b9e8d4c-1a2b-4c3d-8e9f-0123456789AB";
  assert.deepEqual(jobRefFromUrl(`https://jobs.lever.co/acme/${id}/apply`), { source: "lever", externalId: id.toLowerCase() });
  assert.deepEqual(jobRefFromUrl(`https://jobs.ashbyhq.com/acme/${id}/application`), { source: "ashby", externalId: id.toLowerCase() });
  assert.equal(jobRefFromUrl("https://example.com/jobs/1"), undefined);
  assert.equal(jobRefFromUrl("javascript:alert(1)"), undefined);
  assert.equal(jobRefFromUrl("not a url"), undefined);
});

test("fields are classified from labels and hints, and sensitive ones are skipped", () => {
  assert.equal(F.classifyField("First Name *"), "firstName");
  assert.equal(F.classifyField("Last name"), "lastName");
  assert.equal(F.classifyField("Preferred First Name"), "preferredName");
  assert.equal(F.classifyField("Full name"), "fullName");
  assert.equal(F.classifyField("Name", "name"), "fullName");
  assert.equal(F.classifyField("Email address"), "email");
  assert.equal(F.classifyField("Phone"), "phone");
  assert.equal(F.classifyField("LinkedIn Profile"), "linkedin");
  assert.equal(F.classifyField("", "given-name"), "firstName");
  assert.equal(F.classifyField("Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?"), "sponsorship");
  assert.equal(F.classifyField("Are you legally authorized to work in the United States?"), "authorized");
  for (const label of ["Gender", "Are you Hispanic/Latino?", "Veteran Status", "Disability Status", "Race", "I certify that the information is true", "Upload resume file"])
    assert.equal(F.classifyField(label), "skip", label);
  assert.equal(F.classifyField("Why do you want to work here?"), null);
});

test("values come from the profile and answers match loosely but not wildly", () => {
  assert.equal(F.valueFor("fullName", PACK), "Sam Example");
  assert.equal(F.valueFor("sponsorship", PACK), "Yes");
  assert.equal(F.valueFor("authorized", PACK), "Yes");
  assert.equal(F.valueFor("authorized", { ...PACK, workAuth: { needsSponsorship: false, authorizedToWork: null } }), undefined);
  assert.equal(F.valueFor("github", PACK), undefined);
  assert.equal(F.chooseOption(["Select...", "Yes", "No"], "Yes"), 1);
  assert.equal(F.chooseOption(["Select...", "No, I will not", "Yes, I will require sponsorship"], "Yes"), 2);
  assert.equal(F.chooseOption(["Yes", "Yes - later"], "Yes"), 0);
  assert.equal(F.chooseOption(["Maybe", "Perhaps"], "Yes"), -1);
  assert.equal(F.matchAnswer("Why do you want to work here? *", PACK.answers)?.answer, "Because of the mission.");
  assert.equal(F.matchAnswer("Why do you want to work at Acme?", PACK.answers)?.answer, "Because of the mission.");
  assert.equal(F.matchAnswer("What is your notice period", PACK.answers)?.answer, "Two weeks.");
  assert.equal(F.matchAnswer("Describe a project you are proud of", PACK.answers), undefined);
});

test("a location suggestion must be in the state the profile names", () => {
  const austins = ["Austin, Minnesota, United States", "Austin, Texas, United States"];
  assert.equal(F.chooseLocation(austins, "Austin, TX"), 1);
  assert.equal(F.chooseLocation(austins, "Austin, Texas, USA"), 1);
  assert.equal(F.chooseLocation(["Portland, Oregon, United States"], "Portland, ME"), -1, "a different state is worse than empty");
  assert.equal(F.chooseLocation(["Austin, United States"], "Austin, TX"), 0, "no state to compare");
  assert.equal(F.chooseLocation(["Washington, District of Columbia, United States"], "Washington, DC"), 0);
  assert.equal(F.chooseLocation(["Berlin, Germany"], "Berlin, Germany"), 0);
});

test("only reusable questions are kept from a form, and answered ones drop off the list", () => {
  const list = cleanQuestions([
    "How did you hear about us? *",
    "how did you hear about us",
    "Are you willing to relocate?",
    "First name",
    "Gender identity",
    "What are your salary expectations?",
    "Have you been convicted of a felony?",
    "Cover letter",
    "Why?",
    42,
  ]);
  assert.deepEqual(list.map((q) => q.question), ["How did you hear about us?", "Are you willing to relocate?"]);
  assert.deepEqual(cleanQuestions("nope"), []);
  const stored = list.map((q, i) => ({ ...q, pages: Array.from({ length: i + 1 }, (_, n) => ({ page: `p${n}`, company: null })), lastSeen: "2026-01-01T00:00:00Z", dismissed: false }));
  assert.deepEqual(openQuestions(stored, []).map((q) => q.question), ["Are you willing to relocate?", "How did you hear about us?"]);
  assert.deepEqual(openQuestions(stored, [{ question: "Are you willing to relocate", answer: "Yes" }]).map((q) => q.question), ["How did you hear about us?"]);
  assert.equal(openQuestions(stored, [{ question: "Are you willing to relocate", answer: " " }]).length, 2);
  assert.equal(pageKey("https://job-boards.greenhouse.io/acme/jobs/7?src=x"), "greenhouse:7");
  assert.equal(pageKey("https://careers.example.com/apply?token=abc"), "careers.example.com/apply");
  assert.equal(pageKey("javascript:alert(1)"), undefined);
});

test("only checked drafts resting on the user's own text are offered for filling", () => {
  const drafts = [
    { question: "Why us?", answer: "Mission.", basis: "answer bank" as const, evidence: "", ok: true, problems: [] },
    { question: "Salary?", answer: "$1", basis: "resume" as const, evidence: "", ok: false, problems: ["quote not found"] },
    { question: "Start date?", answer: "", basis: "needs your input" as const, evidence: "", ok: true, problems: [] },
  ];
  const out = fillAnswers([{ question: "Notice?", answer: "Two weeks" }, { question: "Empty?", answer: " " }], drafts);
  assert.deepEqual(out.map((a) => `${a.from}:${a.question}`), ["job:Why us?", "bank:Notice?"]);
});

test("contact details and work authorisation normalise safely", () => {
  const p = normalizeProfile({ authorizedToWork: "yes", contact: { firstName: "  Sam ", email: "", phone: 5, extra: "x" } });
  assert.equal(p.authorizedToWork, undefined);
  assert.deepEqual(p.contact, { firstName: "Sam" });
  assert.equal(normalizeProfile({ contact: { email: "" } }).contact, undefined);
  assert.equal(normalizeProfile({ authorizedToWork: false }).authorizedToWork, false);
});

test("country, education and current-role fields are read only from plain labels", () => {
  const kinds: [string, string][] = [
    ["Country *", "country"], ["Country of residence", "country"], ["Which country are you currently based in?", "country"],
    ["School", "school"], ["University name", "school"], ["Degree", "degree"], ["Highest level of education completed", "degree"],
    ["Discipline", "major"], ["Current company", "currentCompany"], ["Current job title", "currentTitle"],
    ["City and country", "location"],
  ];
  for (const [label, kind] of kinds) assert.equal(F.classifyField(label), kind, label);
  for (const label of ["Country of citizenship", "Which school of thought do you follow?", "Company name", "Title"]) assert.equal(F.classifyField(label), null, label);
  assert.equal(F.valueFor("school", { contact: { school: "Example University" } }), "Example University");
  assert.equal(F.valueFor("school", { contact: {} }), undefined);
});

test("country lists match other spellings of the US and names with a dialling code", () => {
  const list = ["Canada +1", "United States +1", "United States Minor Outlying Islands +1", "United States Virgin Islands +1-340"];
  assert.equal(F.chooseCountry(list, "United States"), 1);
  assert.equal(F.chooseCountry(list, "USA"), 1);
  assert.equal(F.chooseCountry(["India", "United States of America"], "US"), 1);
  assert.equal(F.chooseCountry(["Indiana", "India +91"], "India"), 1);
  assert.equal(F.chooseCountry(list, "France"), -1);
});

test("location dropdowns: search by city, then pick the suggestion that matches the rest", () => {
  const opts = ["Austin, Texas, United States", "Austintown, Ohio, United States", "Austin, Minnesota, United States"];
  assert.equal(F.locationQuery("Austin, TX"), "Austin");
  assert.equal(F.chooseLocation(opts, "Austin, TX"), 0, "the first suggestion for the city");
  assert.equal(F.chooseLocation(opts, "Austin, Minnesota"), 2, "the one naming the state");
  assert.equal(F.chooseLocation(opts, "Austintown"), 1);
  assert.equal(F.chooseLocation(opts, "Boston, MA"), -1, "no suggestion for the city");
  assert.equal(F.chooseLocation(opts, ""), -1);
  // Sponsorship dropdowns with several "Yes, <visa>" options are left for the person.
  assert.equal(F.chooseOption(["No", "Yes, EU Blue Card", "Yes, but not one of the visas listed here"], "Yes"), -1);
  assert.equal(F.chooseOption(["No", "Yes, EU Blue Card"], "No"), 0);
});
