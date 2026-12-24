// The guide read from the user's own files, the checklist it holds, and the small Markdown reader that shows it.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { normalizeConfig } from "../src/config.ts";
import { parseGuide, searchGuide, tickInText, ticksOn, withTick } from "../src/core/guide.ts";
import { Store } from "../src/db/store.ts";
import { createApp, type App } from "../src/web/server.ts";
import { markdown } from "../src/web/markdown.ts";
import { PROFILE } from "./helpers.ts";

const FILE = [
  "# Sam's guide", "", "## 📌 How to use", "Read it.", "", "## 🔎 Search phrases", "Try these:", "```", '"machine learning" -senior', "- [ ] not an item", "```", "",
  "## Interview prep", "Practise **system design** with [the notes](https://example.com/notes).", "", "## Routine", "### Daily checklist",
  "- [ ] Look at **Quillwork Jobs**", "- [ ] Send one message", "### One-time setup", "- [x] Write a headline", "- [ ] Fix the photo", "",
  "## Places", "### Quillwork Jobs — small companies", "https://example.com/quillwork", "",
].join("\r\n");
const OTHER = "# Outreach steps\n\nOne person at a time.\n";

test("sections come from the headings, and the checkboxes become the checklist", () => {
  const g = parseGuide([FILE, OTHER]);
  assert.deepEqual(g.sections.map((s) => s.name), ["Search phrases", "Interview prep", "Places", "Outreach steps"]);
  assert.deepEqual(g.daily.map((i) => i.text), ["Look at **Quillwork Jobs**", "Send one message"]);
  assert.deepEqual(g.daily[0]!.sites, [{ name: "Quillwork Jobs", url: "https://example.com/quillwork" }]);
  assert.deepEqual(g.once.map((i) => [i.text, i.done]), [["Write a headline", true], ["Fix the photo", false]]);
  assert.deepEqual(searchGuide(g.sections, "system DESIGN").map((s) => s.id), ["interview-prep"]);
  assert.deepEqual(parseGuide([""]).sections, []);
});

test("ticking changes one box and leaves every other byte alone", () => {
  const photo = parseGuide([FILE]).once[1]!;
  const ticked = tickInText(FILE, photo.key, true)!;
  assert.equal(ticked, FILE.replace("[ ] Fix the photo", "[x] Fix the photo"));
  assert.equal(tickInText(ticked, photo.key, false), FILE);
  assert.equal(tickInText(FILE, "nothing", true), undefined);
});

test("daily ticks last one day", () => {
  const kept = withTick(new Set(), "a", true, "2026-03-01");
  assert.deepEqual([[...ticksOn(kept, "2026-03-01")], [...ticksOn(kept, "2026-03-02")], [...ticksOn("broken", "2026-03-01")]], [["a"], [], []]);
  assert.deepEqual([...ticksOn(withTick(new Set(["a", "b"]), "a", false, "2026-03-01"), "2026-03-01")], ["b"]);
});

test("Markdown is escaped, and only safe links work", () => {
  const web = (s: string) => markdown(s, { links: "web" }).value;
  assert.match(web("<script>x</script> **bold** `a<b`"), /&lt;script&gt;x&lt;\/script&gt; <b>bold<\/b> <code>a&lt;b<\/code>/);
  assert.match(web("[**notes**](https://example.com/a_b)"), /<a href="https:\/\/example\.com\/a_b"[^>]*>notes<\/a>/);
  assert.doesNotMatch(web("[x](javascript:alert(1)) [y](data:text/html,1)"), /<a/);
  assert.match(web("```\n<b>\n```"), /<pre>&lt;b&gt;<\/pre><button type="button" class="small" data-copy>/);
  assert.match(web("- one\n- two\n\n1. three"), /<ul>.*one.*two.*<\/ul>[^]*<ol>.*three/s);
  // An answer from Claude may link to a job here and nowhere else.
  const app = markdown("[A job](/job/12) [out](https://evil.example/x) [in](/job/12/stage) https://evil.example", { links: "app" }).value;
  assert.deepEqual(app.match(/<a [^>]*>/g), ['<a href="/job/12">']);
});

let store: Store, app: App, base: string, dir: string, file: string;
const page = async (path: string) => (await fetch(base + path)).text();
const post = (body: Record<string, string>) => fetch(`${base}/checklist`, { method: "POST", body: new URLSearchParams({ csrf: app.csrf, ...body }), headers: { origin: base }, redirect: "manual" });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "guide-"));
  file = join(dir, "guide.md");
  writeFileSync(file, FILE);
  writeFileSync(join(dir, "outreach.md"), OTHER);
  store = new Store(":memory:");
  app = createApp({ store, config: normalizeConfig({ guide: { files: [file, join(dir, "outreach.md")] } }), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
after(() => {
  app.server.closeAllConnections();
  app.server.close();
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

test("the guide has a page of its own, searchable, read again on every visit", async () => {
  const first = await page("/guide");
  assert.match(first, /data-section="guide"/);
  assert.match(first, /<h2>Search phrases<\/h2>/);
  assert.match(await page("/guide?section=outreach-steps"), /One person at a time/);
  const found = await page("/guide?q=system+design");
  assert.match(found, /data-mark="system design"><h2>Interview prep/);
  assert.doesNotMatch(found, />Places<\/a>/);
  assert.match(await page("/guide?q=zebra"), /Nothing in the guide matches/);
  writeFileSync(file, FILE.replace("Try these:", "Try these first:"));
  assert.match(await page("/guide"), /Try these first:/);
  writeFileSync(file, FILE);
});

test("the checklist on Today keeps daily ticks here and one-time ticks in the file", async () => {
  const g = parseGuide([FILE]);
  const today = await page("/today");
  assert.match(today, /0 of 2 done today/);
  assert.match(today, /href="https:\/\/example\.com\/quillwork"/);
  assert.equal((await post({ kind: "daily", key: g.daily[0]!.key, on: "1" })).headers.get("location"), "/today#checklist");
  assert.match(await page("/today"), /1 of 2 done today/);
  assert.equal(readFileSync(file, "utf8"), FILE);
  assert.equal((await post({ kind: "once", key: g.once[1]!.key, on: "1" })).headers.get("location"), "/today?list=once#checklist");
  assert.equal(readFileSync(file, "utf8"), FILE.replace("[ ] Fix the photo", "[x] Fix the photo"));
  assert.equal((await fetch(`${base}/checklist`, { method: "POST", body: new URLSearchParams({ kind: "once", key: g.once[1]!.key, on: "" }), headers: { origin: base }, redirect: "manual" })).status, 403);
});

test("without guide files there is no Guide and no checklist", async () => {
  const other = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => other.server.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${(other.server.address() as AddressInfo).port}`;
  const today = await (await fetch(`${at}/today`)).text();
  assert.doesNotMatch(today, /data-section="guide"|id="checklist"/);
  other.server.closeAllConnections();
  other.server.close();
});
