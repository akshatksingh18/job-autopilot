import { test } from "node:test";
import assert from "node:assert/strict";
import { degreeLevel, findDegree, findOfficeDays, findRelocation, officeDaysText } from "../src/core/requirements.ts";
import { disputedRemote, statedWorkplace } from "../src/core/workplace.ts";
import { scoreJob } from "../src/core/score.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const degree = (text: string) => {
  const d = findDegree(text);
  return d ? `${d.level} ${d.required ? "required" : "preferred"}${d.orExperience ? " or experience" : ""}` : "none";
};

test("the degree asked is the lowest one named where a requirement is stated", () => {
  assert.equal(degree("PhD in Computer Science or a related field required."), "phd required");
  assert.equal(degree("You have a Ph.D. in machine learning."), "phd required");
  assert.equal(degree("BS/MS/PhD in Computer Science."), "bachelor required");
  assert.equal(degree("MS or PhD in statistics."), "master required");
  assert.equal(degree("A Master's degree in a quantitative field."), "master required");
  assert.equal(degree("Bachelor's degree or equivalent practical experience."), "bachelor required or experience");
  assert.equal(degree("PhD in physics. Equivalent industry experience will be considered."), "phd required or experience");
  assert.equal(degree("Degree in Computer Science or similar."), "bachelor required");
  assert.equal(degree("Hold a PhD in ML, or have equivalent research experience."), "phd required or experience");
  assert.equal(degree("Master's in CS with 1 year of experience, or 3+ years of industry experience."), "master required or experience");
  assert.equal(degree("- MS or Ph.D. in Computer Science or related fields"), "master required");
  assert.equal(degree("PhD in statistics or a related field, or 2–3 years of applied research in industry."), "phd required or experience");
  assert.equal(degree("MS/PhD degree in Computer Science (will also consider BS degrees)."), "bachelor required");
  assert.equal(degree("- Bachelors or M.S in Computer Science or Mathematics"), "bachelor required");
  assert.equal(degree("Currently enrolled in an undergraduate or master's degree program."), "bachelor required");
});

test("preferred degrees are not requirements, by their words or their heading", () => {
  assert.equal(degree("PhD preferred."), "phd preferred");
  assert.equal(degree("Helpful, not required: a PhD in a technical discipline."), "phd preferred");
  assert.equal(degree("Optional: PhD or advanced research experience in databases."), "phd preferred or experience");
  assert.equal(degree("Bachelor's degree required, Master's preferred."), "bachelor required");
  assert.equal(degree("Requirements\n- 3 years of Python\nNice to have\n- PhD in ML"), "phd preferred");
  assert.equal(degree("Preferred qualifications:\nMaster's degree\nMinimum qualifications:\nBachelor's degree"), "bachelor required");
});

test("a side wish leaves the degree required, and a master named beside a PhD is seen", () => {
  assert.equal(degree("Master's degree (PhD preferred) in statistics."), "master required");
  assert.equal(degree("Bachelor's degree, preferably in mathematics."), "bachelor required");
  assert.equal(degree("Degree in Computer Science (Preferred)."), "bachelor preferred");
  assert.equal(degree("An advanced degree (Ph.D. preferred) in Computer Science."), "master required");
  assert.equal(degree("You hold a PhD / master in data science."), "master required");
  assert.equal(degree("You hold a PhD / master in data science or you're self-made."), "master required or experience");
  assert.equal(degree("PhD, Master or similar degree in physics."), "master required");
  assert.equal(degree("BS, Master's, or PhD in Computer Science."), "bachelor required");
  assert.equal(degree("An undergraduate, PhD student or postdoc is required."), "bachelor required");
  assert.equal(degree("8+ years of recruiting with a focus on PhD-level research roles, ideally at a startup."), "none");
});

test("degree words that ask nothing of the applicant are ignored", () => {
  for (const text of [
    "Our team includes PhDs from leading labs.",
    "You will work closely with PhD researchers.",
    "No degree required. We care about what you can build.",
    "Experience with MS Office and MS SQL Server.",
    "Master data management across our warehouses.",
    "Partner with scrum masters on delivery.",
    "We welcome people who plan to attend PhD programs later.",
    "Proven ability to source and attract PhD students.",
    "",
  ]) {
    assert.equal(degree(text), "none", text);
  }
});

test("a profile's degree is read in its own words", () => {
  assert.equal(degreeLevel("Master of Science"), "master");
  assert.equal(degreeLevel("M.S."), "master");
  assert.equal(degreeLevel("MS"), "master");
  assert.equal(degreeLevel("Bachelor of Technology"), "bachelor");
  assert.equal(degreeLevel("B.Tech"), "bachelor");
  assert.equal(degreeLevel("PhD"), "phd");
  assert.equal(degreeLevel("Diploma"), undefined);
  assert.equal(degreeLevel(undefined), undefined);
});

test("days in the office are read only as days at the workplace", () => {
  const days = (text: string) => findOfficeDays(text)?.days;
  assert.equal(days("We work 3 days a week in our New York office."), 3);
  assert.equal(days("This is a hybrid role: two to three days per week."), 2);
  assert.equal(days("You will be on-site 4 days/week."), 4);
  assert.equal(days("Expect 2 days in the office."), 2);
  assert.equal(days("We expect staff to work from our Springfield or Shelbyville offices at least 2 days a week."), 2);
  assert.equal(days("You will commute to our office at least 3 times per week."), 3);
  assert.equal(days("Team members come into the office twice a week."), 2);
  assert.equal(days("Springfield, hybrid (2x/week in office)"), 2);
  assert.equal(days("This is an on-site, 5-days-a-week role."), 5);
  assert.equal(days("We work from our offices on Mondays, Tuesdays and Thursdays."), 3);
  assert.equal(days("Monday - Wednesday in office."), 3);
  assert.equal(days("Our offices are social, especially Tuesdays and Thursdays."), undefined);
  assert.equal(days("Office hours are Monday to Friday."), undefined);
  assert.equal(days("2 days per week remote."), undefined);
  assert.equal(days("The onsite interview takes 1 day."), undefined);
  assert.equal(days("5 days of paid volunteering."), undefined);
});

test("a share of the time in the office becomes about so many days, the job's own share first", () => {
  const all = "Currently, we expect all staff to be in one of our offices at least 25% of the time.";
  const read = findOfficeDays(all)!;
  assert.deepEqual([read.days, officeDaysText(read)], [1, "About 1 day a week"]);
  assert.equal(findOfficeDays(`${all}\nThis role is expected to be in office 75% of the time.`)?.days, 4);
  assert.equal(findOfficeDays(`${all}\nFor this role, be in the office 3 days a week.`)?.days, 3);
  assert.equal(findOfficeDays("Travel to customer offices takes 25% of your time."), undefined);
  // The employer's general rule neither overrules a remote job's own words nor calls its label into question.
  assert.equal(statedWorkplace(`${all}\nThis role is fully remote.`)?.workplace, "remote");
  assert.equal(statedWorkplace(all)?.workplace, "hybrid");
  assert.equal(disputedRemote({ remote: true, description: all }), undefined);
  assert.equal(disputedRemote({ remote: true, description: "Local teams come into the office Tuesday-Thursday." }), undefined);
  assert.equal(disputedRemote({ remote: true, description: "You are in the office 3 days a week." })?.workplace, "hybrid");
});

test("relocation statements are read either way", () => {
  assert.equal(findRelocation("Relocation assistance is available.")?.offered, true);
  assert.equal(findRelocation("We offer visa and relocation support.")?.offered, true);
  assert.equal(findRelocation("Relocation expense coverage to Chicago (if needed)")?.offered, true);
  assert.equal(findRelocation("We’ll help you relocate to Chicago")?.offered, true);
  assert.equal(findRelocation("No relocation is offered for this role.")?.offered, false);
  assert.equal(findRelocation("Relocation assistance is not available.")?.offered, false);
  assert.equal(findRelocation("We are unable to provide relocation.")?.offered, false);
  assert.equal(findRelocation("Candidates must be open to relocation."), undefined);
});

test("a required degree above the profile's caps the score and is a caution", () => {
  const profile = { ...PROFILE, contact: { degree: "Master of Science" } };
  const job = record({ descriptionText: "Python, PyTorch, k8s. PhD in Computer Science required." });
  const capped = scoreJob(job, profile, NOW);
  assert.ok(capped.total <= 45);
  assert.ok(capped.flags.includes("Requires a PhD"));
  assert.equal(capped.flags.filter((f) => f === "Requires a PhD").length, 1);
  for (const [text, over] of [
    ["PhD preferred.", profile],
    ["PhD required, or equivalent experience.", profile],
    ["Master's degree required.", profile],
    ["PhD in Computer Science required.", PROFILE],
  ] as const) {
    assert.ok(!scoreJob(record({ descriptionText: text }), over, NOW).flags.some((f) => f.startsWith("Requires a")), text);
  }
});

test("shortened and spelled-out bachelor's degrees are read", () => {
  for (const t of ["- BS (or higher) in Computer Science", "- B.S in Mechanical Engineering with 8 years of experience", "- Bachelor of Science in Statistics or a related field"]) assert.equal(degree(t), "bachelor required", t);
});
