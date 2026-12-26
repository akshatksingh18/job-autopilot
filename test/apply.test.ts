import { test } from "node:test";
import assert from "node:assert/strict";
import "../extension/classify.js";
import { fillAnswers, fillContact, heardFrom, jobRefFromUrl, workAuth } from "../src/core/apply.ts";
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
  chooseSource(options: string[], value: string): number;
  chooseYears(options: string[], value: string): number;
  fitsInput(type: string, value: string): boolean;
  fieldTrouble(want: string, have: string, state?: { invalid?: boolean }): string | undefined;
  answerFor(label: string, hints: string, pack: unknown, type?: string): { value?: string; skip?: boolean };
  pickerFor(kind: string | null): (options: string[], value: string) => number;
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

test("a permission question is answered by what it asks, or left alone", () => {
  const asks = (label: string, workAuth: object = PACK.workAuth, country = "United States") => F.answerFor(label, "", { ...PACK, contact: { country }, workAuth }).value;
  const without = ["Can you work for any US employer without sponsorship?", "Are you legally authorized to work in the U.S. without visa sponsorship, now or in the future?", "I am authorized to work in the US and do not require sponsorship",
    "We are unable to sponsor visas for this role. Are you authorized to work in the US without sponsorship?"];
  for (const label of without) {
    assert.equal(asks(label), "No", label);
    assert.equal(asks(label, { needsSponsorship: false, authorizedToWork: true }), "Yes", label);
    assert.equal(asks(label, { needsSponsorship: false, authorizedToWork: null }), undefined, label);
  }
  for (const label of ["Do you now or will you in the future require sponsorship to work here?", "If hired, will you need sponsorship?", "Do you require sponsorship to work without restriction?", 'Will you require Initech to commence ("sponsor") an immigration case in order to employ you?',
    "Are you legally eligible for employment in the United States?", "Are you authorised to work in the country in which this role is located? (Initech sponsors some roles, so apply if you require sponsorship.)"])
    assert.equal(asks(label), "Yes", label);
  for (const label of ["What is the basis of your current work authorization and when does it expire?", "If you require sponsorship, please explain", "Do you understand that we do not sponsor visas?", "Have you ever been sponsored for an H-1B?",
    "Are you authorized to work in the US? If yes, will you need sponsorship?", "Are you eligible to work in a government facility?"])
    assert.equal(asks(label), undefined, label);
  // Another country than the user's own, and a saved answer to the opposite question.
  assert.equal(asks("Are you authorized to work in Canada?"), undefined);
  assert.equal(asks("Are you authorized to work in Canada?", PACK.workAuth, "Canada"), "Yes");
  const saved = { contact: {}, workAuth: null, answers: [{ question: "Are you authorized to work in the United States?", answer: "Yes" }] };
  assert.equal(F.answerFor("Are you authorized to work in the United States without sponsorship?", "", saved).value, undefined);
  assert.equal(F.answerFor("Are you authorized to work in the United States", "", saved).value, "Yes");
  // An option that says more than the profile knows is not picked.
  assert.equal(F.pickerFor("authorized")(["Yes, I am a US citizen", "No"], "Yes"), -1);
  assert.equal(F.pickerFor("authorized")(["Yes, without sponsorship", "No"], "Yes"), -1);
  assert.equal(F.pickerFor("unsponsored")(["Yes", "No, I am not authorized to work"], "No"), -1);
  assert.equal(F.pickerFor("sponsorship")(["No, I do not", "Yes, I will need sponsorship"], "Yes"), 1);
});

test("a job outside the user's countries leaves both permission questions open", () => {
  const p = normalizeProfile({ needsSponsorship: true, authorizedToWork: true, countries: ["US"] });
  assert.deepEqual(workAuth(p, { country: "other" }), null);
  assert.equal(F.answerFor("Do you require sponsorship?", "", { contact: {}, workAuth: null, answers: [] }).value, undefined);
  for (const job of [undefined, { country: "US" as const }]) assert.deepEqual(workAuth(p, job), { needsSponsorship: true, authorizedToWork: true });
});

test("your own details go only where they are asked for", () => {
  for (const label of ["Emergency contact phone", "Name of your current manager", "Reference email", "Previous legal name", "Do you follow us on LinkedIn?", "Describe a project on your GitHub", "Are you willing to relocate to New York City?",
    "Preferred work location", "Street address", "Phone country code", "Please email me about future openings", "Legal name (if different than above)",
    "This role involves speaking with customers over the phone about their orders. Are you comfortable doing this? Please share an example."])
    assert.equal(F.classifyField(label), null, label);
  for (const [label, kind] of [["Would you like to share your LinkedIn profile?", "linkedin"], ["Phone number with country code", "phone"], ["Where do you currently reside? (City, State)", "location"], ["Legal name as it appears on your ID", "fullName"],
    ["Who is your current or most recent employer?", "currentCompany"], ["Where did you hear about Initech?", "howHeard"], ["When is the earliest you would want to start working with us?", "startDate"]] as const)
    assert.equal(F.classifyField(label), kind, label);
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
    "What draws you to this team? *",
    "what draws you to this team",
    "Are you willing to relocate?",
    "First name",
    "Gender identity",
    "What are your salary expectations?",
    "Have you been convicted of a felony?",
    "Cover letter",
    "Why?",
    42,
  ]);
  assert.deepEqual(list.map((q) => q.question), ["What draws you to this team?", "Are you willing to relocate?"]);
  assert.deepEqual(cleanQuestions("nope"), []);
  const stored = list.map((q, i) => ({ ...q, pages: Array.from({ length: i + 1 }, (_, n) => ({ page: `p${n}`, company: null })), lastSeen: "2026-01-01T00:00:00Z", dismissed: false }));
  assert.deepEqual(openQuestions(stored, []).map((q) => q.question), ["Are you willing to relocate?", "What draws you to this team?"]);
  assert.deepEqual(openQuestions(stored, [{ question: "Are you willing to relocate", answer: "Yes" }]).map((q) => q.question), ["What draws you to this team?"]);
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

test("start date, notice period, years and how-you-heard questions are recognised narrowly", () => {
  const kinds: [string, string][] = [
    ["How did you hear about us? *", "howHeard"], ["How did you hear about this job (LinkedIn, company website, other)?", "howHeard"],
    ["How did you find this role?", "howHeard"], ["Where did you learn about this opportunity?", "howHeard"],
    ["Earliest start date", "startDate"], ["What is your earliest possible start date?", "startDate"], ["When can you start?", "startDate"],
    ["When would you be able to start?", "startDate"], ["What is your notice period?", "noticePeriod"],
    ["Years of experience", "yearsExperience"], ["How many years of professional experience do you have?", "yearsExperience"],
    ["Total work experience (years)", "yearsExperience"],
  ];
  for (const [label, kind] of kinds) assert.equal(F.classifyField(label), kind, label);
  for (const label of ["Start date", "Start date year", "How did you learn about distributed systems?", "Years of experience with Python", "How many years of experience do you have in sales?"])
    assert.equal(F.classifyField(label), null, label);
});

test("answers for those come from the profile and the job, and a saved source answer wins", () => {
  const pack = { contact: { startDate: "2030-01-15", noticePeriod: "Two weeks" }, yearsExperience: 2, heard: "Company careers page", answers: [] as Answer[] };
  assert.equal(F.answerFor("When can you start?", "", pack).value, "2030-01-15");
  assert.equal(F.answerFor("Notice period", "", pack).value, "Two weeks");
  assert.equal(F.answerFor("Years of experience", "", pack).value, "2");
  assert.equal(F.answerFor("How did you hear about us?", "", pack).value, "Company careers page");
  assert.equal(F.answerFor("How did you hear about us?", "", { ...pack, answers: [{ question: "How did you hear about us", answer: "A friend" }] }).value, "A friend");
  assert.equal(F.answerFor("How did you hear about us?", "", { ...pack, heard: null }).value, undefined);
  assert.equal(F.answerFor("Gender", "", pack).skip, true);
});

test("source and years lists are picked only when one option clearly fits", () => {
  const heard = "Company careers page";
  assert.equal(F.chooseSource(["LinkedIn", "Referral", "Company Website", "Other"], heard), 2);
  assert.equal(F.chooseSource(["Job board", "Our careers page"], heard), 1);
  assert.equal(F.chooseSource(["LinkedIn company page", "Indeed", "Other"], heard), -1);
  assert.equal(F.chooseSource(["Company website", "Careers site"], heard), -1);
  assert.equal(F.chooseSource(["Company website"], "A friend"), -1);
  assert.equal(F.chooseYears(["Less than 1 year", "1-3 years", "4-6 years", "7+ years"], "2"), 1);
  assert.equal(F.chooseYears(["0 - 1", "2 to 4", "10+"], "1"), 0);
  assert.equal(F.chooseYears(["1-3 years", "3-5 years"], "3"), -1);
  assert.equal(F.chooseYears(["10+ years", "20 or more"], "1"), -1);
  assert.equal(F.chooseYears(["More than 5 years", "5 years or more"], "5"), 1);
  assert.equal(F.fitsInput("date", "Two weeks after an offer"), false);
  assert.equal(F.fitsInput("date", "2030-01-15"), true);
  assert.equal(F.fitsInput("number", "2.5"), true);
  assert.equal(F.fitsInput("text", "anything"), true);
});

test("a filled field is read back, and only a real difference counts", () => {
  assert.equal(F.fieldTrouble("Sam", "Sam"), undefined);
  assert.equal(F.fieldTrouble("https://example.com/sam", "https://example.com/sam "), undefined);
  assert.equal(F.fieldTrouble("555-010-0199", "(555) 010-0199"), undefined, "the page only added brackets");
  assert.equal(F.fieldTrouble("+1 555 010 0199", "555-010-0199"), undefined, "the dialling code has its own box");
  assert.match(F.fieldTrouble("Sam", "")!, /emptied/);
  assert.match(F.fieldTrouble("I built a scheduler for batch jobs.", "I built a sched")!, /cut it short/);
  assert.match(F.fieldTrouble("555-010-0199", "555-010-0142")!, /changed/);
  assert.match(F.fieldTrouble("2", "12")!, /changed/);
  assert.match(F.fieldTrouble("sam@example", "sam@example", { invalid: true })!, /not valid/);
});

test("a past start date is not filled, and a referral leaves the source to the user", () => {
  assert.equal(fillContact({ startDate: "2026-01-01", firstName: "Sam" }, "2026-06-01").startDate, undefined);
  assert.equal(fillContact({ startDate: "2026-06-01" }, "2026-06-01").startDate, "2026-06-01");
  assert.equal(fillContact({ startDate: "After notice" }, "2026-06-01").startDate, "After notice");
  assert.deepEqual(fillContact(undefined, "2026-06-01"), {});
  assert.equal(heardFrom(true, false), "Company careers page");
  assert.equal(heardFrom(true, true), null);
  assert.equal(heardFrom(false, false), null);
});

test("graduation is filled only under graduation wording, in the form the field asks", () => {
  const kinds: [string, string][] = [
    ["Expected graduation date", "gradDate"], ["Graduation date (MM/YYYY) *", "gradDate"], ["When do you expect to graduate?", "gradDate"],
    ["Expected graduation month and year", "gradDate"], ["Graduation month", "gradMonth"], ["Expected graduation year *", "gradYear"],
    ["What year will you graduate?", "gradYear"],
  ];
  for (const [label, kind] of kinds) assert.equal(F.classifyField(label), kind, label);
  for (const label of ["End date year", "High school graduation year", "Bachelor's graduation date", "Did you graduate?"])
    assert.equal(F.classifyField(label), null, label);
  const pack = { contact: { graduationDate: "May 2026" }, answers: [] as Answer[] };
  const value = (label: string, type = "text", own = "May 2026") => F.answerFor(label, "", { ...pack, contact: { graduationDate: own } }, type).value;
  assert.equal(value("Expected graduation date"), "May 2026");
  assert.equal(value("Graduation date (MM/YYYY)"), "05/2026");
  assert.equal(value("Graduation date", "month"), "2026-05");
  assert.equal(value("Graduation month"), "May");
  assert.equal(value("Graduation year", "number", "2026-05"), "2026");
  assert.equal(value("Graduation month", "text", "2026"), undefined);
  assert.equal(value("Graduation date (MM/YYYY)", "text", "2026"), undefined);
  assert.equal(value("Graduation date", "text", "Spring 2026"), "Spring 2026");
  assert.ok(!F.fitsInput("date", "May 2026"), "the day is not known");
  assert.equal(F.pickerFor("gradMonth")(["January", "May"], "May"), 1);
  assert.equal(F.pickerFor("gradMonth")(["01", "05"], "May"), 1);
  assert.equal(F.pickerFor("gradDate")(["Dec 2025", "May 2026"], "May 2026"), 1);
  assert.equal(F.pickerFor("gradDate")(["2025", "2026"], "May 2026"), 1);
  assert.equal(F.pickerFor("gradDate")(["Spring 2026", "Fall 2026"], "May 2026"), -1);
});

test("the state comes from the city line, and an address with a zip code is left to the person", () => {
  const pack = { contact: { location: "Austin, TX" }, answers: [] } as never;
  for (const label of ["State*", "What state are you located in?\u2731", "US state", "State or province", "What state do you live in?"]) {
    assert.equal(F.classifyField(label), "state", label);
    assert.equal(F.answerFor(label, "", pack).value, "Texas", label);
  }
  for (const label of ["Street address, City, and Zip code", "City, state, zip", "If hired, from which US state or territory would you work?", "State your salary expectations", "State of incorporation"]) {
    assert.equal(F.answerFor(label, "", pack).value, undefined, label);
  }
  assert.equal(F.answerFor("State", "", { contact: { location: "Dublin, Ireland" }, answers: [] } as never).value, undefined);
  const pick = F.pickerFor("state");
  assert.equal(pick(["Select", "TN", "TX"], "Texas"), 2);
  assert.equal(pick(["Tennessee", "Texas"], "TX"), 1);
  assert.equal(pick(["Ontario", "Quebec"], "Texas"), -1);
});
