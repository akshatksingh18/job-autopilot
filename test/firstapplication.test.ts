// From a new match to a form ready to fill: deciding on Today, reading a form's questions ahead,
// starting the answer bank, and contact details taken from the resume.

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { normalizeConfig } from "../src/config.ts";
import { COMMON_QUESTIONS, unanswered } from "../src/core/commonquestions.ts";
import { cleanQuestions } from "../src/core/formquestions.ts";
import { readForm } from "../src/core/formread.ts";
import { contactFromResume, contactReady, missingFromProfile, withResumeEducation } from "../src/core/resumecontact.ts";
import { Store } from "../src/db/store.ts";
import { setFetcher } from "../src/sources/http.ts";
import { parseGreenhouseForm, publishesForm } from "../src/sources/jobform.ts";
import { createApp, type App } from "../src/web/server.ts";
import { PROFILE, raw, record } from "./helpers.ts";

const RESUME = `Sam Alex Rivera

Tel: 555-010-0199 | Email: sam.rivera@example.com |
linkedin.com/in/sam-rivera-example | github.com/samrivera

## Experience

Built things for client@globex.example, github.com/globex
- Python`;

const text = (label: string, required = true) => ({ label, required, fields: [{ name: "q", type: "input_text", values: [] }] });
const choice = (label: string, ...values: string[]) => ({ label, required: true, fields: [{ name: "q", type: "multi_value_single_select", values: values.map((v, i) => ({ label: v, value: i })) }] });
const POSTED = {
  questions: [
    text("First Name"), text("Email"), text("LinkedIn Profile", false), text("Website", false),
    { label: "Resume/CV", required: true, fields: [{ name: "resume", type: "input_file", values: [] }, { name: "resume_text", type: "textarea", values: [] }] },
    choice("Will you now or in the future require sponsorship?", "Yes", "No"),
    choice("Are you legally authorized to work in the United States?", "Yes", "No"),
    choice("Are you a former  Acme\nemployee?", "Yes", "No"),
    choice("Please confirm you have read our terms", "I have"),
    text("Are you willing to relocate for this role?"), text("If yes, where would you move from?"), text("What are your salary expectations?"),
    text("Tell us about a project you are proud of", false),
  ],
  location_questions: [{ label: "Location (City)", required: true, fields: [{ name: "location", type: "input_text", values: [] }, { name: "latitude", type: "input_hidden", values: [] }] }],
  demographic_questions: { questions: [{ id: 1, label: "Gender" }, { id: 2, label: "Race" }] },
  compliance: [{ type: "eeoc", questions: [{ label: "Veteran status" }] }],
};

test("contact details come from the top of the resume only, and only fill gaps", () => {
  assert.deepEqual(contactFromResume(RESUME), {
    firstName: "Sam", lastName: "Rivera", email: "sam.rivera@example.com", phone: "555-010-0199",
    linkedin: "https://www.linkedin.com/in/sam-rivera-example", github: "https://github.com/samrivera",
  });
  assert.deepEqual(contactFromResume("Senior engineer with 10 years\n2019 - 2024\n"), {});
  assert.deepEqual(contactFromResume("# Sam Rivera\n+1 (555) 010-0199"), { firstName: "Sam", lastName: "Rivera", phone: "+1 (555) 010-0199" });
  assert.deepEqual(contactFromResume(""), {});
  assert.deepEqual(Object.keys(missingFromProfile({ email: "other@example.com", phone: " " }, RESUME)), ["firstName", "lastName", "phone", "linkedin", "github"]);
  assert.deepEqual([contactReady(undefined), contactReady({ firstName: "Sam", lastName: "Rivera", email: "a@example.com" }), contactReady(contactFromResume(RESUME))], [false, false, true]);
});

test("the highest degree and its month are read from the education section", () => {
  const read = (education: string) => {
    const { degree, graduationDate } = contactFromResume(`Sam Rivera\n\n## Education\n\n${education}\n\n## Projects\n\nMaster of Puppets fan site, May 2030`);
    return [degree, graduationDate];
  };
  assert.deepEqual(read("Example University · Aug 2021 – May 2025 · Bachelor of Arts, Economics\n\nChess club, 2026"), ["Bachelor of Arts", "May 2025"]);
  assert.deepEqual(read("Example University, Boston, MA\nM.S. in Statistics\nSep 2023 - Dec 2024\n\nB.S. in Mathematics, 2022"), ["M.S.", "Dec 2024"]);
  assert.deepEqual(read("PhD, Physics, Example University, 2022 – Present\nMSc Physics, 2021"), ["PhD", undefined]);
  assert.deepEqual(read("Example High School, Salem, MA, 2019"), [undefined, undefined]);
  assert.deepEqual(contactFromResume("Sam Rivera\nBachelor of Arts, 2024").degree, undefined);
});

test("the resume's degree and graduation month count while the profile names none", () => {
  const resume = "Sam Rivera\n\n## Education\n\nExample University · Bachelor of Arts · May 2025";
  assert.deepEqual(withResumeEducation(PROFILE, resume).contact, { ...PROFILE.contact, degree: "Bachelor of Arts", graduationDate: "May 2025" });
  assert.equal(withResumeEducation({ ...PROFILE, contact: { degree: "PhD" } }, resume).contact!.graduationDate, undefined);
  assert.equal(missingFromProfile({ degree: "PhD" }, resume).graduationDate, undefined, "nor offered to copy in beside another degree");
  assert.equal(withResumeEducation({ ...PROFILE, contact: { degree: "bachelor of arts" } }, resume).contact!.graduationDate, "May 2025");
  const store = new Store(":memory:");
  const { addedIds } = store.upsertListing({ listingKey: "a", complete: true, jobs: [raw({ descriptionText: "Python.\nRequirements\n- PhD in Computer Science." })] }, "2026-06-01T00:00:00.000Z");
  const capped = (r: string) => {
    store.rescoreAll(PROFILE, { resume: r });
    return store.getJob(addedIds[0]!)!.score!.mismatch;
  };
  assert.deepEqual([capped("Python"), capped(resume)], [undefined, "Requires a PhD"]);
  store.close();
});

test("the common questions are ones a form's filler would look up, and drop out once answered", () => {
  for (const q of COMMON_QUESTIONS) assert.equal(cleanQuestions([q.question]).length, 1, q.question);
  assert.equal(unanswered([]).length, COMMON_QUESTIONS.length);
  const left = unanswered([{ question: "Are you willing to relocate for this role?", answer: "Yes" }, { question: "Are you willing to travel for work?", answer: " " }]);
  assert.equal(left.length, COMMON_QUESTIONS.length - 1);
  assert.ok(!left.some((q) => /relocate/.test(q.question)));
});

test("a published form is read into what is ready, missing, yours, or done on the form", () => {
  const form = parseGreenhouseForm(POSTED);
  assert.deepEqual([form.fields.length, form.voluntary], [14, 3]);
  const read = readForm(form, {
    contact: { firstName: "Sam", email: "sam@example.com" }, workAuth: { needsSponsorship: true, authorizedToWork: null }, yearsExperience: 2, heard: null,
    answers: [{ question: "Are you willing to relocate?", answer: "Yes, anywhere", from: "bank" }],
  });
  const of = (state: string) => read.filter((f) => f.state === state).map((f) => f.label);
  assert.deepEqual(of("ready"), ["First Name", "Email", "Will you now or in the future require sponsorship?"]);
  assert.deepEqual(of("saved"), ["Are you willing to relocate for this role?"]);
  assert.deepEqual(of("detail"), ["LinkedIn Profile", "Website", "Location (City)"]);
  assert.deepEqual(of("answer"), ["Are you a former Acme employee?", "Tell us about a project you are proud of"]);
  assert.deepEqual(of("form"), ["Resume/CV", "Are you legally authorized to work in the United States?", "Please confirm you have read our terms", "If yes, where would you move from?", "What are your salary expectations?"]);
  assert.deepEqual(parseGreenhouseForm({ questions: "nope" }), { fields: [], voluntary: 0 });
  assert.deepEqual([publishesForm(record({ externalId: "12" })), publishesForm(record({ source: "lever" })), publishesForm(record({ externalId: "x/../y" }))], [true, false, false]);
});

let store: Store, app: App, base: string, csrf: string;
const page = async (path: string) => (await fetch(base + path)).text();
const post = (path: string, body: Record<string, string>) => fetch(base + path, { method: "POST", body: new URLSearchParams({ csrf, ...body }), headers: { origin: base }, redirect: "manual" });

before(async () => {
  store = new Store(":memory:");
  const now = new Date().toISOString();
  const good = "We use Python, PyTorch and Kubernetes. We sponsor H-1B visas. 2+ years of experience. $150,000 - $180,000 per year.";
  store.upsertListing({ listingKey: "greenhouse:acme", jobs: ["11", "12"].map((externalId, n) => raw({ externalId, url: `https://example.com/jobs/${externalId}`, title: n ? "Data Scientist" : "Machine Learning Engineer", descriptionText: good, postedAt: now })), complete: true } as never, now);
  app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: RESUME, persist: false, notifier: async () => {} });
  store.rescoreAll(PROFILE, { employerAliases: {}, resume: RESUME });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  csrf = /name="csrf" value="([^"]+)"/.exec(await page("/today"))![1]!;
});
after(() => {
  setFetcher(null);
  app.server.closeAllConnections();
  app.server.close();
  store.close();
});

test("Today shows a new match's place, pay and reasons, and it can be kept or passed on there", async () => {
  const first = await page("/today");
  assert.match(first, /data-hue="jobs">New job<\/span> 1 of 2/);
  assert.match(first, /New York, NY · \$150/);
  assert.match(first, /class="why"/);
  assert.match(first, /Leave it in Jobs/);
  const id = /href="\/job\/(\d+)">Look at it/.exec(first)?.[1] ?? /class="button primary" href="\/job\/(\d+)"/.exec(first)![1]!;
  assert.equal((await post(`/job/${id}/stage`, { stage: "saved", back: "/today" })).headers.get("location"), "/today");
  const next = await page("/today");
  assert.match(next, /Saved: (Machine Learning Engineer|Data Scientist)/);
  assert.match(next, /data-hue="jobs">New job<\/span> 1 of 1/);
  const other = /class="button primary" href="\/job\/(\d+)"/.exec(next)![1]!;
  assert.notEqual(other, id);
  await post(`/job/${other}/stage`, { stage: "dismissed", why: "Pay", back: "/today" });
  assert.match(await page("/today"), /Moved to Not for me/);
});

test("a form's questions are read once asked for, and what is unanswered can be answered there", async () => {
  const id = store.listJobs({ stages: ["saved"] })[0]!.id;
  const job = store.getJob(id)!;
  assert.match(await page(`/job/${id}`), /Read the form&#39;s questions|Read the form's questions/);
  const asked: string[] = [];
  const { fetch: real } = globalThis;
  setFetcher(async (url, init) => (url.startsWith(base) ? real(url, init) : (asked.push(url), Response.json(POSTED))));
  assert.equal((await post(`/job/${id}/form`, {})).headers.get("location"), `/job/${id}#form`);
  assert.deepEqual(asked, [`https://boards-api.greenhouse.io/v1/boards/acme/jobs/${job.externalId}?questions=true`]);
  const read = await page(`/job/${id}`);
  assert.match(read, /What the form asks <span class="count">14</);
  assert.match(read, /3 voluntary questions about you/);
  assert.match(read, /Its form asked 3 questions with no saved answer/);
  assert.match(read, /The form&#39;s choices: Yes, No|The form's choices: Yes, No/);
  await post("/materials/answer", { question: "Are you willing to relocate for this role?", answer: "Yes", job: String(id) });
  assert.match(await page(`/job/${id}`), /Its form asked 2 questions/);

  setFetcher(async () => new Response("gone", { status: 404 }));
  await post(`/job/${id}/form`, {});
  const kept = await page(`/job/${id}`);
  assert.match(kept, /could not be read/);
  assert.match(kept, /What the form asks <span class="count">14</);
});

test("the resume fills empty contact details on request, and settings offer questions to start with", async () => {
  assert.match(await page("/profile"), /details that are empty here: first name, last name, email, phone, LinkedIn, GitHub/);
  assert.equal((await post("/profile/from-resume", {})).headers.get("location"), "/profile#contact");
  const after = await page("/profile");
  assert.match(after, /Copied from your resume/);
  assert.match(after, /value="sam\.rivera@example\.com"/);
  assert.doesNotMatch(after, /empty here/);
  const materials = await page("/materials");
  assert.match(materials, /id="answers"/);
  assert.match(materials, /Questions forms often ask \(7 without an answer\)/);
});
