import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeConfig, normalizeProfile } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { parsePeopleToday, peopleItems, peopleWeekText } from "../src/core/peopletoday.ts";
import { createApp, type App } from "../src/web/server.ts";
import { localDay } from "../src/core/day.ts";
import { raw } from "./helpers.ts";

const KEY = "k".repeat(43);
const SECRET = "made-up private note";

const TODAY = {
  week: { done: 2, goal: 5 },
  due: [
    { id: "sam-rivera", kind: "reply", title: "Sam Rivera wrote back <b>", why: "They asked when you are free.", due: null, href: "#p=sam-rivera" },
    { id: "x", kind: "constructor", title: "Say thanks", why: "", due: "2026-01-09", href: "javascript:alert(1)" },
    { id: "", title: "no id" },
    "junk",
  ],
  targets: [{ company: "Globex", done: 9, of: 5, next: "Ask for a chat", href: "#targets" }],
};

const CONTACTS = [
  { url: "https://profiles.example.com/sam-rivera", name: "Sam Rivera", company: "Globex", title: "Staff Engineer", activity: 72, tier: "Strong" },
  { name: "Lee Sample", company: "Initech" },
];
let contacts: unknown = CONTACTS;

interface Seen { method: string; url: string; headers: IncomingHttpHeaders; body: string }
let seen: Seen[] = [];
let folder: string;
let bridge: Server | undefined;
let starts = 0;
let peoplePage = "<h1>People</h1>";
let app: App;
let store: Store;
let port: number;

const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

/** Stands in for the people folder's own server. */
async function startBridge(): Promise<void> {
  bridge = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.headers["x-key"] !== KEY) return res.writeHead(403).end();
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const page = req.url === "/app/";
      if (req.url === "/app/api/today") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(TODAY));
      if (req.url === "/app/api/contacts") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ format: "job-autopilot-contacts/1", contacts }));
      if (req.url === "/app/unknown") return res.writeHead(404, { "content-type": "application/json" }).end('{"error":"unknown"}');
      res.writeHead(200, { "content-type": page ? "text/html; charset=utf-8" : "application/json; charset=utf-8", "access-control-allow-origin": "null", "set-cookie": "a=b" });
      res.end(page ? peoplePage : JSON.stringify({ note: SECRET, body }));
    });
  });
  const at = await listen(bridge);
  writeFileSync(join(folder, "generated", "bridge.js"), `window.NMAI_BRIDGE = {"port": ${at}, "key": "${KEY}"};\n`);
}
const stopBridge = () => new Promise<void>((r) => (bridge ? (bridge.closeAllConnections(), bridge.close(() => r())) : r()));

interface Answer { status: number; headers: IncomingHttpHeaders; text: string }
/** Plain HTTP, so a test can send the headers a browser would add by itself. */
function call(path: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: o.method ?? "GET", headers: { host: `127.0.0.1:${port}`, ...o.headers }, agent: false }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
    });
    req.on("error", reject);
    req.end(o.body);
  });
}
const own = () => ({ origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", "x-people": "1" });

before(async () => {
  folder = mkdtempSync(join(tmpdir(), "jap-people-"));
  mkdirSync(join(folder, "generated"));
  writeFileSync(join(folder, "bridge.py"), "");
  await startBridge();
  store = new Store(":memory:");
  app = createApp({
    store, config: normalizeConfig({ people: { folder } }), profile: normalizeProfile({}), resume: "", persist: false, notifier: async () => {},
    people: { start: () => (starts++, void startBridge()), startWaitMs: 3000 },
  });
  port = await listen(app.server);
});
after(async () => {
  app.server.closeAllConnections();
  app.server.close();
  await stopBridge();
  rmSync(folder, { recursive: true, force: true });
});
beforeEach(() => (seen = []));

test("the people page opens inside the app, with the app's own protections", async () => {
  const moved = await call("/people");
  assert.equal(moved.status, 302);
  assert.equal(moved.headers.location, "/people/");
  const r = await call("/people/", { headers: { "sec-fetch-site": "none", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", cookie: "x=y" } });
  assert.equal(r.status, 200);
  assert.match(r.text, /People/);
  assert.match(r.headers["content-type"]!, /text\/html/);
  assert.match(String(r.headers["content-security-policy"]), /frame-ancestors 'none'/);
  assert.equal(r.headers["cross-origin-resource-policy"], "same-origin");
  assert.equal(r.headers["cache-control"], "no-store");
  assert.equal(r.headers["access-control-allow-origin"], undefined);
  assert.equal(r.headers["set-cookie"], undefined);
  const got = seen[0]!;
  assert.equal(got.url, "/app/");
  assert.equal(got.headers["x-app-url"], `http://127.0.0.1:${port}/people/`);
  assert.equal(got.headers.cookie, undefined);
  assert.equal(got.headers.origin, undefined);
});

test("the people page is drawn inside the app's own menu, and only where it asks for it", async () => {
  const plain = peoplePage;
  peoplePage = `<main><!--shell:menu--><nav>Their own menu</nav><!--/shell--><!--shell:settings--><!--/shell--><h1>Sam & $& Rivera</h1><!--shell:actions--><!--/shell--><!--shell:constructor-->kept<!--/shell--></main>`;
  try {
    const r = await call("/people/");
    assert.doesNotMatch(r.text, /Their own menu/);
    assert.match(r.text, /<a href="\/people" title="People" data-section="people" data-hue="people" class="on" aria-current="page">/);
    for (const href of ["/today", "/", "/pipeline", "/companies", "/insights", "/profile"]) assert.ok(r.text.includes(`<a href="${href}" title=`), href);
    assert.match(r.text, /<div id="settingstabs" data-hue="settings" hidden>/);
    assert.match(r.text, /class="tab on" href="\/people\/#data" aria-current="true">People and LinkedIn data/);
    assert.match(r.text, /class="button" href="\/call"/);
    assert.ok(r.text.includes("<h1>Sam & $& Rivera</h1>") && r.text.includes("kept"));
    // The page names files it needs; each must be there.
    for (const file of ["/static/shell.css", "/static/menu.js"]) {
      assert.ok(r.text.includes(`"${file}"`));
      assert.equal((await call(file)).status, 200);
    }
    // Anything but the page itself is never touched.
    assert.match((await call("/people/main.js")).text, new RegExp(SECRET));
  } finally {
    peoplePage = plain;
  }
  const settings = await call("/settings/people");
  assert.match(settings.text, /href="\/people\/#data"/);
  assert.match(settings.text, /data-section="settings" data-hue="settings" class="on"/);
  const found = JSON.parse((await call("/find?q=follow-ups", { headers: { accept: "application/json" } })).text) as { href: string }[];
  assert.ok(found.some((h) => h.href === "/people/#followups"));
});

test("reads and saves pass through unchanged, and errors keep their status", async () => {
  const read = await call("/people/api/notes?since=3", { headers: { "sec-fetch-site": "same-origin" } });
  assert.match(read.text, new RegExp(SECRET));
  assert.equal(seen[0]!.url, "/app/api/notes?since=3");
  const body = JSON.stringify({ note: "é ok", big: "x".repeat(2_000_000) });
  const saved = await call("/people/api/notes", { method: "POST", headers: own(), body });
  assert.equal(saved.status, 200);
  assert.equal(seen[1]!.body, body);
  assert.equal((await call("/people/unknown")).status, 404);
  assert.ok(!saved.text.includes(KEY));
});

test("another website can neither read the people pages nor change anything", async () => {
  const evil = "http://127.0.0.1:9999";
  const tries: [string, Parameters<typeof call>[1]][] = [
    ["/people/main.js", { headers: { "sec-fetch-site": "same-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script" } }],
    ["/people/api/data", { headers: { origin: evil, "sec-fetch-site": "same-site", "sec-fetch-mode": "cors" } }],
    ["/people/api/data", { headers: { origin: evil } }],
    ["/people/api/data", { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } }],
    ["/people/", { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" } }],
    ["/people/api/notes", { method: "POST", headers: { ...own(), origin: evil }, body: "{}" }],
    ["/people/api/notes", { method: "POST", headers: { ...own(), "sec-fetch-site": "cross-site" }, body: "{}" }],
    ["/people/api/notes", { method: "POST", headers: { ...own(), "content-type": "text/plain" }, body: "{}" }],
    ["/people/api/notes", { method: "POST", headers: { ...own(), "x-people": "" }, body: "{}" }],
    ["/people/api/notes", { method: "POST", headers: { "content-type": "application/json", "x-people": "1" }, body: "{}" }],
    ["/people/api/notes", { method: "OPTIONS", headers: { origin: evil, "access-control-request-headers": "x-people" } }],
    ["/people/api/notes", { method: "DELETE", headers: own() }],
  ];
  for (const [path, o] of tries) {
    const r = await call(path, o);
    assert.equal(r.status, 403, `${o?.method ?? "GET"} ${path} ${JSON.stringify(o?.headers)}`);
    assert.ok(!r.text.includes(SECRET));
    assert.equal(r.headers["access-control-allow-origin"], undefined);
  }
  // A name an attacker points at this computer.
  assert.equal((await call("/people/api/data", { headers: { host: `evil.example.com:${port}` } })).status, 421);
  assert.equal(seen.length, 0);
});

test("the page always opens at one address, where unsaved changes wait", async () => {
  const r = await call("/people/", { headers: { host: `localhost:${port}` } });
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, `http://127.0.0.1:${port}/people/`);
});

test("what the people pages say is checked, and stored entries never name anyone", () => {
  const p = parsePeopleToday(TODAY);
  assert.equal(p.due.length, 2);
  assert.equal(p.due[1]!.href, "");
  assert.deepEqual([p.targets[0]!.done, p.targets[0]!.of], [5, 5]);
  const items = peopleItems(p, "2026-01-08");
  assert.equal(items[0]!.go.href, "/people/#p=sam-rivera");
  assert.equal(items[0]!.tag, "Reply");
  assert.equal(items[1]!.tag, "Keep in touch in 1 day");
  assert.ok(items[0]!.rank < items[1]!.rank);
  assert.match(items[0]!.key, /^person:[0-9a-f]{16}$/);
  assert.equal(peopleWeekText(p), "2 of 5 messages this week.");
  assert.match(peopleWeekText(parsePeopleToday({ ...TODAY, at: "2026-01-08T10:00:00Z" }))!, /As of Jan \d+, .*when People was last open\.$/);
  for (const bad of [null, [], "x", { due: "x", week: 3 }]) assert.deepEqual(parsePeopleToday(bad), { at: undefined, week: undefined, due: [], targets: [] });
  assert.deepEqual(peopleItems(undefined, "2026-01-08"), []);
});

test("Today mixes people with jobs, and Companies shows the ones being worked on", async () => {
  const today = await call("/today");
  assert.match(today.text, /Sam Rivera wrote back &lt;b&gt;/);
  assert.match(today.text, /2 of 5 messages this week/);
  assert.match(today.text, /href="\/people\/#p=sam-rivera"/);
  assert.ok(seen.every((r) => r.headers["x-app-url"] === undefined));
  const key = /name="key" value="(person:[0-9a-f]+)"/.exec(today.text)![1]!;
  const csrf = /name="csrf" value="([^"]+)"/.exec(today.text)![1]!;
  await call("/today/done", { method: "POST", headers: { origin: `http://127.0.0.1:${port}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf, key, how: "done" }).toString() });
  assert.doesNotMatch((await call("/today")).text, /<h2 class="big">Sam Rivera/);
  assert.match((await call("/companies")).text, /Ask for a chat/);
});

test("someone just handled in People leaves Today on the next load", async () => {
  const all = TODAY.due;
  assert.match((await call("/today")).text, /Say thanks/);
  TODAY.due = [];
  try {
    await call("/people/api/notes", { method: "POST", headers: own(), body: "{}" });
    assert.doesNotMatch((await call("/today")).text, /Say thanks/);
  } finally {
    TODAY.due = all;
    await call("/people/api/notes", { method: "POST", headers: own(), body: "{}" });
  }
});

test("the contacts follow the people pages, and a missing or empty list changes nothing", async () => {
  const names = () => store.connections().map((c) => c.name);
  const change = async (to: unknown) => {
    contacts = to;
    await call("/people/api/notes", { method: "POST", headers: own(), body: "{}" });
    return (await call("/companies")).text;
  };
  try {
    const page = await change(CONTACTS);
    assert.deepEqual(names(), ["Lee Sample", "Sam Rivera"]);
    assert.match(page, /id="contacts"[\s\S]*fills itself from <a href="\/people\/#people">People/);
    assert.doesNotMatch(page, /action="\/contacts\//);
    // An address kept from an earlier list isn't lost when the new one has none.
    store.importContacts([{ ...store.connections()[1]!, email: "sam@example.com" }], "csv");
    for (const nothing of [[], null, "x", [{ name: "" }]]) await change(nothing);
    assert.deepEqual(names(), ["Lee Sample", "Sam Rivera"]);
    await change(CONTACTS.slice(0, 1));
    assert.deepEqual(store.connections().map((c) => [c.name, c.email]), [["Sam Rivera", "sam@example.com"]], "someone muted there leaves here too");
    const csrf = /name="csrf" value="([^"]+)"/.exec(page)![1]!;
    for (const path of ["/contacts/import", "/contacts/remove"]) {
      const r = await call(path, { method: "POST", headers: { origin: `http://127.0.0.1:${port}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf, confirm: "yes", replace: "yes", csv: "Name,Company\nPat Example,Globex" }).toString() });
      assert.equal(r.status, 303);
    }
    assert.deepEqual(names(), ["Sam Rivera"]);
    assert.match((await call("/settings/people")).text, /1 contact are|1 contact is|1 contact /);
  } finally {
    await change(CONTACTS);
  }
});

test("a job page opens the longer draft in People, for that person and job", async () => {
  await call("/companies");
  store.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1", company: "Globex", title: "ML Engineer", url: "https://example.com/jobs/1" })] });
  const id = store.listJobs({})[0]!.id;
  const page = (await call(`/job/${id}`)).text;
  const link = /href="(\/people\/#people&amp;ask=[^"]+)"[^>]*>Write to Sam</.exec(page)![1]!.replaceAll("&amp;", "&");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(link.split("#people&")[1])), { ask: "https://profiles.example.com/sam-rivera", job: String(id), title: "ML Engineer", at: "Globex", url: "https://example.com/jobs/1" });
  assert.doesNotMatch(page, /Referral note/);
  assert.match(page, /I asked Sam</);
});

test("a save too big to hold is refused", async () => {
  const r = await call("/people/api/notes", { method: "POST", headers: { ...own(), "content-length": String(13 * 1024 * 1024) }, body: "" }).catch(() => undefined);
  if (r) assert.equal(r.status, 413);
  assert.equal(seen.length, 0);
});

test("the people server is started once when it isn't running, and a failure says so plainly", async () => {
  await stopBridge();
  bridge = undefined;
  starts = 0;
  const both = await Promise.all([call("/people/"), call("/people/api/ping")]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(starts, 1);

  const none = createApp({
    store: new Store(":memory:"), config: normalizeConfig({ people: { folder: join(folder, "missing") } }), profile: normalizeProfile({}), resume: "", persist: false, notifier: async () => {},
    people: { start: () => assert.fail("nothing to start"), startWaitMs: 50 },
  });
  const was = port;
  port = await listen(none.server);
  try {
    const page = await call("/people/");
    assert.equal(page.status, 502);
    assert.match(page.text, /people pages didn't start/);
    assert.match(page.text, /href="\/settings\/people"/);
    const api = await call("/people/api/data");
    assert.equal(api.status, 502);
    assert.match(JSON.parse(api.text).error, /aren't running/);
  } finally {
    none.server.closeAllConnections();
    none.server.close();
    port = was;
  }
});

test("without a people folder there is no People page", async () => {
  const plain = createApp({ store: new Store(":memory:"), config: normalizeConfig({}), profile: normalizeProfile({}), resume: "", persist: false, notifier: async () => {} });
  const was = port;
  port = await listen(plain.server);
  try {
    assert.equal((await call("/people/")).status, 404);
    assert.doesNotMatch((await call("/profile")).text, /href="\/people/);
    assert.match((await call("/profile")).text, /href="\/settings\/people"/);
  } finally {
    plain.server.closeAllConnections();
    plain.server.close();
    port = was;
  }
});

test("the people pages read and change the app's own stages, and can take a change back", async () => {
  store.upsertListing({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "stage-1", company: "Initech", title: "Platform Engineer", url: "https://example.com/jobs/stage-1" })] });
  const id = store.listJobs({}).find((j) => j.title === "Platform Engineer")!.id;
  const post = (body: unknown) => call("/people/stages", { method: "POST", headers: own(), body: JSON.stringify(body) });
  const mine = (a: Answer) => (JSON.parse(a.text) as { jobs: { id: number }[] }).jobs.find((j) => j.id === id);

  const first = await call("/people/stages", { headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(first.status, 200);
  assert.equal((JSON.parse(first.text) as { labels: Record<string, string> }).labels.ghosted, "No response");
  assert.deepEqual((JSON.parse(first.text) as { countries: string[] }).countries, ["US"]);
  assert.equal(mine(first), undefined);

  const today = localDay();
  const moved = await post({ id, stage: "applied" });
  assert.deepEqual(mine(moved), { id, stage: "applied", on: today, appliedOn: today, title: "Platform Engineer", company: "Initech", location: store.getJob(id)!.locationText, url: "https://example.com/jobs/stage-1" });
  assert.equal(store.getJob(id)!.stage, "applied");
  assert.ok(store.application(id)!.nextActionAt, "the follow-up is planned, as when it is moved in the app");
  const undo = (JSON.parse(moved.text) as { undo: number }).undo;
  assert.equal(mine(await post({ undo })), undefined);
  assert.equal(store.getJob(id)!.stage, null);
  assert.equal((await post({ undo })).status, 400, "only once");

  for (const bad of [{ id, stage: "Applied" }, { id: 999_999, stage: "saved" }, { id: `${id}`, stage: "saved" }, { undo: 0 }, null]) assert.equal((await post(bad)).status, 400);
  for (const headers of [{ ...own(), origin: "https://evil.example" }, { ...own(), "x-people": "" }]) assert.equal((await call("/people/stages", { method: "POST", headers, body: JSON.stringify({ id, stage: "saved" }) })).status, 403);
  assert.equal(store.getJob(id)!.stage, null);
  assert.ok(!seen.some((r) => r.url.includes("stages")), "the folder's own server never hears of it");

  const form = await call("/jobs/add?title=Data%20Engineer&company=Quillwork&url=https%3A%2F%2Fexample.com%2Fj%2F1");
  assert.match(form.text, /value="Data Engineer"/);
  assert.match(form.text, /value="Quillwork"/);
});
