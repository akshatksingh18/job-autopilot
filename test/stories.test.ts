// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { missingThemes, storiesForJob, storiesForQuestion, storiesText, storyInput, storySkills, storyStarters, THEME_KEYS, themesIn, type Story } from "../src/core/stories.ts";
import { prepExtra, prepPrompt, readPrep } from "../src/ai/kit.ts";
import { Store } from "../src/db/store.ts";
import { PROFILE, raw } from "./helpers.ts";

const profile = { ...PROFILE, skills: [{ name: "Python", weight: 1 }, { name: "Kubernetes", aliases: ["k8s"], weight: 1 }, { name: "Rust", weight: 1 }] };

const serving: Story = { id: 1, title: "Moved serving to k8s", body: "Moved the Globex model service to k8s and cut deploys from 40 to 5 minutes.", themes: ["ownership", "pressure"] };
const review: Story = { id: 2, title: "Schema argument", body: "Disagreed with a teammate about a schema and settled it with a small Python benchmark.", themes: ["conflict"] };

test("a story needs a title and a body, and keeps only known themes", () => {
  assert.equal(typeof storyInput(" ", "text", []), "string");
  assert.equal(typeof storyInput("Title", "\r\n ", []), "string");
  assert.deepEqual(storyInput("  A   title ", " one\r\ntwo ", ["conflict", "made up", "ownership"]), { title: "A title", body: "one\ntwo", themes: ["conflict", "ownership"] });
});

test("themes are read from questions and, more strictly, from postings", () => {
  assert.deepEqual(themesIn("Tell me about a time you disagreed with your manager", "question"), ["conflict"]);
  assert.deepEqual(themesIn("What was a mistake you made under a tight deadline?", "question"), ["failure", "pressure"]);
  assert.deepEqual(themesIn("Machine learning engineers lead generation pipelines and learning systems.", "posting"), []);
  assert.deepEqual(themesIn("You take ownership, mentor others and work with cross-functional partners.", "posting"), ["leadership", "ownership", "collaboration"]);
});

test("stories are ranked by what the posting names, and gaps are listed", () => {
  assert.deepEqual(storySkills(serving, profile), ["Kubernetes"]);
  const job = { title: "ML Engineer", description: "Python and Kubernetes, some Rust. A fast-paced team where you take ownership and resolve ambiguity." };
  const r = storiesForJob([review, serving], job, profile);
  assert.deepEqual(r.matches.map((m) => [m.story.id, m.skills, m.themes]), [
    [1, ["Kubernetes"], ["ownership", "pressure"]],
    [2, ["Python"], []],
  ]);
  assert.deepEqual(r.uncoveredSkills, ["Rust"]);
  assert.deepEqual(r.uncoveredThemes, ["ambiguity"]);
});

test("a question is answered by a shared theme or two telling words, not by one", () => {
  const all = [serving, review];
  assert.deepEqual(storiesForQuestion("Describe a conflict on your team", all).map((s) => s.id), [2]);
  assert.deepEqual(storiesForQuestion("How would you speed up model deploys?", all).map((s) => s.id), [1]);
  assert.deepEqual(storiesForQuestion("How would you design a schema?", all), []);
  assert.deepEqual(storiesForQuestion("Why do you want to work here?", all), []);
  assert.equal(missingThemes(all).length, THEME_KEYS.length - 3);
});

test("stories are stored, updated and deleted", () => {
  const st = new Store(":memory:");
  assert.ok(st.saveStory({ title: "A", body: "b", themes: ["conflict"] }));
  const id = st.stories()[0]!.id;
  assert.ok(st.saveStory({ id, title: "A2", body: "b2", themes: [] }));
  assert.deepEqual(st.stories(), [{ id, title: "A2", body: "b2", themes: [] }]);
  assert.equal(st.saveStory({ id: id + 1, title: "x", body: "y", themes: [] }), false);
  st.deleteStory(id);
  assert.deepEqual(st.stories(), []);
});

test("a prep brief may quote the stories, and they count towards it being current", () => {
  const st = new Store(":memory:");
  st.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1" })] });
  const job = st.listJobs()[0]!;
  const stories = storiesText([serving]);
  assert.match(prepPrompt(job, undefined, "Resume", undefined, [], stories), /<stories>\n## Moved serving to k8s/);
  assert.doesNotMatch(prepPrompt(job, undefined, "Resume", undefined), /<stories>/);
  assert.equal(prepExtra(["a", "b"]), "a\nb");
  assert.notEqual(prepExtra(["a"], stories), prepExtra(["a"]));

  const reply = {
    stories: [
      { requirement: "Python", point: "Shipped models", evidence: "Shipped PyTorch models" },
      { requirement: "Kubernetes", point: "Cut deploys from 40 to 5 minutes", evidence: "cut deploys from 40 to 5 minutes" },
      { requirement: "Rust", point: "Wrote Rust", evidence: "wrote a Rust service" },
      { requirement: "Kubernetes", point: "Cut deploys by 90%", evidence: "cut deploys from 40 to 5 minutes" },
    ],
  };
  const points = readPrep(reply, job, "Shipped PyTorch models.", undefined, stories).stories;
  assert.deepEqual(points.map((p) => [p.ok, p.from]), [[true, undefined], [true, "stories"], [false, undefined], [false, undefined]]);
  assert.equal(readPrep(reply, job, "Shipped PyTorch models.", undefined).stories[1]!.ok, false);
});

test("resume lines become story starters, results first, leaving out what a story already tells", () => {
  const groups = [{ heading: "Globex", items: [
    { text: "Moved the Globex model service to k8s and cut deploys from 40 to 5 minutes" },
    { text: "Mentored two new engineers on the data team" },
    { text: "Reduced report time by 60% with a Python cache" },
    { text: "Wrote docs" },
  ] }];
  const got = storyStarters(groups, [serving]);
  assert.deepEqual(got.map((s) => s.title), ["Reduced report time by 60% with a Python", "Mentored two new engineers on the data team"]);
  assert.deepEqual(got[0]!.themes, ["achievement"]);
  assert.ok(got[1]!.themes.includes("leadership"));
  assert.match(got[0]!.body, /\(Globex\)[\s\S]*What I did: Reduced report time by 60%/);
  assert.equal(storyStarters(groups, [], 1).length, 1);
  assert.deepEqual(storyStarters([], []), []);
});
