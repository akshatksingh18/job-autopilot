// Synthetic postings only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findGraduationWindow, findLanguages, graduationMonths, missingLanguages, outsideWindow, windowLabel } from "../src/core/eligibility.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { scoreJob } from "../src/core/score.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const window = (text: string) => {
  const w = findGraduationWindow(text, NOW);
  return w && windowLabel(w);
};

test("graduation windows are read from the words around a graduation", () => {
  for (const [text, expected] of [
    ["Graduating between December 2025 and June 2026.", "Dec 2025 to Jun 2026"],
    ["Expected graduation date of Dec 2026 - May 2027.", "Dec 2026 to May 2027"],
    ["Candidates must graduate between January and August 2026.", "Jan 2026 to Aug 2026"],
    ["You will be graduating in Spring 2027.", "Mar 2027 to Jun 2027"],
    ["Graduation date by June 2026 is needed.", "Jun 2026 or earlier"],
    ["You graduated no earlier than May 2024.", "May 2024 or later"],
    ["Graduating in December 2026 or later.", "Dec 2026 or later"],
    ["Open to the Class of 2027.", "Jan 2027 to Dec 2027"],
    ["We are hiring 2026 or 2027 graduates.", "Jan 2026 to Dec 2027"],
    ["Software Engineer, New Grad 2026", "Jan 2026 to Dec 2026"],
    ["You have graduated within the last 12 months.", "Jun 2025 or later"],
  ] as const) {
    assert.equal(window(text), expected, text);
  }
  for (const text of [
    "Our graduate program started in 2015.",
    "Join the 2026 Graduate Program.",
    "A graduate degree and 5 years of experience since 2020.",
    "You graduated from an accredited university.",
    "Since graduating our first cohort we have grown 3x, and in 2024 we raised a round.",
    "New Grad 2026 start dates are flexible.",
    "You would apply for the entering class of 2028.",
  ]) {
    assert.equal(window(text), undefined, text);
  }
  assert.equal(findGraduationWindow("Graduating in 2027 is preferred.", NOW)?.required, false);
  assert.equal(window("Analyst, New Grad 2027\nOpen to students graduating by June 2027."), "Jun 2027 or earlier");
});

test("a graduation date is outside only when its whole period is", () => {
  const w = { from: "2025-12", to: "2026-06" };
  assert.deepEqual(graduationMonths("may 2026"), ["2026-05", "2026-05"]);
  assert.deepEqual(graduationMonths("2026-05-15"), ["2026-05", "2026-05"]);
  assert.equal(graduationMonths("soon"), undefined);
  assert.equal(outsideWindow("2026-05", w), false);
  assert.equal(outsideWindow("2026", w), false);
  assert.equal(outsideWindow("December 2026", w), true);
  assert.equal(outsideWindow("2024", w), true);
  assert.equal(outsideWindow(undefined, w), false);
});

test("spoken languages are read with alternatives and preferences", () => {
  const read = (text: string, title = "Engineer") => findLanguages(title, text).map((a) => `${a.anyOf.join("|")}${a.required ? "" : "?"}`).join(" ");
  assert.equal(read("Fluency in German is needed."), "German");
  assert.equal(read("You are fluent in English and Japanese."), "Japanese");
  assert.equal(read("Fluent in French or Dutch."), "French|Dutch");
  assert.equal(read("Business-level Korean and Mandarin proficiency."), "Korean Mandarin");
  assert.equal(read("Spanish language skills are required."), "Spanish");
  assert.equal(read("Fluent German is a plus."), "German?");
  assert.equal(read("Proficiency in Portuguese is a plus."), "Portuguese?");
  assert.equal(read("", "Customer Engineer (German Speaking)"), "German");
  assert.equal(read("French fluency desirable."), "French?");
  assert.equal(read("Fluency in Swedish is a strong plus."), "Swedish?");
  assert.equal(read("Fluency in Dutch, Flemish, or French."), "Dutch|Flemish|French");
  assert.equal(read("Must have professional working proficiency in Portuguese, Spanish also preferred."), "Portuguese Spanish?");
  assert.equal(read("We serve Spanish speaking customers. Fluent in Python. Polish the product."), "");
  assert.deepEqual(missingLanguages("English, Mandarin", findLanguages("", "Fluency in Chinese is required.")), []);
  assert.equal(missingLanguages("English", findLanguages("", "Fluency in German is required.")).length, 1);
  assert.equal(missingLanguages("", findLanguages("", "Fluency in German is required.")).length, 0);
});

test("a graduation window or language the profile misses caps the score and warns", () => {
  const profile = { ...PROFILE, contact: { graduationDate: "2024-05", languages: "English" } };
  for (const [text, flag] of [
    ["Python and PyTorch. Graduating between December 2025 and June 2026.", "Graduation window: Dec 2025 to Jun 2026"],
    ["Python and PyTorch. Fluency in German is required.", "Requires German"],
  ] as const) {
    const job = record({ descriptionText: text });
    const scored = scoreJob(job, profile, NOW);
    assert.ok(scored.total <= 45, text);
    assert.equal(scored.flags.filter((f) => f === flag).length, 1, text);
    assert.ok(preApplyChecks({ ...job, score: scored }, { now: NOW }).some((c) => c.level === "warn" && c.text.includes(flag)), text);
    assert.ok(!scoreJob(job, PROFILE, NOW).flags.includes(flag), "a profile that says nothing is not judged");
  }
});
