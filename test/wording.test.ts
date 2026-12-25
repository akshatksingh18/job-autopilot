import assert from "node:assert/strict";
import { test } from "node:test";
import { coverPrompt, kitInputHash, readCover, readTailor } from "../src/ai/kit.ts";
import { blanksIn, overstates, reusedSentences, sentenceWith, stockPhrases } from "../src/ai/wording.ts";
import { parseResume } from "../src/core/resume-doc.ts";
import { PROFILE, record } from "./helpers.ts";

test("a rewording may not make the candidate's part bigger", () => {
  const says = (a: string, b: string) => overstates(a, b).join("; ");
  assert.match(says("Built a billing service in Go", "Led a billing service build in Go"), /says “led”/);
  assert.match(says("Helped build a billing service", "Built a billing service"), /leaves out “helped”/);
  assert.match(says("Collaborated with Sales on pricing", "Set pricing for Sales"), /leaves out “collaborated with”/);
  assert.match(says("Built the export job as part of a six-person team", "Built the export job"), /leaves out/);
  assert.match(says("Wrote the onboarding guide", "Owned the onboarding guide"), /says “owned”/);
  for (const [a, b] of [
    ["Helped build a billing service", "Contributed to a Go billing service"],
    ["Led 4 engineers", "Managed 4 engineers"],
    ["Designed the event pipeline", "Architected the event pipeline"],
    ["Collaborated with Sales on pricing", "Worked across Sales on pricing"],
    ["Built a dashboard that helped sales cut costs", "Built a sales dashboard cutting costs"],
    ["Cut lead time by 3 days", "Reduced lead time by 3 days"],
    ["Helped build it", "Helped build it"],
  ] as const) assert.equal(says(a, b), "", b);
});

test("a tailored bullet that overstates keeps the original wording", () => {
  const doc = parseResume("## Experience\n- Helped migrate 40 services to Kubernetes\n- Built a model-serving platform", "text");
  const t = readTailor({ items: [{ id: "b0.i0", text: "Led migrating 40 services to Kubernetes", requirement: null }], gaps: [] }, doc, record(), undefined, PROFILE);
  const line = t.groups[0]!.lines.find((l) => l.id === "b0.i0")!;
  assert.equal(line.text, "Helped migrate 40 services to Kubernetes");
  assert.match(line.problems.join("; "), /says “led”.*leaves out “helped”/);
});

test("stock phrases and blanks are found, except the user's own phrases", () => {
  const note = "I am writing to express my interest. I'm passionate about robots and a perfect fit for [Company].";
  assert.deepEqual(stockPhrases(note), ["I am writing to express", "passionate about", "perfect fit"]);
  assert.deepEqual(stockPhrases(note, "I have been passionate about robots since school."), ["I am writing to express", "perfect fit"]);
  assert.deepEqual(stockPhrases("I built the scheduler your posting describes."), []);
  assert.deepEqual(blanksIn("Dear {{team}}, I like [Company Name] and [this](https://x.test) and arr[0]."), ["{{team}}", "[Company Name]"].sort((a, b) => (a < b ? 1 : -1)));
});

test("sentences sent to another employer are named, whatever employer they mention", () => {
  const earlier = [{ company: "Globex", text: "I would like to bring that same care to Globex and its customers.\n\nShort one here." }];
  const text = "I would like to bring that same care to Initech and its customers. Short one here.";
  assert.deepEqual(reusedSentences({ company: "Initech", text }, earlier), [{ sentence: "I would like to bring that same care to Initech and its customers.", company: "Globex" }]);
  assert.deepEqual(reusedSentences({ company: "Globex", text: earlier[0]!.text }, earlier), [], "the same employer");
  const own = "I would like to bring that same care to [Company] and its customers.";
  assert.deepEqual(reusedSentences({ company: "Initech", text }, earlier, own), [], "from the user's own letter");
});

test("a cover note follows the user's own letter, which counts as a source", () => {
  const job = record({ descriptionText: "Run our scheduler." });
  const resume = "Experience\n- Helped build a scheduler for 30 clinics.";
  const own = "I grew up fixing 12 tractors on a farm.";
  assert.ok(!coverPrompt(job, resume, []).includes("own_letter"));
  assert.match(coverPrompt(job, resume, [], own), /<own_letter>\nI grew up fixing 12 tractors[\s\S]*Keep its voice/);
  const reply = (claim: string, evidence: string) => ({ paragraphs: ["I once fixed 12 tractors."], claims: [{ claim, evidence }] });
  assert.match(readCover(reply("Fixed 12 tractors", own), job, resume, []).problems.join(), /uses 12/);
  assert.deepEqual(readCover(reply("Fixed 12 tractors", own), job, resume, [], own).problems, []);
  const more = readCover(reply("I led the build of a scheduler", "build a scheduler for 30 clinics"), job, resume, [], own);
  assert.match(more.claims[0]!.problems.join(), /says “led”/);
  assert.equal(sentenceWith(resume, "a scheduler for 30 clinics"), "- Helped build a scheduler for 30 clinics.");
  const k = { model: "sonnet", resume, bank: [] };
  assert.equal(kitInputHash("cover", job, k), kitInputHash("cover", job, { ...k, ownLetter: "" }), "notes drafted before stay current");
  assert.notEqual(kitInputHash("cover", job, k), kitInputHash("cover", job, { ...k, ownLetter: own }));
  assert.equal(kitInputHash("tailor", job, k), kitInputHash("tailor", job, { ...k, ownLetter: own }));
});
