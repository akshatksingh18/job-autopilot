import { addDays, localDay } from "../src/core/day.ts";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Store } from "../src/db/store.ts";
import { createApp, type App } from "../src/web/server.ts";
import { normalizeConfig } from "../src/config.ts";
import { PROFILE, raw } from "./helpers.ts";
import { pageLinks } from "../src/web/layout.ts";
import { withDefaults } from "../src/core/search.ts";
import type { AiRequest } from "../src/ai/claude.ts";
import type { Notice } from "../src/notify.ts";
import { LcaAggregate } from "../src/sources/lca.ts";
import { parseContacts } from "../src/core/contacts.ts";
import { employerKeys } from "../src/sources/h1b.ts";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const notices: Notice[] = [];

const aiCalls: AiRequest[] = [];
async function fakeAi(req: AiRequest): Promise<unknown> {
  aiCalls.push(req);
  const props = (req.schema as { properties: Record<string, unknown> }).properties;
  if ("mustHave" in props) return { mustHave: ["Python", "Rust"], niceToHave: [], mustSkills: ["Python", "Rust"], niceSkills: [], minYears: 2, degree: null, sponsorship: "offered", clearance: false, travel: null, onCall: false, summary: "Builds models." };
  if ("focus" in props)
    return {
      focus: ["model serving"],
      questions: [{ question: "How do you ship models?", kind: "technical", basis: "machine learning" }, { question: "Tell me about a hard call", kind: "behavioral", basis: "not in the posting text" }],
      stories: [{ requirement: "Python", point: "Shipped PyTorch models used by 3 teams", evidence: "Shipped PyTorch models used by 3 teams" }],
      gaps: [{ requirement: "Rust", approach: "Say you have not used it in production." }],
      askThem: ["What does the first quarter look like?"],
    };
  if ("subject" in props && !("claims" in props)) return { subject: "About the offer", paragraphs: ["I am excited to join.", "Could we get to $160,000 base, or $175,000?"] };
  if ("subject" in props) return { subject: "Thank you", paragraphs: ["Thanks for <b>the chat</b>.", "I shipped models used by 7 teams."], claims: [] };
  if ("items" in props)
    return {
      items: [
        { id: "b0.i1", text: "Python daily", requirement: "Python" },
        { id: "b0.i0", text: "Shipped PyTorch models used by 3 teams, cutting latency 90%", requirement: null },
      ],
      gaps: ["Rust"],
    };
  if ("paragraphs" in props) return { paragraphs: ["I shipped the PyTorch models that three of our product teams use.", "I am a perfect fit."], claims: [] };
  return { answers: [{ question: "Why us?", answer: "I like robots.", basis: "answer bank", evidence: "I like robots" }, { question: "Expected salary?", answer: "$500k", basis: "resume", evidence: "x" }] };
}

let base = "";
let csrf = "";
let store: Store;
let close: () => void;
let app: App;
const tailoredDir = mkdtempSync(`${tmpdir()}/jap-tailored-`);

before(async () => {
  store = new Store(":memory:");
  store.upsertListing({
    listingKey: "greenhouse:acme",
    complete: true,
    jobs: [
      raw({ externalId: "1", title: "ML Engineer <script>alert(1)</script>", descriptionText: "Python. We sponsor H-1B visas.", url: "javascript:alert(1)" }),
      raw({ externalId: "2", title: "Data Scientist", descriptionText: "We will not sponsor visas." }),
    ],
  });
  store.rescoreAll(PROFILE);
  app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, ai: fakeAi, notifier: async (n) => void notices.push(n), tailoredDir });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  csrf = app.csrf;
  close = () => app.server.close();
});

after(() => {
  close();
  store.close();
  rmSync(tailoredDir, { recursive: true, force: true });
});

const post = (path: string, body: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(body) });

test("inbox renders, escapes titles and sends security headers", async () => {
  const res = await fetch(`${base}/?view=all`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy") ?? "", /script-src 'self'/);
  const body = await res.text();
  assert.ok(body.includes("ML Engineer &lt;script&gt;"));
  assert.ok(!body.includes("<script>alert(1)"));
  assert.ok(body.includes("Data Scientist"));
});

test("job page neutralises non-http links and shows the score breakdown", async () => {
  const [job] = store.listJobs({ text: "ML Engineer" });
  const res = await fetch(`${base}/job/${job!.id}`);
  const body = await res.text();
  assert.ok(!body.includes("javascript:alert"));
  assert.match(body, /Why it/);
  assert.match(body, /Sponsors/i);
  assert.equal((await fetch(`${base}/job/99999`)).status, 404);
});

test("the referrer policy lets the browser name the app as the origin of its own forms", async () => {
  // Under "no-referrer" a browser posts a form with "Origin: null", which is refused below.
  assert.equal((await fetch(`${base}/`)).headers.get("referrer-policy"), "same-origin");
  assert.equal((await post("/inbox/seen", { csrf, back: "/" }, { origin: "null" })).status, 403);
});

test("POST requires the CSRF token and a same-origin Origin", async () => {
  const [job] = store.listJobs({ text: "Data Scientist" });
  assert.equal((await post(`/job/${job!.id}/stage`, { stage: "saved" })).status, 403);
  assert.equal((await post(`/job/${job!.id}/stage`, { stage: "saved", csrf }, { origin: "https://evil.example" })).status, 403);
  // A tab open since before a restart goes back to its page, which says so; nothing is changed.
  const from = (referer: string, path: string, body: string) =>
    new Promise<unknown[]>((done, fail) => {
      // fetch sets its own sec-fetch-mode.
      const headers = { origin: base, referer, "sec-fetch-mode": "navigate" };
      request(`${base}${path}`, { method: "POST", headers }, (r) => done([r.resume().statusCode, r.headers.location])).on("error", fail).end(body);
    });
  const old = (referer: string) => from(referer, `/job/${job!.id}/stage`, "stage=saved&csrf=old");
  assert.deepEqual(await old(`${base}/job/${job!.id}?from=x`), [303, `/job/${job!.id}?from=x`]);
  assert.equal(store.application(job!.id), undefined);
  assert.match(await (await fetch(`${base}/today`)).text(), /data-refused>The app restarted after this page was opened/);
  assert.deepEqual(await old("https://evil.example/today"), [403, undefined]);
  // So does a form that cannot be saved as it was filled in.
  assert.deepEqual(await from(`${base}/searches?edit=1`, "/searches/save", `name=&csrf=${csrf}`), [303, "/searches?edit=1"]);
  assert.match(await (await fetch(`${base}/searches`)).text(), /data-refused>A search needs a name/);
  assert.deepEqual(await from("https://evil.example/today", "/searches/save", `name=&csrf=${csrf}`), [400, undefined]);
  const ok = await post(`/job/${job!.id}/stage`, { stage: "applied", csrf, back: "//evil.example/" }, { origin: base });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("location"), "/");
  assert.equal(store.application(job!.id)?.stage, "applied");
});

test("foreign Host headers are refused (DNS rebinding)", async () => {
  const { request } = await import("node:http");
  const status = await new Promise<number>((resolve, reject) => {
    const u = new URL(base);
    const req = request({ host: u.hostname, port: u.port, path: "/", headers: { host: "attacker.example" } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(status, 421);
});

test("saved searches, boards and profile round-trip through forms", async () => {
  assert.equal((await post("/searches/save", { csrf, name: "Remote ML", titleKeywords: "ml, machine learning", minScore: "10", enabled: "on", closingSoon: "on" })).status, 303);
  const s = store.listSearches().find((x) => x.name === "Remote ML");
  assert.equal(s?.spec.closingSoon, true);
  assert.deepEqual(s?.spec.titleKeywords, ["ml", "machine learning"]);
  assert.equal((await fetch(`${base}/searches`)).status, 200);

  assert.equal((await post("/boards/add", { csrf, ats: "lever", token: "bad token!" })).status, 400);
  assert.equal((await post("/boards/add", { csrf, ats: "lever", token: "acme" })).status, 303);
  assert.match(await (await fetch(`${base}/sources`)).text(), /lever:acme/);
  store.pauseService("lever");
  assert.match(await (await fetch(`${base}/sources`)).text(), /Lever asked for fewer requests, so it is left alone until [A-Z][a-z]{2} \d/);
  store.endPause("lever");
  assert.doesNotMatch(await (await fetch(`${base}/sources`)).text(), /asked for fewer requests/);

  const res = await post("/profile", { csrf, targetTitles: "Data Scientist", skills: "Python | py *2\nSQL", remote: "only", countries: "US", seniority: "mid", needsSponsorship: "on" });
  assert.equal(res.status, 303);
  const page = await (await fetch(`${base}/profile`)).text();
  assert.match(page, /Python \| py \*2/);
  assert.equal((await fetch(`${base}/pipeline`)).status, 200);
  assert.equal((await fetch(`${base}/static/app.css`)).headers.get("content-type"), "text/css; charset=utf-8");
});

test("companies page, H-1B history and new-since-last-visit markers", async () => {
  let page = await (await fetch(`${base}/companies`)).text();
  assert.match(page, /Acme Robotics/);
  assert.match(page, /Load H-1B employer data/);

  store.importH1b([
    { year: 2023, employer: "ACME ROBOTICS INC", initial: 7, continuing: 20, denials: 0, naics: "54", state: "NY", city: null },
    { year: 2023, employer: "GLOBEX SOFTWARE LLC", initial: 90, continuing: 300, denials: 1, naics: "51", state: "CA", city: null },
  ]);
  store.rescoreAll(PROFILE);
  page = await (await fetch(`${base}/companies`)).text();
  assert.match(page, /FY2023: 7 new/);
  assert.match(page, /GLOBEX SOFTWARE LLC/);
  assert.ok(!/Find board<\/a><\/td><\/tr>\s*<tr><td>ACME/.test(page));
  assert.match(page, /discover=globex\+software/);

  const [job] = store.listJobs({ text: "Data Scientist" });
  const jobPage = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(jobPage, /H-1B history/);
  assert.match(jobPage, /FY2023/);

  const sources = await (await fetch(`${base}/sources`)).text();
  assert.match(sources, /<option value="workable">Workable<\/option>/);
  assert.match(sources, /FY2023/);
  assert.equal((await post("/boards/add", { csrf, ats: "recruitee", token: "Bad_Token" })).status, 400);

  // A job first seen after the marker shows as new until "Mark all seen".
  store.setMeta("inbox_seen_at", "2000-01-01T00:00:00.000Z");
  assert.match(await (await fetch(`${base}/?view=all`)).text(), /Mark all seen/);
  assert.equal((await post("/inbox/seen", { csrf, back: "/" }, { origin: base })).status, 303);
  assert.ok(!(await (await fetch(`${base}/?view=all`)).text()).includes("Mark all seen"));
});

test("insights page, exports and employer alias form", async () => {
  const [job] = store.listJobs({ text: "Data Scientist", includeInactive: true, stages: ["applied"] });
  assert.ok(job);
  const ins = await (await fetch(`${base}/insights`)).text();
  assert.match(ins, /Heard back/);
  assert.match(ins, /By sponsorship signal/);

  const ics = await fetch(`${base}/export/follow-ups.ics`);
  assert.equal(ics.headers.get("content-type"), "text/calendar; charset=utf-8");
  assert.match(await ics.text(), /BEGIN:VCALENDAR/);
  const csv = await fetch(`${base}/export/applications.csv`);
  assert.match(csv.headers.get("content-disposition") ?? "", /attachment/);
  assert.match(await csv.text(), /^company,title,stage/);

  assert.equal((await post(`/job/${job.id}/alias`, { csrf, employer: "Globex Software LLC" }, { origin: base })).status, 303);
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /GLOBEX SOFTWARE LLC/);
  assert.match(page, /by your alias/);
  assert.match(page, /Work authorisation[\s\S]*GLOBEX SOFTWARE LLC/, "the score is worked out again with the new name");
  assert.equal((await post(`/job/${job.id}/alias`, { csrf, employer: "" }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/job/${job.id}`)).text(), /ACME ROBOTICS INC/);
});

test("insights shows what each watched board has led to", async () => {
  assert.equal((await post("/boards/add", { csrf, ats: "greenhouse", token: "acme", company: "Acme Robotics" }, { origin: base })).status, 303);
  const ins = await (await fetch(`${base}/insights`)).text();
  assert.match(ins, /What each board and feed has led to[\s\S]*Acme Robotics/);
  assert.equal((await post("/boards/remove", { csrf, key: "greenhouse:acme" }, { origin: base })).status, 303);
});

test("materials page, answer bank and Claude settings", async () => {
  const page = await (await fetch(`${base}/materials`)).text();
  assert.match(page, /Claude drafts/);
  assert.match(page, /subscription/);
  assert.equal((await post("/materials/resume", { csrf, resume: "Experience\n- Shipped PyTorch models used by 3 teams.\n- Python daily." }, { origin: base })).status, 303);
  assert.equal((await post("/materials/answer", { csrf, question: "Why this company?", answer: "I like robots and Python." }, { origin: base })).status, 303);
  assert.equal(store.answerBank().length, 1);
  assert.equal((await post("/materials/ai", { csrf, enabled: "on", model: "opus" }, { origin: base })).status, 303);
  const after = await (await fetch(`${base}/materials`)).text();
  assert.match(after, /Why this company\?/);
  assert.match(after, /<option selected>opus<\/option>/);
});

test("application kit drafts are checked, and sent records are permanent", async () => {
  const [job] = store.listJobs({ text: "Data Scientist" });
  const id = job!.id;
  assert.equal((await post(`/job/${id}/kit/requirements`, { csrf }, { origin: base })).status, 303);
  assert.equal((await post(`/job/${id}/kit/tailor`, { csrf }, { origin: base })).status, 303);
  assert.equal((await post(`/job/${id}/kit/answers`, { csrf, questions: "1. Why us?\n2. Expected salary?" }, { origin: base })).status, 303);
  assert.ok(aiCalls[0]!.prompt.includes("<posting"));
  assert.match(store.getJob(id)!.score!.parts.find((p) => p.key === "skills")!.detail, /Claude read: 1\/2 must-have skills; not in your skills: Rust/, "reading requirements re-scores the job");
  assert.ok(aiCalls[1]!.prompt.includes("<resume>"));
  const body = await (await fetch(`${base}/job/${id}`)).text();
  assert.match(body, /Fit your resume to it/);
  assert.match(body, /gap<\/span> Rust/);
  assert.match(body, /Tailored resume/);
  assert.match(body, /Kept your wording<\/b> because it adds the number 90%/);
  assert.match(body, /moved up/);
  assert.ok(!body.includes("Download PDF"), "a text resume has no PDF");
  const md = await fetch(`${base}/job/${id}/tailored/source`);
  assert.equal(md.status, 200);
  assert.match(md.headers.get("content-disposition") ?? "", /^attachment; filename="Resume - .+\.md"$/);
  assert.equal(await md.text(), "Experience\n- Python daily\n- Shipped PyTorch models used by 3 teams.");
  assert.equal((await fetch(`${base}/job/${id}/tailored/pdf`)).status, 404);
  assert.equal((await post(`/job/${id}/tailored/version`, { csrf }, { origin: base })).status, 303);
  const saved = store.resumeVersions();
  assert.deepEqual(saved.map((v) => [v.name, v.content.split("\n")[1]]), [["Acme Robotics · Data Scientist", "- Python daily"]]);
  store.deleteResumeVersion(saved[0]!.id);
  assert.match(body, /Answer this one yourself/);
  assert.ok(!body.includes("$500k"));
  const out = store.kitOutputs(id);
  assert.ok(out.requirements && out.tailor && out.answers);
  assert.equal((await post(`/job/${id}/sent`, { csrf, kind: "resume", content: "• Shipped PyTorch models", markApplied: "on" }, { origin: base })).status, 303);
  assert.equal(store.sentMaterials(id).length, 1);
  assert.equal(store.application(id)?.stage, "applied");
  assert.throws(() => store.db.prepare("update sent_materials set content = 'x'").run(), /permanent record/);
  assert.equal((await post(`/job/${id}/sent`, { csrf, kind: "../../etc", content: "x" }, { origin: base })).status, 400);
});

test("resume versions tag sent records and split insights", async () => {
  assert.equal((await post("/materials/version", { csrf, name: "ML infra", content: "" }, { origin: base })).status, 303);
  const [v] = store.resumeVersions();
  assert.equal(v!.name, "ML infra");
  assert.match(v!.content, /Shipped PyTorch models/, "an empty version starts from the master resume");
  assert.equal((await post("/materials/version", { csrf, name: "ML infra", content: "dup" }, { origin: base })).status, 400);
  const [job] = store.listJobs({ text: "Data Scientist" });
  assert.match(await (await fetch(`${base}/job/${job!.id}`)).text(), /<option>ML infra<\/option>/);
  assert.equal((await post(`/job/${job!.id}/sent`, { csrf, kind: "resume", content: "full resume", version: "ML infra" }, { origin: base })).status, 303);
  assert.equal((await post(`/job/${job!.id}/sent`, { csrf, kind: "other", content: "y", version: "made up" }, { origin: base })).status, 303);
  assert.deepEqual(store.sentMaterials(job!.id).map((s) => s.version).sort(), [null, null, "ML infra"].sort());
  assert.match(await (await fetch(`${base}/insights`)).text(), /By resume version[\s\S]*ML infra/);
  assert.equal((await post("/materials/version", { csrf, id: String(v!.id), delete: "1" }, { origin: base })).status, 303);
  assert.equal(store.resumeVersions().length, 0);
  assert.ok(store.sentMaterials(job!.id).some((s) => s.version === "ML infra"), "sent records keep the name");
});

test("LCA pay panel and notification settings", async () => {
  const [job] = store.listJobs({ text: "Data Scientist" });
  let page = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(page, /Load employer visa filings/);
  assert.match(await (await fetch(`${base}/sources`)).text(), /Download the newest year<[\s\S]*From the U\.S\. Labor Department/);

  const agg = new LcaAggregate();
  for (const wage of [120000, 130000, 140000])
    agg.add({ employer: "ACME ROBOTICS INC", keys: employerKeys("ACME ROBOTICS INC"), title: "Senior Data Scientist", soc: "15-2051", city: "New York", state: "NY", wage, pw: 110000, level: "II", visa: "H-1B", year: 2026, hire: wage < 140000 });
  agg.add({ employer: "Quillwork Inc", keys: employerKeys("Quillwork Inc"), title: "Data Scientist", soc: "15-2051", city: "", state: "TX", wage: 150000, pw: null, level: "", visa: "H-1B", year: 2026, hire: true });
  store.importLca(agg);
  store.setLcaQuarters({ 2026: [1, 2] });
  store.rescoreAll(PROFILE);
  page = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(page, /Pay on file/);
  assert.match(page, /3 similar filings \(NY\)/);
  assert.match(page, /\$130,000/);
  assert.match(page, /mostly level II/);
  assert.match(await (await fetch(`${base}/sources`)).text(), /Employer visa filings[\s\S]*FY2026[\s\S]*1, 2[\s\S]*Check for newer filings/);
  assert.match(page, /3 visa filings in FY2026, 2 to hire someone new/);
  assert.match(page, /not that a visa was granted/);

  const companies = await (await fetch(`${base}/companies`)).text();
  assert.match(companies, /Filed to hire 2 in FY/);
  assert.match(companies, /Sponsoring roles like yours[\s\S]*Quillwork Inc[\s\S]*Find board/);
  assert.match(companies, /Job boards you could follow[\s\S]*Look up all of them/);

  // The search runs behind the page; its finds are followed, or turned down, by the user.
  const find = { ats: "ashby", jobs: 3, fits: 1, bestTitle: "Data Scientist", bestScore: 71, proof: "place" } as const;
  store.saveBoardFind({ key: "quillwork", name: "Quillwork Inc", hires: 1, board: { ...find, token: "quillwork", company: "Quillwork" } });
  store.saveBoardFind({ key: "initech", name: "Initech LLC", hires: 1, board: { ...find, token: "initech", company: "Initech", proof: "name" } });
  const finds = await (await fetch(`${base}/companies`)).text();
  assert.match(finds, /value="quillwork" checked> <strong>Quillwork/);
  assert.match(finds, /value="initech" > <strong>Initech/);
  assert.match(finds, /1 of 3 open jobs likely fit, best: Data Scientist \(71\)/);
  assert.equal((await post("/companies/boards", { follow: "quillwork" }, { origin: base })).status, 403);
  assert.equal((await post("/companies/boards", { csrf, refuse: "initech" }, { origin: base })).status, 303);
  assert.equal((await post("/companies/boards", { csrf, follow: "quillwork" }, { origin: base })).status, 303);
  const after = await (await fetch(`${base}/companies`)).text();
  assert.match(after, /Following 1 more company\./);
  assert.doesNotMatch(after, /name="follow"/);
  assert.match(await (await fetch(`${base}/sources`)).text(), /ashby:quillwork/);

  assert.equal((await post("/notify", { csrf, enabled: "on" }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/sources`)).text(), /Notifications are on/);
  assert.equal((await post("/notify", { csrf, test: "1" }, { origin: base })).status, 303);
  assert.equal(notices.length, 1);
  assert.match(await (await fetch(`${base}/sources`)).text(), /Sent a test notification/);
  assert.equal((await post("/notify", { csrf }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/sources`)).text(), /Notifications are off/);
});

test("fill API needs the pairing token and returns the job's checked answers", async () => {
  const materials = await (await fetch(`${base}/materials`)).text();
  const token = /Pairing token <input value="([^"]+)"/.exec(materials)?.[1] ?? "";
  assert.ok(token.length >= 20);
  const page = "https://job-boards.greenhouse.io/acme/jobs/2";
  const api = (t?: string) => fetch(`${base}/api/fill?url=${encodeURIComponent(page)}`, { headers: t ? { authorization: `Bearer ${t}` } : {} });
  assert.equal((await api()).status, 401);
  assert.equal((await api("wrong")).status, 401);
  const res = await api(token);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  const pack = (await res.json()) as { job: { title: string } | null; answers: { question: string; from: string }[]; workAuth: { needsSponsorship: boolean } };
  assert.equal(pack.job?.title, "Data Scientist");
  assert.deepEqual(pack.answers.filter((a) => a.from === "job").map((a) => a.question), ["Why us?"], "unchecked drafts are left out");
  assert.equal(pack.workAuth.needsSponsorship, PROFILE.needsSponsorship);
  assert.equal((pack as unknown as { heard: string }).heard, "Company careers page");
  const other = (await (await fetch(`${base}/api/fill?url=${encodeURIComponent("https://example.com/")}`, { headers: { authorization: `Bearer ${token}` } })).json()) as { job: unknown };
  assert.equal(other.job, null);
  assert.equal((other as { heard?: unknown }).heard, null);
  assert.equal((await post("/materials/fill-token", { csrf }, { origin: base })).status, 303);
  assert.equal((await api(token)).status, 401, "a new token disconnects the old one");
});

test("profile form saves contact details and work authorisation", async () => {
  const form: Record<string, string> = { csrf, targetTitles: "ML Engineer", remote: "ok", countries: "US", authorizedToWork: "yes", c_firstName: "Sam", c_email: "sam@example.com", c_noticePeriod: "Two weeks", c_startDate: "2999-01-15" };
  assert.equal((await post("/profile", form, { origin: base })).status, 303);
  const body = await (await fetch(`${base}/profile`)).text();
  assert.match(body, /name="c_firstName" value="Sam"/);
  assert.match(body, /<option value="yes" selected>/);
  assert.match(body, /name="c_noticePeriod" value="Two weeks"/);
  assert.match(body, /name="c_startDate" value="2999-01-15"/);
});

test("Today page, daily digest notification and its settings", async () => {
  const body = await (await fetch(`${base}/today?days=7`)).text();
  assert.match(body, /<title>Today/);
  assert.match(body, /class="tab on" href="\/today\?days=7"/);
  assert.equal((await post("/notify", { csrf, enabled: "on", digestHour: "0" }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/sources`)).text(), /<option value="0" selected>at 00:00/);
  assert.equal((await post("/notify", { csrf, enabled: "on", digestHour: "99" }, { origin: base })).status, 303);
  assert.doesNotMatch(await (await fetch(`${base}/sources`)).text(), /<option value="\d+" selected>at/, "invalid hour turns it off");
  assert.equal((await post("/notify", { csrf, enabled: "on", digestHour: "0" }, { origin: base })).status, 303);
  store.setStage(store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!.id, "applied");
  store.db.prepare("update applications set next_action_at = '2000-01-01'").run();
  const before = notices.length;
  assert.equal(await app.digestTick(new Date()), true);
  assert.match(notices[before]!.title, /^Today: .*follow-up/);
  assert.equal(await app.digestTick(new Date()), false, "once a day");
  assert.equal((await post("/notify", { csrf }, { origin: base })).status, 303);
});

test("a board that keeps failing is flagged on Sources and Today with a way to find it again", async () => {
  assert.equal((await post("/boards/add", { csrf, ats: "lever", token: "globex", company: "Globex" })).status, 303);
  for (const daysBack of [3, 2, 1]) {
    const id = store.startRun("lever:globex", new Date(Date.now() - daysBack * 86_400_000).toISOString());
    store.finishRun(id, { ok: false, error: "HTTP 404 <gone>" });
  }
  for (const path of ["/sources", "/today"]) {
    const body = await (await fetch(base + path)).text();
    assert.match(body, /failed 3 fetches in a row since/, path);
    assert.match(body, /href="\/sources\?discover=Globex">Find board/, path);
    assert.ok(!body.includes("<gone>"), "errors are escaped");
  }
  assert.equal((await post("/boards/remove", { csrf, key: "lever:globex" })).status, 303);
  assert.doesNotMatch(await (await fetch(`${base}/today`)).text(), /Boards to check/);
});

test("a long list of boards folds after twelve, and one never read or failing stays in view", async () => {
  const own = new Store(":memory:");
  const boards = Array.from({ length: 15 }, (_, i) => ({ ats: "lever" as const, token: `board${i}` }));
  for (const b of boards.slice(0, 14)) own.finishRun(own.startRun(`lever:${b.token}`), { ok: b.token !== "board13", error: b.token === "board13" ? "HTTP 500" : undefined });
  const other = createApp({ store: own, config: normalizeConfig({ boards }), profile: PROFILE, resume: "", persist: false });
  await new Promise<void>((r) => other.server.listen(0, "127.0.0.1", r));
  try {
    const page = await (await fetch(`http://127.0.0.1:${(other.server.address() as AddressInfo).port}/sources`)).text();
    const [shown, folded] = page.split("<summary>Show the other 3</summary>");
    const listed = (part: string) => [...part.matchAll(/name="key" value="lever:(board\d+)"/g)].map((m) => m[1]);
    assert.deepEqual(listed(shown!).slice(0, 3), ["board13", "board14", "board0"]);
    assert.deepEqual(listed(folded!), ["board10", "board11", "board12"]);
  } finally {
    other.server.close();
    own.close();
  }
});

test("a job saved a while ago is listed on Today until it is applied to or snoozed", async () => {
  const job = store.listJobs().find((x) => !x.stage)!;
  store.setStage(job.id, "saved", undefined, new Date(Date.now() - 4 * 86_400_000).toISOString());
  store.db.prepare("update applications set next_action_at = null where job_id = ?").run(job.id);
  const body = await (await fetch(`${base}/today`)).text();
  assert.match(body, /Saved, time to apply <span class="count">/);
  assert.match(body, new RegExp(`action="/job/${job.id}/stage"[\\s\\S]*Mark applied`));
  assert.equal((await post(`/job/${job.id}/snooze`, { csrf, days: "7" }, { origin: base })).status, 303);
  assert.doesNotMatch(await (await fetch(`${base}/today`)).text(), new RegExp(`action="/job/${job.id}/snooze"`));
  store.setStage(job.id, "new");
});

test("quiet applications can be followed up or snoozed from Today", async () => {
  const job = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  store.setStage(job.id, "screening", undefined, new Date(Date.now() - 9 * 86_400_000).toISOString());
  store.db.prepare("update applications set next_action_at = null where job_id = ?").run(job.id);
  const body = await (await fetch(`${base}/today`)).text();
  assert.match(body, /Follow-up note[\s\S]*Subject: Following up: Data Scientist/);
  assert.match(body, new RegExp(`action="/job/${job.id}/followed-up"`));
  assert.match(await (await fetch(`${base}/pipeline`)).text(), /no news for 9 days, time to check in[\s\S]*I sent it/, "Applications says it too");
  const changed = store.application(job.id)!.updatedAt;
  const fromList = await post(`/job/${job.id}/followed-up`, { csrf, back: "/pipeline" }, { origin: base });
  assert.equal(fromList.headers.get("location"), "/pipeline", "back to where the button was");
  for (let i = 0; i < 2; i++) assert.equal((await post(`/job/${job.id}/followed-up`, { csrf }, { origin: base })).status, 303);
  assert.equal(store.stageEvents(job.id).filter((e) => e.note === "Followed up").length, 1, "one record a day");
  assert.equal(store.application(job.id)!.updatedAt, changed, "silence keeps counting");
  assert.ok(store.application(job.id)!.nextActionAt! > localDay());
  assert.doesNotMatch(await (await fetch(`${base}/today`)).text(), /Quiet applications <span/);
  assert.equal((await post(`/job/${job.id}/snooze`, { csrf, days: "5" }, { origin: base })).status, 400);
  assert.equal((await post(`/job/${job.id}/snooze`, { csrf, days: "14" }, { origin: base })).status, 303);
  assert.equal(store.application(job.id)!.nextActionAt, addDays(localDay(), 14));
  assert.equal(store.recordFollowUp(999_999, 7), false);
  store.setStage(job.id, "applied");
});

test("silent applications are closed together, with one Undo", async () => {
  const add = (title: string) => store.addPastedJob({ title, company: "Initech", locationText: "", url: "", descriptionText: "" }).jobId;
  const ids = [add("Silent role one"), add("Silent role two")];
  const old = new Date(Date.now() - 60 * 86_400_000).toISOString();
  for (const id of ids) store.setStage(id, "applied", undefined, old, { followUpDays: 7 });
  const page = await (await fetch(`${base}/insights`)).text();
  assert.match(page, /Mark all 2 no response/);
  await post("/insights/no-response", { csrf }, { origin: base });
  assert.deepEqual(ids.map((id) => store.application(id)!.stage), ["ghosted", "ghosted"]);
  const after = await (await fetch(`${base}/insights`)).text();
  assert.match(after, /2 applications marked no response\./);
  await post("/undo", { csrf, move: /name="move" value="(\d+)"/.exec(after)![1]! }, { origin: base });
  assert.deepEqual(ids.map((id) => store.application(id)!.stage), ["applied", "applied"]);
  for (const id of ids) store.setStage(id, "new");
});

test("the extension's fill report moves a new job to Applying, with a token and JSON only", async () => {
  const materials = await (await fetch(`${base}/materials`)).text();
  const token = /Pairing token <input value="([^"]+)"/.exec(materials)?.[1] ?? "";
  const [job] = store.listJobs({ text: "ML Engineer" });
  store.setStage(job!.id, "saved");
  const log = (body: unknown, t = token, type = "application/json") =>
    fetch(`${base}/api/fill/log`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": type, origin: "chrome-extension://abc" }, body: JSON.stringify(body) });
  const page = `https://job-boards.greenhouse.io/acme/jobs/${job!.externalId}`;
  assert.equal((await log({ url: page, filled: 3 }, "nope")).status, 401);
  assert.equal((await log({ url: page, filled: 3 }, token, "application/x-www-form-urlencoded")).status, 415);
  assert.deepEqual(await (await log({ url: "https://example.com/", filled: 3 })).json(), { recorded: false });
  assert.deepEqual(await (await log({ url: page, filled: 3 })).json(), { recorded: true, stage: "applying" });
  assert.equal(store.application(job!.id)?.stage, "applying");
  assert.equal((await log({ url: page, filled: 3 })).status, 200);
  assert.equal(store.application(job!.id)?.stage, "applying", "later stages are left alone");
});

test("questions a form asked without a saved answer are listed until answered or turned down", async () => {
  const materials = async () => (await fetch(`${base}/materials`)).text();
  const token = /Pairing token <input value="([^"]+)"/.exec(await materials())?.[1] ?? "";
  const report = async (url: string) => {
    const res = await fetch(`${base}/api/fill/log`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", origin: "chrome-extension://abc" },
      body: JSON.stringify({ url, filled: 0, questions: ["What draws you to <us>? *", "Are you willing to relocate?", "Gender"] }),
    });
    return (await res.json()) as unknown;
  };
  assert.deepEqual(await report("https://jobs.example.com/a"), { recorded: false, questions: 2 });
  await report("https://jobs.example.com/a");
  await report("https://jobs.example.com/b");
  const listed = await materials();
  assert.match(listed, /Asked by forms, no saved answer <span class="count">2<\/span>/);
  assert.match(listed, /What draws you to &lt;us&gt;\?/);
  assert.match(listed, /Asked on 2 application pages/);

  assert.equal((await post("/materials/answer", { csrf, question: "Are you willing to relocate?", answer: "Yes" }, { origin: base })).status, 303);
  assert.match(await materials(), /no saved answer <span class="count">1<\/span>/);
  assert.equal((await post("/materials/question", { csrf, key: "what draws you to us" }, { origin: base })).status, 303);
  const after = await materials();
  assert.doesNotMatch(after, /Asked by forms/);
  assert.match(after, /Show 1 turned down again/);
  assert.deepEqual(await report("https://jobs.example.com/c"), { recorded: false }, "a turned-down question does not come back");
  assert.equal((await post("/materials/question", { csrf, restore: "1" }, { origin: base })).status, 303);
  assert.match(await materials(), /Asked by forms/);
});

test("the job page lists what its own form asked, and an answer saved there returns to the job", async () => {
  const token = /Pairing token <input value="([^"]+)"/.exec(await (await fetch(`${base}/materials`)).text())?.[1] ?? "";
  const [job] = store.listJobs({ text: "ML Engineer" });
  const jobHtml = async () => (await fetch(`${base}/job/${job!.id}`)).text();
  const res = await fetch(`${base}/api/fill/log`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", origin: "chrome-extension://abc" },
    body: JSON.stringify({ url: `https://job-boards.greenhouse.io/acme/jobs/${job!.externalId}`, filled: 0, questions: ["Which Globex product would you improve?", "Country"] }),
  });
  assert.equal(res.status, 200);
  const before = await jobHtml();
  assert.match(before, /Its form asked a question with no saved answer/);
  assert.match(before, /<textarea name="questions" rows="4">[^<]*Which Globex product would you improve\?/);
  const saved = await post("/materials/answer", { csrf, question: "Which Globex product would you improve?", answer: "The sample one", job: String(job!.id) }, { origin: base });
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get("location"), `/job/${job!.id}#kit`);
  assert.doesNotMatch(await jobHtml(), /with no saved answer:/);
});

test("contacts import, show on jobs and companies, record a referral ask, and can be removed", async () => {
  const csv = "First Name,Last Name,URL,Company,Position\nSam,Example,https://profiles.example.com/sam-example,Acme Robotics Inc,Engineer <b>\n";
  assert.equal((await post("/contacts/import", { csrf, csv: "nothing useful" }, { origin: base })).status, 303);
  assert.equal((await post("/contacts/import", { csrf, csv }, { origin: base })).status, 303);
  const companies = await (await fetch(`${base}/companies`)).text();
  assert.match(companies, /Contacts: 1 added, 0 updated/);
  assert.match(companies, /Your contacts <span class="count">1<\/span>/);
  assert.match(await (await fetch(`${base}/?view=all`)).text(), /1 contact<\/span>/);
  const job = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /People you know here <span class="count">1<\/span>/);
  assert.match(page, /Engineer &lt;b&gt;/, "contact text is escaped");
  assert.match(page, /Hi Sam,/);
  const id = store.contactsAt("Acme Robotics")[0]!.id;
  assert.equal((await post(`/job/${job.id}/referral`, { csrf, contact: "999" }, { origin: base })).status, 400);
  assert.equal((await post(`/job/${job.id}/referral`, { csrf, contact: String(id) }, { origin: base })).status, 303);
  assert.ok(store.stageEvents(job.id).some((e) => e.note === "Asked Sam Example for a referral."));
  assert.ok(store.application(job.id)?.nextActionAt);
  const exchange = JSON.stringify({ format: "job-autopilot-contacts/1", contacts: [{ name: "Lee Sample", company: "Acme Robotics", activity: 70, tier: "Strong", referral: "Offered" }] });
  await post("/contacts/import", { csrf, csv: exchange }, { origin: base });
  assert.match(await (await fetch(`${base}/companies`)).text(), /1 added, 0 updated, 1 removed/);
  assert.match(await (await fetch(`${base}/job/${job.id}`)).text(), /Strong<\/span>.*Referral: Offered/s);
  await post("/contacts/import", { csrf, csv }, { origin: base });
  assert.match(await (await fetch(`${base}/companies`)).text(), /Replace all contacts/);
  assert.equal(store.contactsAt("Acme Robotics")[0]?.name, "Lee Sample", "a CSV does not add to an exchange list without the box");
  assert.equal((await post("/contacts/remove", { csrf }, { origin: base })).status, 303);
  assert.equal(store.contactTotal(), 1, "needs the confirm box");
  assert.equal((await post("/contacts/remove", { csrf, confirm: "yes" }, { origin: base })).status, 303);
  assert.equal(store.contactTotal(), 0);
});

test("interviews are added from the job page, move the stage forward, show on Today and in the calendar", async () => {
  const job = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  store.setStage(job.id, "applied");
  const d = new Date(Date.now() + 86_400_000);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  assert.equal((await post(`/job/${job.id}/interviews`, { csrf, date, time: "25:99", kind: "screen" }, { origin: base })).status, 303);
  assert.equal(store.interviews(job.id).length, 0, "bad time rejected");
  assert.equal((await post(`/job/${job.id}/interviews`, { csrf, date, time: "10:00", kind: "screen", with: "Sam <b>Example</b>" }, { origin: base })).status, 303);
  assert.equal(store.application(job.id)?.stage, "screening");
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /Recruiter screen <span class="muted">\(45 min\)<\/span> · Sam &lt;b&gt;Example/);
  const today = await (await fetch(`${base}/today`)).text();
  assert.match(today, /Interviews this week <span class="count">1<\/span>/);
  assert.match(await (await fetch(`${base}/export/follow-ups.ics`)).text(), new RegExp(`DTSTART:${date.replace(/-/g, "")}T100000`));
  const id = store.interviews(job.id)[0]!.id;
  assert.equal((await post(`/job/${job.id}/interviews/${id}`, { csrf, outcome: "bogus" }, { origin: base })).status, 400);
  await post(`/job/${job.id}/interviews/${id}`, { csrf, outcome: "passed" }, { origin: base });
  assert.equal(store.interviews(job.id)[0]?.outcome, "passed");
  assert.equal((await post(`/job/${job.id + 999}/interviews/${id}`, { csrf, action: "remove" }, { origin: base })).status, 404);
  assert.match(page, /Times you can offer/);
  assert.match(page, /I am available at these times/);
  const narrow = await (await fetch(`${base}/job/${job.id}?days=2&from=13:00&to=15:00&minutes=30`)).text();
  assert.match(narrow, /<details id="availability" open>/);
  assert.match(narrow, /1:00 PM to 3:00 PM/);
  // Times written for someone in another zone, and a round given in one.
  const theirs = new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone === "Asia/Kolkata" ? "Asia/Singapore" : "Asia/Kolkata";
  const abroad = await (await fetch(`${base}/job/${job.id}?days=1&tz=${theirs}&zone=${theirs}`)).text();
  assert.match(abroad, /I am available at these times \((India|Singapore)/);
  assert.match(abroad, new RegExp(`<option value="${theirs}" selected`));
  await post(`/job/${job.id}/interviews`, { csrf, date, time: "18:00", kind: "final", zone: theirs }, { origin: base });
  const given = store.interviews(job.id).find((i) => i.kind === "final")!;
  assert.equal(given.zone, theirs);
  assert.match(await (await fetch(`${base}/job/${job.id}`)).text(), /Their time: \w{3}, \w{3} \d+, (?:\d{4}, )?6:00 PM (India|Singapore) time/);
  await post(`/job/${job.id}/interviews/${given.id}`, { csrf, action: "remove" }, { origin: base });
  await post(`/job/${job.id}/interviews/${id}`, { csrf, outcome: "" }, { origin: base });
  await post(`/job/${job.id}/interviews`, { csrf, date, time: "10:15", kind: "technical" }, { origin: base });
  const clash = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(clash, /it overlaps with /);
  assert.match(clash, /class="warn small">Overlaps with /);
  assert.match(await (await fetch(`${base}/today`)).text(), /overlaps another/);
  await post(`/job/${job.id}/interviews/${store.interviews(job.id).find((i) => i.kind === "technical")!.id}`, { csrf, action: "remove" }, { origin: base });
  await post(`/job/${job.id}/interviews/${id}`, { csrf, action: "remove" }, { origin: base });
  assert.equal(store.interviews(job.id).length, 0);
  await post("/goal", { csrf, weeklyGoal: "3" }, { origin: base });
  assert.match(await (await fetch(`${base}/today`)).text(), /\/3<\/b><span>applied this week/);
  await post("/goal", { csrf, weeklyGoal: "-1" }, { origin: base });
  assert.match(await (await fetch(`${base}/today`)).text(), /whole number from 0/);
});

test("an offer is recorded from the job page, moves the stage and shows on Applications", async () => {
  const job = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  store.setStage(job.id, "interviewing");
  assert.equal((await post(`/job/${job.id}/offer`, { csrf, base: "lots" }, { origin: base })).status, 303);
  assert.equal(store.offer(job.id), undefined, "bad amount rejected");
  const refused = `${base}/job/${job.id}`;
  assert.match(await (await fetch(refused)).text(), /class="flash" role="status" data-refused>Base salary must be an amount/);
  assert.doesNotMatch(await (await fetch(refused)).text(), /data-refused/, "said once");
  await post(`/job/${job.id}/offer`, { csrf, base: "150k", bonus: "10k", signOn: "5k", deadline: "2030-01-01", notes: "<i>hybrid</i>" }, { origin: base });
  assert.equal(store.offer(job.id)?.base, 150000);
  assert.equal(store.application(job.id)?.stage, "offer");
  const deciding = await (await fetch(`${base}/pipeline`)).text();
  assert.match(deciding, /Before your offer deadline/);
  assert.match(deciding, /Note asking for more time/);
  await post(`/job/${job.id}/decision`, { csrf, kind: "asked" }, { origin: base });
  await post(`/job/${job.id}/decision`, { csrf, kind: "asked" }, { origin: base });
  assert.equal(store.applicationHistories().find((h) => h.jobId === job.id)!.events.filter((e) => e.note?.startsWith("Asked for more time")).length, 1);
  assert.match(await (await fetch(`${base}/pipeline`)).text(), /Noted [A-Z][a-z]{2} \d/);
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /<dt>First year<\/dt><dd><b>\$165,000<\/b>/);
  assert.match(page, /&lt;i&gt;hybrid/);
  const pipe = await (await fetch(`${base}/pipeline`)).text();
  assert.match(pipe, /Offers <span class="count">1<\/span>/);
  await post(`/job/${job.id}/offer`, { csrf, action: "remove" }, { origin: base });
  assert.equal(store.offer(job.id), undefined);
  assert.doesNotMatch(await (await fetch(`${base}/pipeline`)).text(), /Offers <span class="count">/);
});

test("an interview prep brief and a thank-you note are drafted on the job page and checked", async () => {
  const [job] = store.listJobs({ text: "Data Scientist", includeInactive: true });
  const id = job!.id;
  const page0 = await (await fetch(`${base}/job/${id}`)).text();
  assert.match(page0, /After an interview added above has taken place/);
  assert.equal((await post(`/job/${id}/kit/prep`, { csrf }, { origin: base })).status, 303);
  const iv = store.addInterview(id, { at: "2020-01-06T10:00", minutes: 30, kind: "screen", withWhom: "", location: "", notes: "Talked about model serving" });
  assert.equal((await post(`/job/${id}/kit/thanks`, { csrf, interview: String(iv) }, { origin: base })).status, 303);
  assert.ok(aiCalls.at(-1)!.prompt.includes("Talked about model serving"), "the interview notes reach the prompt");
  const page = await (await fetch(`${base}/job/${id}`)).text();
  assert.match(page, /They will probe:<\/b> model serving/);
  assert.match(page, /<b>Not found in the posting:<\/b>/);
  assert.match(page, /Your talking points \(1\/1 verified\)/);
  assert.match(page, /Subject: Thank you\n\nThanks for &lt;b&gt;the chat/);
  assert.match(page, /The note uses 7/);
  assert.equal((await post(`/job/${id}/kit/thanks`, { csrf, interview: "99999" }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/job/${id}`)).text(), /Pick the interview to thank them for/);
  store.removeInterview(id, iv);
});

test("a recorded offer gets a reasoned counter and a checked counter-offer draft", async () => {
  const [a, b] = store.listJobs({ includeInactive: true });
  await post(`/job/${a!.id}/offer`, { csrf, base: "140k", ptoDays: "15" }, { origin: base });
  await post(`/job/${b!.id}/offer`, { csrf, base: "160k", signOn: "10k" }, { origin: base });
  const page = await (await fetch(`${base}/job/${a!.id}`)).text();
  assert.match(page, /a reasoned ask of <b>\$160,000<\/b> base \(\+\$20,000\)/);
  assert.match(page, /the offer has 15/);
  assert.match(page, /Draft a counter-offer email/);
  assert.equal((await post(`/job/${a!.id}/kit/negotiate`, { csrf, priorities: "Base over equity" }, { origin: base })).status, 303);
  assert.ok(aiCalls.at(-1)!.prompt.includes("Base over equity"));
  assert.ok(!aiCalls.at(-1)!.prompt.includes("<resume>"), "a counter needs no resume");
  const after = await (await fetch(`${base}/job/${a!.id}`)).text();
  assert.match(after, /<details id="negotiate" open>/);
  assert.match(after, /The email uses 175000/);
  assert.match(after, /Subject: About the offer/);
  const other = await (await fetch(`${base}/job/${b!.id}`)).text();
  assert.match(other, /No loaded pay data or other offer is above this base/);
  await post(`/job/${a!.id}/offer`, { csrf, action: "remove" }, { origin: base });
  await post(`/job/${b!.id}/offer`, { csrf, action: "remove" }, { origin: base });
  assert.equal((await post(`/job/${a!.id}/kit/negotiate`, { csrf }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/job/${a!.id}`)).text(), /Record the offer first/);
});

test("the job page shows your history with the same employer and a reapply caution", async () => {
  const a = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  const b = store.listJobs({ text: "ML Engineer", includeInactive: true })[0]!;
  store.setStage(a.id, "applied", undefined, new Date(Date.now() - 20 * 86_400_000).toISOString());
  store.setStage(a.id, "rejected", undefined, new Date(Date.now() - 5 * 86_400_000).toISOString());
  const page = await (await fetch(`${base}/job/${b.id}`)).text();
  assert.match(page, /Your history with this company <span class="count">1<\/span>/);
  assert.match(page, /rejected for &quot;Data Scientist&quot; 5 days ago/);
  assert.match(await (await fetch(`${base}/job/${a.id}`)).text(), /Your history with this company/, "each job sees the other");
});

test("the inbox marks untracked jobs at an employer you already applied to", async () => {
  const a = store.listJobs({ text: "Data Scientist", includeInactive: true })[0]!;
  store.setStage(a.id, "applied");
  store.upsertListing({ listingKey: "greenhouse:acme-extra", complete: false, jobs: [raw({ externalId: "3", title: "Platform Analyst", descriptionText: "SQL." })] });
  const inbox = await (await fetch(`${base}/?view=all&q=Platform%20Analyst`)).text();
  assert.match(inbox, /Applied here ×2<\/span>/);
  const own = await (await fetch(`${base}/?view=all&q=Data%20Scientist`)).text();
  assert.doesNotMatch(own, /Applied here/, "a tracked job shows its stage instead");
});

test("repeatedly dismissed title words are suggested and applied one at a time", async () => {
  store.upsertListing({
    listingKey: "lever:globex",
    complete: true,
    jobs: ["Alpha", "Beta", "Gamma", "Delta"].map((team, i) => raw({ source: "lever", externalId: `q${i}`, company: "Globex", title: `Quota ${team} Closer ${team} Rep` })),
  });
  store.rescoreAll(PROFILE);
  const jobs = store.listJobs({ text: "Quota " });
  for (const j of jobs.slice(0, 3)) store.setStage(j.id, "dismissed");
  const id = store.saveSearch({ name: "Tuning", enabled: true, spec: withDefaults({}) });

  const before = await (await fetch(`${base}/searches`)).text();
  assert.match(before, /Suggested exclusions/);
  assert.match(before, /<strong>quota<\/strong>/);
  assert.match(before, /3 dismissed roles; 1 untriaged now/);

  assert.equal((await post("/searches/suggest", { csrf, term: "quota", action: "exclude", searchId: String(id) })).status, 303);
  assert.deepEqual(store.getSearch(id)?.spec.exclude, ["quota"]);
  assert.equal((await post("/searches/suggest", { csrf, term: "closer", action: "ignore" })).status, 303);
  assert.equal((await post("/searches/suggest", { csrf, term: "rep", action: "avoid" })).status, 303);
  assert.equal((await post("/searches/suggest", { csrf, term: "anything", action: "avoid" })).status, 303);
  const profile = await (await fetch(`${base}/profile`)).text();
  assert.match(profile, /name="avoidKeywords" value="[^"]*\brep\b/);
  assert.ok(!profile.includes("anything"));
  assert.doesNotMatch(await (await fetch(`${base}/searches`)).text(), /<strong>(closer|rep)<\/strong>/);
  store.deleteSearch(id);
});

test("companies suggests unwatched boards and lets one be turned down", async () => {
  store.upsertListing({ listingKey: "remotive:all", complete: false, jobs: [raw({ source: "remotive", externalId: "w1", company: "Vandelay", title: "Watch Probe Engineer" })] });
  const job = store.listJobs({ text: "Watch Probe" })[0]!;
  store.setStage(job.id, "saved");

  const page = await (await fetch(`${base}/companies`)).text();
  assert.match(page, /Worth following/);
  assert.match(page, /<strong>Vandelay<\/strong>/);
  assert.match(page, /\/sources\?discover=Vandelay/);
  assert.match(await (await fetch(`${base}/job/${job.id}`)).text(), /Found through a feed/);

  assert.equal((await post("/companies/watch", { csrf, key: "vandelay" }, { origin: base })).status, 303);
  const after = await (await fetch(`${base}/companies`)).text();
  assert.doesNotMatch(after, /<strong>Vandelay<\/strong>/);
  assert.match(after, /Offer turned-down employers again \(1\)/);
  await post("/companies/watch", { csrf, action: "reset" }, { origin: base });
  assert.match(await (await fetch(`${base}/companies`)).text(), /<strong>Vandelay<\/strong>/);
});

test("insights lists skills that read postings keep asking for", async () => {
  store.upsertListing({
    listingKey: "greenhouse:gaps",
    complete: true,
    jobs: ["g1", "g2"].map((id) => raw({ externalId: id, company: "Gap Co", title: `Gap Role ${id}` })),
  });
  for (const j of store.listJobs({ text: "Gap Role" }))
    store.saveKitOutput(j.id, { kind: "requirements", inputHash: "hash", model: "test", output: { mustSkills: ["Fortran"], niceSkills: [] } });
  const page = await (await fetch(`${base}/insights`)).text();
  assert.match(page, /Skills postings ask that you lack/);
  assert.match(page, /<strong>Fortran<\/strong>/);
});

test("applications import previews first, saves on confirm and shows on the pipeline", async () => {
  const csv = "company,title,status,date applied\nGlobex,<b>Analyst</b>,applied,2026-01-05\nGlobex,Mystery,pondering,2026-01-05\n";
  const before = store.applicationHistories().length;
  const preview = await post("/applications/import", { csrf, csv });
  assert.equal(preview.status, 200);
  const body = await preview.text();
  assert.ok(body.includes("&lt;b&gt;Analyst"));
  assert.ok(body.includes("unknown status"));
  assert.equal(store.applicationHistories().length, before);
  const done = await post("/applications/import", { csrf, csv, confirm: "yes" });
  assert.equal(done.status, 303);
  assert.equal(store.applicationHistories().length, before + 1);
  const added = store.applicationHistories().find((h) => h.company === "Globex")!;
  const jobHtml = await (await fetch(`${base}/job/${added.jobId}`)).text();
  assert.ok(jobHtml.includes("Imported from your own tracker"));
  assert.ok(!jobHtml.includes("Open posting"));
  assert.ok((await (await fetch(`${base}/pipeline`)).text()).includes("Import applications you tracked elsewhere"));
  const none = await post("/applications/import", { csrf, csv: "nothing here" });
  assert.equal(none.status, 303);
});

test("the job page and the fill pack say what to look at before applying", async () => {
  store.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "901", company: "Globex", title: "Platform Engineer" })] }, new Date().toISOString());
  const id = store.jobByExternal("greenhouse", "901")!.id;
  store.importContacts(parseContacts("Name,Company\nRobin Example,Globex\n").rows, "csv");
  const materials = await (await fetch(`${base}/materials`)).text();
  const token = /Pairing token <input value="([^"]+)"/.exec(materials)?.[1] ?? "";
  const url = `${base}/api/fill?url=${encodeURIComponent("https://job-boards.greenhouse.io/globex/jobs/901")}`;
  const checks = async () => ((await (await fetch(url, { headers: { authorization: `Bearer ${token}` } })).json()) as { checks: { level: string; text: string }[] }).checks;
  const page = async () => (await fetch(`${base}/job/${id}`)).text();
  assert.match((await checks()).map((c) => c.text).join(" "), /know someone at Globex/);
  assert.match(await page(), /Before you apply[\s\S]*know someone at Globex/);
  store.setStage(id, "applied");
  assert.deepEqual((await checks()).map((c) => c.level), ["stop"]);
  assert.doesNotMatch(await page(), /Before you apply/);
});

test("the job page says which of your posting skills the resume never states", async () => {
  assert.equal((await post("/profile", { csrf, targetTitles: "Data Scientist", skills: "Python\nSQL", countries: "US" }, { origin: base })).status, 303);
  store.upsertListing({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "902", company: "Initech", title: "Model Engineer", descriptionText: "Python and SQL." })] }, new Date().toISOString());
  const id = store.jobByExternal("greenhouse", "902")!.id;
  const page = await (await fetch(`${base}/job/${id}`)).text();
  assert.match(page, /Of the 2 skills of yours this posting names, your master resume says <b>1<\/b>/);
  assert.match(page, /not said<\/span> SQL/);
  assert.match(page, /Before you apply[\s\S]*never says SQL/);
});

test("the Visa panel quotes export rules when the posting does not say whether they sponsor", async () => {
  const text = "Build robots. Applicant must be a (i) U.S. citizen or national, (ii) refugee, or be eligible to obtain the required authorizations.";
  store.upsertListing({ listingKey: "greenhouse:initech", complete: false, jobs: [raw({ externalId: "951", company: "Initech", title: "Robotics Engineer", descriptionText: text })] }, new Date().toISOString());
  const page = await (await fetch(`${base}/job/${store.jobByExternal("greenhouse", "951")!.id}`)).text();
  assert.match(page, /does not say clearly whether they sponsor[\s\S]*export rules[\s\S]*“Applicant must be a \(i\) U\.S\. citizen/);
});

test("an edited posting is compared with the copy kept when applying, and can be marked seen", async () => {
  const listing = (description: string) => ({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "950", company: "Initech", title: "Data Engineer", descriptionText: description })] });
  store.upsertListing(listing("Build pipelines in Python.\nWe offer visa sponsorship."), new Date().toISOString());
  const id = store.jobByExternal("greenhouse", "950")!.id;
  store.setStage(id, "applied");
  const page = async (path: string) => (await fetch(base + path)).text();
  assert.doesNotMatch(await page(`/job/${id}`), /Changed since you applied/);
  store.upsertListing(listing("Build pipelines in Python.\nWe will not sponsor visas."), new Date().toISOString());
  const job = await page(`/job/${id}`);
  assert.match(job, /Changed since you applied/);
  assert.match(job, /We will not sponsor visas\./);
  assert.match(job, /The description as it was on/);
  assert.match(await page("/today"), new RegExp(`Changed since you applied[\\s\\S]*href="/job/${id}#changed"`));
  const signature = /name="signature" value="([0-9a-f]{40})"/.exec(job)?.[1] ?? "";
  assert.equal((await post(`/job/${id}/posting-seen`, { csrf, signature: "nope" }, { origin: base })).status, 404);
  assert.equal((await post(`/job/${id}/posting-seen`, { csrf, signature }, { origin: base })).status, 303);
  assert.doesNotMatch(await page("/today"), new RegExp(`href="/job/${id}#changed"`));
  // The page still shows the difference, without asking again.
  assert.doesNotMatch(await page(`/job/${id}`), /name="signature"/);
});

test("questions asked in an interview are kept, shown before the next round and on Insights", async () => {
  const [job] = store.listJobs({ text: "Data Scientist", includeInactive: true });
  const id = job!.id;
  const iv = store.addInterview(id, { at: "2020-02-03T10:00", minutes: 30, kind: "technical", withWhom: "", location: "", notes: "" });
  assert.match(await (await fetch(`${base}/job/${id}`)).text(), /Write down what they asked/);
  assert.equal((await post(`/job/${id}/interviews/${iv}`, { csrf, action: "questions", asked: "- How would you rank <items>?\nWhy us?" }, { origin: base })).status, 303);
  assert.deepEqual(store.interviews(id)[0]?.asked, ["How would you rank <items>?", "Why us?"]);
  assert.equal(store.interviews(id)[0]?.outcome, null, "saving questions leaves the outcome alone");
  const page = await (await fetch(`${base}/job/${id}`)).text();
  assert.match(page, /Questions they asked \(2\)/);
  assert.match(page, /Asked in earlier interviews \(2\)/);
  assert.match(page, /How would you rank &lt;items&gt;\?/);
  assert.match(await (await fetch(`${base}/insights`)).text(), /Questions you have been asked <span class="count">2<\/span>/);
  assert.equal((await post(`/job/${id}/kit/prep`, { csrf }, { origin: base })).status, 303);
  assert.ok(aiCalls.at(-1)!.prompt.includes("How would you rank"), "earlier questions reach the prep prompt");
  assert.doesNotMatch(await (await fetch(`${base}/job/${id}`)).text(), /recorded questions changed since/);
  await post(`/job/${id}/interviews/${iv}`, { csrf, action: "questions", asked: "Why this team?" }, { origin: base });
  assert.match(await (await fetch(`${base}/job/${id}`)).text(), /recorded questions changed since/);
  assert.equal((await post(`/job/${id + 999}/interviews/${iv}`, { csrf, action: "questions", asked: "x" }, { origin: base })).status, 404);
  store.removeInterview(id, iv);
});

test("a rejection's reason is read from the message and shown on the job and Insights", async () => {
  const [job] = store.listJobs({ text: "Data Scientist", includeInactive: true });
  const id = job!.id;
  const send = (body: Record<string, string>) => post(`/job/${id}/rejection`, { csrf, ...body }, { origin: base });
  store.setStage(id, "applied");
  assert.equal((await send({ reason: "pay" })).status, 400, "not rejected yet");
  store.setStage(id, "rejected");
  const page = async (path: string) => (await fetch(`${base}${path}`)).text();
  assert.match(await page(`/job/${id}`), /Why it ended[\s\S]*rejected the day you applied/);
  assert.match(await page("/insights"), /Week by week[\s\S]*This week[\s\S]*Reached an interview/);
  assert.match(await page("/insights"), /Where applications end[\s\S]*No reason recorded yet/);
  assert.equal((await send({ reason: "auto" })).status, 400, "nothing to read");
  assert.equal((await send({ reason: "nope", message: "x" })).status, 400);
  assert.equal((await send({ reason: "auto", message: "Dear <Sam>. We went with other <b>candidates</b> and other candidates." })).status, 303);
  assert.equal(store.rejections().get(id)?.reason, "others");
  assert.doesNotMatch(store.rejections().get(id)!.quote, /Dear/);
  assert.match(await page(`/job/${id}`), /Went with other candidates/);
  assert.match(await page("/insights"), /Reasons given for rejections[\s\S]*Went with other candidates/);
  assert.equal((await send({ reason: "pay", message: "We went with other candidates." })).status, 303);
  assert.deepEqual(store.rejections().get(id), { reason: "pay", quote: "" });
  store.setStage(id, "new");
});

test("cap-exempt signs and resume wording gaps show on the inbox, job page and Insights", async () => {
  const own = new Store(":memory:");
  own.upsertListing({
    listingKey: "greenhouse:initech",
    complete: true,
    jobs: [
      raw({ externalId: "1", company: "Example University", title: "ML Engineer", descriptionText: "PyTorch and Kubernetes." }),
      raw({ externalId: "2", company: "Globex", title: "Data Engineer", descriptionText: "PyTorch pipelines on Kubernetes." }),
    ],
  });
  const profile = { ...PROFILE, needsSponsorship: true };
  own.rescoreAll(profile);
  for (const job of own.listJobs({})) own.setStage(job.id, "saved");
  const other = createApp({ store: own, config: normalizeConfig({}), profile, resume: "Services on k8s.", persist: false, ai: fakeAi, notifier: async () => {}, tailoredDir });
  await new Promise<void>((r) => other.server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(other.server.address() as AddressInfo).port}`;
  const get = async (path: string) => (await fetch(url + path)).text();
  try {
    assert.equal((await get("/?view=all")).split("May be cap-exempt<").length, 2);
    const id = own.listJobs({}).find((j) => j.company === "Example University")!.id;
    assert.match(await get(`/job/${id}`), /H-1B cap[\s\S]*reads as a university/);
    assert.match(await get("/company?name=Example%20University"), /May be cap-exempt[\s\S]*reads as a university/);
    assert.doesNotMatch(await get("/company?name=Globex"), /May be cap-exempt/);
    assert.equal((await get("/companies")).split("May be cap-exempt<").length, 2);
    const insights = await get("/insights");
    assert.match(insights, /Skills your resume leaves unsaid/);
    assert.match(insights, /<strong>PyTorch<\/strong><\/td><td><span class="muted">nothing/);
    assert.match(insights, /<strong>Kubernetes<\/strong><\/td><td>k8s/);
  } finally {
    other.server.close();
    own.close();
  }
});

test("an employer's email is read, confirmed and recorded on the right application", async () => {
  const origin = { origin: base };
  store.upsertListing({ listingKey: "greenhouse:umbrella", complete: true, jobs: [raw({ externalId: "m1", company: "Umbrella", title: "Systems Analyst" })] });
  const id = store.jobByExternal("greenhouse", "m1")!.id;
  store.setStage(id, "applied");
  const invite = "Hello from Umbrella. Please complete the CodeSignal assessment by 2099-03-09. <b>Good luck</b>";
  const preview = await post("/mail/read", { csrf, message: invite }, origin);
  assert.equal(preview.status, 200);
  const html = await preview.text();
  assert.ok(html.includes("An online assessment"));
  assert.ok(html.includes(`name="job" value="${id}" checked`));
  assert.ok(html.includes(`value="2099-03-09"`));
  assert.ok(!html.includes("<b>Good luck"));
  assert.ok(!html.includes("Check before you reply"));
  const fake = await (await post("/mail/read", { csrf, message: "Umbrella here. Please pay a training fee of $50 <now>." }, origin)).text();
  assert.ok(fake.includes("Check before you reply"));
  assert.ok(fake.includes("Asks you to pay."));
  assert.ok(!fake.includes("<now>."));
  assert.equal(store.interviews(id).length, 0);
  const record = { csrf, job: String(id), record: "assessment", date: "2099-03-09", time: "23:59", message: invite };
  assert.equal((await post("/mail/apply", record, origin)).status, 303);
  assert.equal((await post("/mail/apply", record, origin)).status, 303);
  assert.equal(store.interviews(id).length, 1);
  assert.equal(store.application(id)?.stage, "screening");
  assert.ok((await (await fetch(`${base}/job/${id}`)).text()).includes("due "));
  assert.equal((await post("/mail/apply", { ...record, record: "applied" }, origin)).status, 303);
  assert.equal(store.application(id)?.stage, "screening");
  assert.equal((await post("/mail/apply", { ...record, record: "" }, origin)).status, 400);
  const undated = await post("/mail/apply", { ...record, date: "" }, origin);
  assert.equal(undated.status, 400);
  const asked = await undated.text();
  assert.match(asked, /data-refused>Enter the date and time the assessment is due/);
  assert.ok(asked.includes('action="/mail/apply"') && asked.includes("CodeSignal"), "the choices are still there");
  const no = "Umbrella: unfortunately we will not be moving forward with your application.";
  assert.equal((await post("/mail/apply", { csrf, job: String(id), record: "rejected", message: no }, origin)).status, 303);
  assert.equal(store.application(id)?.stage, "rejected");
  assert.equal(store.rejections().get(id)?.reason, "others");
  // A rejected application is no longer offered.
  assert.equal((await post("/mail/apply", record, origin)).status, 400);
  assert.equal((await post("/mail/read", { csrf, message: " " }, origin)).status, 303);
  store.setStage(id, "applied");
  const call = await (await post("/mail/read", { csrf, message: "Umbrella here. We would like to schedule a call; we are on Pacific Time." }, origin)).text();
  if (new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone !== "America/Los_Angeles")
    assert.ok(call.includes(`/job/${id}?zone=America/Los_Angeles#availability`) && call.includes('value="America/Los_Angeles" selected'));
  const booked = "Umbrella here. We would like to set up a 30 minute technical interview on March 10, 2099 at 2:00 PM: https://zoom.us/j/1";
  assert.doesNotMatch(call, /mark the old one cancelled|value="move-/);
  const moved = await (await post("/mail/read", { csrf, message: "Umbrella here. We need to reschedule your interview." }, origin)).text();
  assert.match(moved, /change it on <a href="\/job\/\d+#interviews"/);
  const read = await (await post("/mail/read", { csrf, message: booked }, origin)).text();
  for (const part of ['value="interview" selected', 'value="2099-03-10"', 'value="14:00"', 'value="30"', 'value="technical" selected', 'value="https://zoom.us/j/1"']) assert.ok(read.includes(part), part);
  const round = { csrf, job: String(id), record: "interview", date: "2099-03-10", time: "14:00", zone: "", minutes: "30", kind: "technical", with: "Sam <Lee>", location: "https://zoom.us/j/1", message: booked };
  const untimed = await (await post("/mail/apply", { ...round, time: "" }, origin)).text();
  assert.ok(untimed.includes("Pick a time for the interview.") && untimed.includes('value="Sam &lt;Lee&gt;"'), "what was typed is kept");
  store.setStage(id, "ghosted");
  assert.equal((await post("/mail/apply", round, origin)).status, 303);
  assert.equal((await post("/mail/apply", round, origin)).status, 303);
  assert.deepEqual(store.interviews(id).filter((i) => i.kind !== "assessment").map((i) => [i.at, i.minutes, i.kind, i.withWhom, i.location]), [["2099-03-10T14:00", 30, "technical", "Sam <Lee>", "https://zoom.us/j/1"]]);
  assert.equal(store.application(id)?.stage, "interviewing");

  // A later email moves that round in place, or calls it off.
  const known = store.interviews(id).find((i) => i.kind === "technical")!;
  const again = await (await post("/mail/read", { csrf, message: booked }, origin)).text();
  assert.ok(again.includes("You already have") && again.includes('value="interview" selected') && again.includes(`value="move-${known.id}"`));
  const later = "Umbrella here. Your interview has been moved from March 10, 2099 at 2:00 PM to March 12, 2099 at 3:30 PM.";
  assert.match(await (await post("/mail/read", { csrf, message: later }, origin)).text(), new RegExp(`value="move-${known.id}" selected`));
  const move = { csrf, job: String(id), record: `move-${known.id}`, date: "2099-03-12", time: "15:30", zone: "", minutes: "45", kind: "screen", with: "", location: "", message: later };
  assert.equal((await post("/mail/apply", { ...move, record: "move-99999" }, origin)).status, 400);
  assert.equal((await post("/mail/apply", move, origin)).status, 303);
  assert.deepEqual(store.interviews(id).filter((i) => i.id === known.id).map((i) => [i.at, i.minutes, i.kind, i.withWhom, i.location]), [["2099-03-12T15:30", 30, "technical", "Sam <Lee>", "https://zoom.us/j/1"]]);
  const off = "Umbrella here. Your interview on March 12, 2099 has been cancelled.";
  assert.match(await (await post("/mail/read", { csrf, message: off }, origin)).text(), new RegExp(`value="cancel-${known.id}" selected`));
  assert.doesNotMatch(await (await post("/mail/read", { csrf, message: off.replace("12", "19") }, origin)).text(), /value="(?:move|cancel)-\d+" selected/, "another day is not that round");
  assert.equal((await post("/mail/apply", { ...move, record: `cancel-${known.id}`, message: off }, origin)).status, 303);
  assert.equal(store.interviews(id).find((i) => i.id === known.id)?.outcome, "cancelled");

  // From the job page: a new time puts it back on, and a bad one changes nothing.
  const change = { csrf, action: "change", date: "2099-03-13", time: "09:00", minutes: "60", kind: "final", with: "Dana", location: "", notes: "Bring the plan" };
  assert.equal((await post(`/job/${id}/interviews/${known.id}`, { ...change, time: "" }, origin)).status, 303);
  assert.equal(store.interviews(id).find((i) => i.id === known.id)?.outcome, "cancelled");
  assert.equal((await post(`/job/${id}/interviews/${known.id}`, change, origin)).status, 303);
  const now = store.interviews(id).find((i) => i.id === known.id)!;
  assert.deepEqual([now.at, now.minutes, now.kind, now.withWhom, now.notes, now.outcome], ["2099-03-13T09:00", 60, "final", "Dana", "Bring the plan", null]);
  assert.equal((await post(`/job/${id + 999}/interviews/${known.id}`, change, origin)).status, 404);
});

test("the job page suggests a pay figure, keeps what you said, and the fill pack repeats it", async () => {
  store.upsertListing({
    listingKey: "greenhouse:initech",
    complete: false,
    jobs: [raw({ externalId: "977", company: "Initech", title: "Release Engineer", descriptionText: "Salary range: $120,000 - $160,000 a year." })],
  });
  const id = store.jobByExternal("greenhouse", "977")!.id;
  const view = async () => (await fetch(`${base}/job/${id}`)).text();
  assert.match(await view(), /If they ask about pay: name <b>\$140,000–\$160,000<\/b>/);

  const fill = `${base}/api/fill?url=${encodeURIComponent("https://job-boards.greenhouse.io/initech/jobs/977")}`;
  const token = /Pairing token <input value="([^"]+)"/.exec(await (await fetch(`${base}/materials`)).text())?.[1] ?? "";
  const pay = async () => ((await (await fetch(fill, { headers: { authorization: `Bearer ${token}` } })).json()) as { pay: string | null }).pay;
  assert.equal(await pay(), "$140,000–$160,000 (suggested)");

  assert.equal((await post(`/job/${id}/stated-pay`, { csrf, told: "150k-165k" })).status, 303);
  assert.match(await view(), /you told them <b>\$150,000–\$165,000<\/b>/);
  assert.equal(await pay(), "$150,000–$165,000 (what you told them)");
  await post(`/job/${id}/stated-pay`, { csrf, told: "plenty" });
  assert.equal(store.statedPay(id)!.low, 150_000);
  await post(`/job/${id}/stated-pay`, { csrf, action: "remove" });
  assert.equal(store.statedPay(id), undefined);
});

test("the job page quotes the degree, office days and relocation a posting states", async () => {
  store.upsertListing({
    listingKey: "greenhouse:initech",
    complete: true,
    jobs: [raw({ externalId: "req", company: "Initech", locationText: "Austin, TX", descriptionText: "PhD preferred. 3 days a week in our Austin office. No relocation is offered. You must reside in Texas. Travel up to 30%. Join the on-call rotation. Weekend shifts apply. We are unable to hire in Alaska. Graduating between May 2025 and June 2026. Fluency in German is required." })],
  });
  store.rescoreAll(PROFILE);
  const job = store.listJobs({ includeInactive: true }).find((j) => j.company === "Initech");
  assert.ok(job);
  const body = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(body, /<dt>Degree<\/dt><dd>PhD preferred/);
  assert.match(body, /<dt>Graduation<\/dt><dd>May 2025 to Jun 2026/);
  assert.match(body, /<dt>Language<\/dt><dd>German required/);
  assert.match(body, /<dt>In the office<\/dt><dd>3 days a week or more/);
  assert.match(body, /<dt>Where you can live<\/dt><dd>TX/);
  assert.match(body, /<dt>Relocation<\/dt><dd>Not offered/);
  assert.match(body, /Outside your preferred cities, and the posting says/);
  assert.match(body, /<dt>Travel<\/dt><dd>Up to 30% of the time/);
  assert.match(body, /<dt>On call<\/dt><dd>Yes/);
  assert.match(body, /<dt>Nights, weekends or shifts<\/dt>/);
  assert.match(body, /<dt>Not hiring in<\/dt><dd>AK/);
});

test("the inbox sorts, notes office days and saved searches keep the triage filters", async () => {
  const body = await (await fetch(`${base}/?view=all&sort=new`)).text();
  assert.match(body, /<option value="new" selected>Newest first/);
  assert.match(body, /3 days a week in office/);
  assert.match(body, /href="\/\?view=all&amp;sort=new"/);

  assert.equal((await post("/searches/save", { csrf, name: "Triage", enabled: "on", minPay: "120000", maxOfficeDays: "0", maxTravel: "20", hideOnCall: "on", hideMismatch: "on" })).status, 303);
  const saved = () => store.listSearches().find((x) => x.name === "Triage")!;
  assert.equal(saved().spec.minPay, 120_000);
  assert.equal(saved().spec.maxOfficeDays, 0);
  assert.equal(saved().spec.maxTravel, 20);
  assert.match(await (await fetch(`${base}/searches?edit=${saved().id}`)).text(), /<details open><summary>More filters \(4 in use\)</);
  assert.equal(saved().spec.hideOnCall, true);
  assert.equal(saved().spec.hideMismatch, true);
  assert.match(await (await fetch(`${base}/searches?edit=${saved().id}`)).text(), /name="maxOfficeDays" value="0"/);
  await post("/searches/save", { csrf, id: String(saved().id), name: "Triage", minPay: "", maxOfficeDays: "" });
  assert.equal(saved().spec.minPay, null);
  assert.equal(saved().spec.maxOfficeDays, null);
  assert.equal(saved().spec.maxTravel, null);
  assert.equal(saved().spec.hideOnCall, false);
});

test("contract work and pay warnings show on the inbox and job page, and a search can hide them", async () => {
  store.upsertListing({
    listingKey: "greenhouse:hooli",
    complete: true,
    jobs: [raw({ externalId: "gig", company: "Hooli", title: "Data Engineer (Contract)", descriptionText: "This is a 6-month contract. This role is 100% commission-based." })],
  });
  store.rescoreAll(PROFILE);
  const job = store.listJobs({ includeInactive: true }).find((j) => j.company === "Hooli")!;
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /<dt>Job type<\/dt><dd>Contract/);
  assert.match(page, /<dt>Pay warning<\/dt><dd>Commission only/);
  assert.match(await (await fetch(`${base}/?view=all&q=Hooli`)).text(), /class="badge" title="This is a 6-month contract\.">Contract</);

  assert.equal((await post("/searches/save", { csrf, name: "Permanent", enabled: "on", permanentOnly: "on" })).status, 303);
  const saved = store.listSearches().find((x) => x.name === "Permanent")!;
  assert.equal(saved.spec.permanentOnly, true);
  assert.match(await (await fetch(`${base}/searches?edit=${saved.id}`)).text(), /name="permanentOnly" checked/);
});

test("a talent pool and what a posting asks for show on the inbox and job page", async () => {
  store.upsertListing({
    listingKey: "greenhouse:tyrell",
    complete: true,
    jobs: [raw({ externalId: "pool", company: "Tyrell", title: "General Application", descriptionText: "Python. Please include a cover letter. Include subject line \"HN\"." })],
  });
  store.rescoreAll(PROFILE);
  const job = store.listJobs({ includeInactive: true }).find((j) => j.company === "Tyrell")!;
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /<dt>Opening<\/dt><dd>Talent pool, not a live opening/);
  assert.match(page, /<dt>To send<\/dt><dd>Cover letter/);
  assert.match(page, /Put “HN” in the email subject line\./);
  assert.match(await (await fetch(`${base}/?view=all&q=Tyrell`)).text(), /class="badge" title="General Application">Talent pool</);
});

test("interview stories are kept on Materials and matched on the job page and Insights", async () => {
  assert.equal((await post("/materials/story", { csrf, title: "", body: "x" }, { origin: base })).status, 400);
  assert.equal((await post("/materials/story", { csrf, title: "Settled a disagreement", body: "Disagreed about a design and ran a Python benchmark.", theme: "conflict" }, { origin: base })).status, 303);
  const id = store.stories()[0]!.id;
  const materials = await (await fetch(`${base}/materials`)).text();
  assert.match(materials, /Settled a disagreement<\/b>[\s\S]*No number in it yet[\s\S]*No story yet for: failure or mistake/);
  const [job] = store.listJobs({ text: "Data Scientist" });
  const iv = store.addInterview(job!.id, { at: "2026-01-06T14:30", minutes: 45, kind: "technical", withWhom: "", location: "", notes: "" });
  store.setInterviewQuestions(job!.id, iv, ["Tell me about a conflict you had"]);
  const page = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(page, new RegExp(`Story: <a href="/materials#story-${id}">Settled a disagreement`));
  assert.match(page, /Stories to tell \(/);
  assert.match(await (await fetch(`${base}/insights`)).text(), new RegExp(`/materials#story-${id}`));
  const d = new Date(Date.now() + 86_400_000);
  const [python] = store.listJobs({ text: "ML Engineer", includeInactive: true });
  const soon = store.addInterview(python!.id, { at: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T10:00`, minutes: 45, kind: "technical", withWhom: "", location: "", notes: "" });
  assert.match(await (await fetch(`${base}/today`)).text(), new RegExp(`Stories to tell: <a href="/materials#story-${id}">Settled a disagreement`));
  store.removeInterview(python!.id, soon);
  assert.equal((await post("/materials/story", { csrf, id: String(id), delete: "1" }, { origin: base })).status, 303);
  assert.equal(store.stories().length, 0);
  store.removeInterview(job!.id, iv);
});

test("call sheet finds a tracked application, shows what to ask and keeps a call note", async () => {
  store.upsertListing({ listingKey: "greenhouse:quillon", complete: true, jobs: [raw({ externalId: "call-1", company: "Quillon Cartography", title: "Robotics Engineer", descriptionText: "We build robots." })] });
  const job = store.jobByExternal("greenhouse", "call-1")!;
  assert.ok((await (await fetch(`${base}/call?q=quillon`)).text()).includes("None of your applications match"));
  await post(`/call/${job.id}/note`, { csrf, note: "too early" });
  assert.equal(store.stageEvents(job.id).length, 0);

  store.setStage(job.id, "applied");
  const before = store.application(job.id)!;
  assert.ok((await (await fetch(`${base}/call?q=quillon`)).text()).includes(`href="/call/${job.id}"`));
  const saved = await post(`/call/${job.id}/note`, { csrf, note: "  Sam Example <b>rang</b>  " });
  assert.equal(saved.headers.get("location"), `/call/${job.id}`);
  const page = await (await fetch(`${base}/call/${job.id}`)).text();
  assert.match(page, /Ask them/);
  assert.match(page, /salary range/);
  assert.match(page, /Times you can offer/);
  assert.ok(page.includes("Sam Example &lt;b&gt;rang&lt;/b&gt;"));
  assert.deepEqual(store.application(job.id), before);
  assert.equal((await fetch(`${base}/call/999999`)).status, 404);
  assert.equal((await post(`/call/${job.id}/note`, { note: "no token" })).status, 403);
});

test("references can be added, given for an application, shown on the call sheet and removed", async () => {
  store.upsertListing({ listingKey: "greenhouse:vellum", complete: true, jobs: [raw({ externalId: "ref-1", company: "Vellum Foundry", title: "Platform Engineer" })] });
  const job = store.jobByExternal("greenhouse", "ref-1")!;
  store.setStage(job.id, "interviewing");
  assert.equal((await post("/references", { csrf, name: "Alex <Example>", status: "asked", relation: "Manager" })).status, 303);
  const id = store.referees()[0]!.id;
  await post(`/job/${job.id}/reference`, { csrf, referee: String(id) });
  assert.equal(store.refereeUses().length, 0);

  await post("/references", { csrf, id: String(id), name: "Alex <Example>", status: "agreed", relation: "Manager" });
  await post(`/job/${job.id}/reference`, { csrf, referee: String(id) });
  assert.equal(store.refereeUses().length, 1);
  const jobHtml = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.ok(jobHtml.includes("Alex &lt;Example&gt;"));
  assert.match(jobHtml, /Note to tell them/);
  assert.ok((await (await fetch(`${base}/call/${job.id}`)).text()).includes("If they ask for references"));
  assert.ok((await (await fetch(`${base}/references`)).text()).includes("Vellum Foundry"));

  await post(`/job/${job.id}/reference`, { csrf, referee: String(id), action: "remove" });
  assert.equal(store.refereeUses().length, 0);
  assert.equal((await post(`/references/${id}/remove`, { csrf })).headers.get("location"), "/references");
  assert.equal(store.referees().length, 0);
  assert.equal((await post("/references", { name: "No token" })).status, 403);
});

test("what a recruiter says is kept from the call sheet and used on the job page and Today", async () => {
  store.upsertListing({ listingKey: "greenhouse:brassfinch", complete: true, jobs: [raw({ externalId: "told-1", company: "Brassfinch Labs", title: "Controls Engineer", descriptionText: "We build controllers." })] });
  const job = store.jobByExternal("greenhouse", "told-1")!;
  store.setStage(job.id, "screening");
  const before = store.application(job.id)!;

  const saved = await post(`/job/${job.id}/told`, { csrf, back: "call", name: "Jordan <Sample>", contact: "jordan@example.com", pay: "151k-163k", officeDays: "2" });
  assert.equal(saved.headers.get("location"), `/call/${job.id}`);
  const call = await (await fetch(`${base}/call/${job.id}`)).text();
  assert.ok(call.includes("Jordan &lt;Sample&gt;"));
  assert.match(call, /looking for \$157,000–\$163,000/);
  assert.doesNotMatch(call, /What base salary range is budgeted for this role\?<div/);
  const page = await (await fetch(`${base}/job/${job.id}`)).text();
  assert.match(page, /What they told you: <b>/);
  assert.match(page, /2 office days a week/);
  assert.match(page, /they gave you/);
  assert.equal(store.applicationHistories().find((h) => h.jobId === job.id)?.contactName, "Jordan <Sample>");
  assert.deepEqual(store.application(job.id), before);

  await post(`/job/${job.id}/told`, { csrf, pay: "a lot" });
  assert.equal(store.said(job.id)?.payLow, 151_000);
  assert.equal((await post(`/job/${job.id}/told`, { name: "no token" })).status, 403);
  await post(`/job/${job.id}/told`, { csrf });
  assert.equal(store.said(job.id), undefined);
});

test("saving or deleting a search, removing a board and hiding a company say what happened and can be undone", async () => {
  const read = async (path: string) => (await fetch(`${base}${path}`)).text();
  const undo = async (page: string) => post("/undo", { csrf, move: /name="move" value="(\d+)"/.exec(page)![1]! });
  const find = (name: string) => store.listSearches().find((s) => s.name === name);

  await post("/searches/save", { csrf, name: "Wide net", enabled: "on" });
  const made = await read("/searches");
  const all = Number(/Saved &quot;Wide net&quot;: (\d+) match/.exec(made)![1]);
  assert.ok(all > 0);
  const first = find("Wide net")!;
  await post("/searches/save", { csrf, id: String(first.id), name: "Wide net", enabled: "on", titleKeywords: "zzz-no-such-title" });
  const narrowed = await read("/searches");
  assert.match(narrowed, new RegExp(`Saved &quot;Wide net&quot;: 0 matches now, ${all} before\\.`));
  await undo(narrowed);
  assert.deepEqual(find("Wide net"), first);

  await post(`/searches/${first.id}/delete`, { csrf });
  assert.equal(find("Wide net"), undefined);
  const deleted = await read("/searches");
  assert.match(deleted, /Deleted the search &quot;Wide net&quot;/);
  await undo(deleted);
  assert.deepEqual(find("Wide net"), first, "it comes back under its own number");
  await post(`/searches/${first.id}/delete`, { csrf });
  const again = await read("/searches");
  await post("/searches/save", { csrf, name: "Wide net", enabled: "on" });
  await undo(again);
  assert.notEqual(find("Wide net")?.id, undefined, "an older page's Undo changes nothing");
  store.deleteSearch(find("Wide net")!.id);

  await post("/boards/add", { csrf, ats: "lever", token: "initech", company: "Initech" });
  await post("/boards/remove", { csrf, key: "lever:initech" });
  const gone = await read("/sources");
  assert.match(gone, /No longer watching Initech\. The jobs it brought in stay/);
  assert.doesNotMatch(gone, /value="lever:initech"/);
  await undo(gone);
  assert.match(await read("/sources"), /value="lever:initech"/);
  await post("/boards/remove", { csrf, key: "lever:initech" });

  await post("/company/mute", { csrf, name: "Initech", hide: "1" });
  const hidden = await read("/searches");
  assert.match(hidden, /Initech is hidden\./);
  await undo(hidden);
  assert.doesNotMatch(await read("/searches"), /<li>Initech /);
});

test("a hidden company leaves the inbox until it is shown again", async () => {
  store.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "g1", company: "Globex", title: "Zeppelin Wrangler" })] });
  const job = store.listJobs({ stages: ["new"] }).find((j) => j.company === "Globex")!;
  const inbox = async () => (await fetch(`${base}/?view=all`)).text();
  assert.match(await inbox(), /Zeppelin Wrangler/);
  assert.equal((await post("/company/mute", { name: "Globex", hide: "1" })).status, 403);
  const res = await post("/company/mute", { csrf, name: "Globex", hide: "1", back: `/job/${job.id}` });
  assert.equal(res.headers.get("location"), `/job/${job.id}`);
  assert.doesNotMatch(await inbox(), /Zeppelin Wrangler/);
  assert.match(await inbox(), /2 jobs from <a href="\/searches#hidden">/);
  assert.match(await (await fetch(`${base}/job/${job.id}`)).text(), /You hid this company/);
  assert.match(await (await fetch(`${base}/company?name=Globex`)).text(), /Show it again/);
  assert.match(await (await fetch(`${base}/searches`)).text(), /<li>Globex /);
  assert.equal((await post("/company/mute", { csrf, name: " ", hide: "1" })).status, 400);
  await post("/company/mute", { csrf, name: "Globex", hide: "0" });
  assert.match(await inbox(), /Zeppelin Wrangler/);
});

test("after accepting an offer, Applications lists the other live applications to withdraw", async () => {
  const [first, second] = store.listJobs({ includeInactive: true, stages: ["new", "saved", "applying", "applied", "screening", "interviewing", "offer", "accepted", "rejected"] }).map((j) => j.id);
  store.setStage(second!, "applied");
  store.setStage(first!, "accepted");
  const pipeline = await (await fetch(`${base}/pipeline`)).text();
  assert.match(pipeline, /Close out your other applications/);
  assert.match(pipeline, /please withdraw my application/);
  assert.match(await (await fetch(`${base}/today`)).text(), /href="\/pipeline#closeout"/);
  const res = await post(`/job/${second}/stage`, { csrf, stage: "withdrawn", note: "Withdrawn after accepting another offer", back: "/pipeline#closeout" }, { origin: base });
  assert.equal(res.headers.get("location"), "/pipeline#closeout");
  assert.equal(store.application(second!)?.stage, "withdrawn");
  assert.doesNotMatch(await (await fetch(`${base}/pipeline`)).text(), new RegExp(`action="/job/${second}/stage"`));
});

// What a browser checks before it lets a form be sent; a fetch in a test skips all of it.
test("number fields accept decimals and odd amounts, and input patterns compile", async () => {
  for (const [path, names] of [["/profile", ["yearsExperience", "minSalary"]], ["/searches", ["minPay"]]] as const) {
    const page = await (await fetch(base + path)).text();
    for (const name of names) {
      const input = page.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0];
      assert.ok(input, `${path} ${name}`);
      assert.match(input, /step="any"/, `${path} ${name}`);
    }
  }
  const sources = await (await fetch(base + "/sources")).text();
  const patterns = [...sources.matchAll(/ pattern="([^"]*)"/g)].map((m) => m[1]!);
  assert.ok(patterns.length);
  for (const p of patterns) {
    const re = new RegExp(`^(?:${p})$`, "v");
    assert.ok(re.test("acme-co_1.x"), p);
    assert.ok(!re.test("acme co"), p);
  }
});

test("a one-click change can be undone from the message that reports it, once", async () => {
  const id = store.listJobs({}).find((j) => j.title === "Data Scientist")!.id;
  const before = store.application(id);
  const events = store.stageEvents(id).length;
  assert.equal((await post(`/job/${id}/stage`, { csrf, stage: "dismissed", back: "/?view=all" })).status, 303);
  const page = await (await fetch(`${base}/?view=all`)).text();
  assert.match(page, /Moved to Not for me: Data Scientist at /);
  const moveId = /name="move" value="(\d+)"/.exec(page)?.[1];
  assert.ok(moveId);
  const undone = await post("/undo", { csrf, move: moveId });
  assert.equal(undone.headers.get("location"), "/?view=all");
  assert.deepEqual(store.application(id), before);
  assert.equal(store.stageEvents(id).length, events);
  await post("/undo", { csrf, move: moveId });
  assert.match(await (await fetch(`${base}/`)).text(), /Nothing was undone/);
  assert.match(await (await fetch(`${base}/static/app.js`)).text(), /data-picks/);
});

test("a latest start date flags postings that start later, on the job, the inbox and Today", async () => {
  store.upsertListing({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "990", company: "Initech", title: "Platform Engineer", descriptionText: "Python. Anticipated start date: September 2099." })] }, new Date().toISOString());
  const id = store.jobByExternal("greenhouse", "990")!.id;
  const page = async (path: string) => (await fetch(base + path)).text();
  assert.match(await page(`/job/${id}`), /<dt>Starts<\/dt><dd>As the posting says/);
  const form = { csrf, targetTitles: "Data Scientist", skills: "Python\nSQL", countries: "US", startBy: "2099-06-01" };
  assert.equal((await post("/profile", form, { origin: base })).status, 303);
  assert.match(await page("/profile"), /name="startBy" value="2099-06-01"/);
  const job = await page(`/job/${id}`);
  assert.match(job, /After the latest date you can \(Jun 1, 2099\)/);
  assert.match(job, /Before you apply[\s\S]*Starts after the latest date you can/);
  assert.match(await page("/?view=all&q=Platform+Engineer"), /Starts after Jun 1, 2099/);
  // Earlier tests leave an accepted offer with no start date; the plan sentences have their own tests.
  assert.match(await page("/today"), /Your start date/);
  assert.equal((await post("/profile", { ...form, startBy: "" }, { origin: base })).status, 303);
  assert.doesNotMatch(await page("/today"), /Your start date/);
});

test("an accepted offer with a start date gives Today a dated checklist for starting", async () => {
  const accepted = store.listJobs({ includeInactive: true, stages: ["accepted"] })[0]!;
  const offer = { base: 150000, bonus: 0, equityPerYear: 0, signOn: 0, relocation: 0, ptoDays: null, startDate: null, deadline: null, notes: "" };
  store.saveOffer(accepted.id, offer);
  assert.match(await (await fetch(`${base}/today`)).text(), /Add the start date to the .* offer/);
  const start = new Date(Date.now() + 20 * 86_400_000);
  store.saveOffer(accepted.id, { ...offer, startDate: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}` });
  const today = await (await fetch(`${base}/today`)).text();
  assert.match(today, /Starting at /);
  assert.match(today, /Give notice at your current job/);
  assert.match(today, /in 6 days/);
});

test("today's one thing can be done, put off and brought back", async () => {
  const page = async () => (await fetch(`${base}/today`)).text();
  const first = async () => /name="key" value="([^"]+)"/.exec(await page())?.[1];
  const key = await first();
  assert.ok(key);
  assert.equal((await post("/today/done", { csrf, key, how: "later" })).headers.get("location"), "/today");
  const after = await page();
  assert.match(after, /Back in 3 days/);
  assert.doesNotMatch(after, new RegExp(`name="key" value="${key}"`));
  await post("/undo", { csrf, move: /name="move" value="(\d+)"/.exec(after)![1]! });
  assert.equal(await first(), key);
  await post("/today/done", { csrf, key: "nothing:1", how: "done" });
  assert.match(await page(), /already off the list/);
});

test("a job pasted in is scored, saved once and shown on its own page", async () => {
  const form = { csrf, title: "Forecasting Lead", company: "Tyrell Paste", location: "Austin, TX", url: "https://jobs.example.com/77", text: "We build Python forecasts <b>daily</b>. 3+ years of experience." };
  assert.equal((await post("/jobs/add", { ...form, title: "" })).status, 400);
  assert.equal((await post("/jobs/add", { ...form, url: "javascript:alert(1)" })).status, 400);
  const to = (await post("/jobs/add", form)).headers.get("location")!;
  const page = await (await fetch(`${base}${to}`)).text();
  assert.match(page, /&lt;b&gt;daily/);
  assert.match(page, /\/100 /);
  assert.equal(store.getJob(Number(to.split("/").pop()))?.stage, "saved");
  assert.equal((await post("/jobs/add", form)).headers.get("location"), to);
});

test("passing on a job keeps the reason, and Not for me shows it", async () => {
  const j = store.listJobs({ stages: ["new"] })[0]!;
  await post(`/job/${j.id}/stage`, { csrf, stage: "dismissed", why: "Pay", back: "/?view=dismissed" });
  assert.equal(store.stageEvents(j.id).at(-1)?.note, "Not for me: Pay");
  assert.match(await (await fetch(`${base}/?view=dismissed`)).text(), /What put you off[\s\S]*<b>Pay<\/b>/);
  await post(`/job/${j.id}/stage`, { csrf, stage: "new" });
});

test("a role posted in several cities is one line, and can be passed on everywhere in one go", async () => {
  const descriptionText = "You will plan the harvest of every greenhouse in the region.\nYou will keep the growers informed about what comes next.";
  store.upsertListing({
    listingKey: "greenhouse:umbrella-farms",
    complete: true,
    jobs: ["Austin, TX", "Denver, CO", "Boston, MA"].map((locationText, n) => raw({ externalId: `farm-${n}`, company: "Umbrella Farms", title: "Harvest Planner", locationText, descriptionText })),
  });
  const list = async (view = "new") => (await (await fetch(`${base}/?view=${view}&q=harvest`)).text()).match(/<a class="pick [\s\S]*?<\/a>/g) ?? [];
  const rows = await list();
  assert.equal(rows.length, 1);
  assert.match(rows[0]!, /also in (Austin, TX|Denver, CO|Boston, MA) and 1 more place/);
  const id = Number(/data-job="(\d+)"/.exec(rows[0]!)![1]);
  const pane = await (await fetch(`${base}/job/${id}/pane`)).text();
  assert.equal(pane.match(/<a href="\/job\/\d+">(Austin|Denver|Boston)/g)?.length, 2);
  assert.match(pane, /Pass on the 2 other places too/);
  assert.match(await (await fetch(`${base}/job/${id}`)).text(), /Same role in/);
  await post(`/job/${id}/stage`, { csrf, stage: "dismissed", why: "Pay", places: "1", back: "/" });
  const home = await (await fetch(`${base}/`)).text();
  assert.match(home, /Harvest Planner at Umbrella Farms, in 3 places/);
  assert.equal((await list()).length, 0);
  assert.equal((await list("dismissed")).length, 3);
  await post("/undo", { csrf, move: /name="move" value="(\d+)"/.exec(home)![1]! });
  assert.equal((await list("dismissed")).length, 0);
  assert.equal((await list()).length, 1);
  await post(`/job/${id}/stage`, { csrf, stage: "dismissed", why: "Pay", back: "/" });
  assert.match((await list())[0]!, /also in/, "the other cities stay when only one is passed on");
  await post(`/job/${id}/stage`, { csrf, stage: "new" });
});

test("a long list of jobs starts short and grows on request", async () => {
  const jobs = Array.from({ length: 130 }, (_, n) => raw({ externalId: `bees-${n}`, company: `Beeworks ${n}`, title: "Beekeeper", descriptionText: `Hive number ${n} needs care.` }));
  store.upsertListing({ listingKey: "greenhouse:beeworks", complete: true, jobs });
  const page = async (more = "") => (await fetch(`${base}/?view=all&q=beekeeper${more}`)).text();
  const rows = (body: string) => body.match(/<a class="pick /g)?.length;
  const first = await page();
  assert.equal(rows(first), 100);
  assert.match(first, /Showing 100 of 130\. <a href="[^"]*show=200#n100">Show 30 more</);
  const longer = await page("&show=200");
  assert.equal(rows(longer), 130);
  assert.match(longer, /id="n100"/);
  assert.match(longer, /data-back="[^"]*show=200"/, "saving a job from the longer list comes back to it");
  assert.equal(rows(await page("&show=-5")), 100);
});

test("the reading pane, Find and the settings pages answer", async () => {
  const j = store.listJobs({})[0]!;
  const pane = await (await fetch(`${base}/job/${j.id}/pane?back=//evil.example`)).text();
  assert.match(pane, /name="back" value="\/"/);
  assert.doesNotMatch(pane, /<html/);
  assert.equal((await fetch(`${base}/job/999999/pane`)).status, 404);
  const hits = (await (await fetch(`${base}/find?q=progress`, { headers: { accept: "application/json" } })).json()) as { href: string }[];
  assert.equal(hits[0]!.href, "/insights");
  assert.match(await (await fetch(`${base}/find?q=%3Cnone%3E`)).text(), /Nothing is called (?:"|&#?\w+;)&lt;none&gt;.*href="\/\?view=all&amp;q=%3Cnone%3E">Look for it in Jobs/);
  assert.match(await (await fetch(`${base}/settings/people`)).text(), /Not connected/);
  assert.match(await (await fetch(`${base}/settings/backup`)).text(), /Back up now/);
  await post("/settings/backup", { csrf });
  assert.match(await (await fetch(`${base}/settings/backup`)).text(), /keeps no files to back up/);
});

test("Find leads to parts of pages that exist", async () => {
  const missing: string[] = [];
  // These show only when there is something to list.
  const parts = pageLinks(false).filter((p) => p.href.includes("#") && !/#(?:exempt|gaps|titles|market)$/.test(p.href));
  assert.ok(parts.length > 12);
  for (const p of parts) {
    const [path, id] = p.href.split("#");
    if (!(await (await fetch(`${base}${path}`)).text()).includes(`id="${id}"`)) missing.push(p.href);
  }
  assert.deepEqual(missing, []);
});

test("a Jobs filter that finds nothing offers what the postings themselves mention", async () => {
  const page = async (q: string) => (await fetch(`${base}/?${new URLSearchParams({ view: "all", q })}`)).text();
  const word = "zyxwv";
  store.upsertListing({ listingKey: "greenhouse:wider", complete: false, jobs: [raw({ externalId: "wider", title: "Actuarial Modeller", company: "Vandelay", descriptionText: `We use ${word} daily.` })] });
  assert.match(await page(`${word} actuarial`), /<a href="\/\?view=all&amp;q=%22zyxwv%22\+actuarial">1 mentions “zyxwv” in the posting<\/a>/);
  assert.doesNotMatch(await page("qqqqq"), /in the posting<\/a>/);
});

test("the Jobs filter box reads plain words, and quick filters write into it and out of it", async () => {
  const page = async (path: string) => (await fetch(`${base}${path}`)).text();
  const on = await page("/?view=all&q=data%2C+remote");
  assert.match(on, /Read as: “data” in the title, company or place; remote\./);
  assert.match(on, /class="chip on" href="\/\?view=all&amp;q=data" aria-current="true">Remote</);
  assert.doesNotMatch(await page("/?view=all&q=scientist"), /Read as:/);
  assert.match(await page("/?view=all&q=%3Cscript%3E+remote"), /Read as:/);
  assert.ok(!(await page("/?view=all&q=%22%3Cscript%3Ex%22")).includes("<script>x"));
});

test("compare, the company order and the job page's new panels open", async () => {
  const page = async (path: string) => {
    const r = await fetch(`${base}${path}`);
    assert.equal(r.status, 200, path);
    return r.text();
  };
  assert.match(await page("/compare"), /Compare saved jobs/);
  assert.match(await page("/compare?job=999999&job=x"), /Pick two or more|Save at least two/);
  assert.match(await page("/companies?sort=new"), /Most new jobs this week first/);
  assert.match(await page("/companies?all=1"), /Companies with open jobs/);
  assert.match(await page("/searches"), /<details ><summary>More filters<\/summary>[\s\S]*We Work Remotely/);
  assert.match(await page("/insights"), /What jobs that fit you pay/);
  assert.match(await page("/job/1"), /Is it still open\?/);
});

test("a cover note follows the user's own letter and names sentences sent before", async () => {
  const [job] = store.listJobs({ text: "Data Scientist" });
  store.upsertListing({ listingKey: "greenhouse:initech", complete: true, jobs: [raw({ externalId: "note-1", company: "Initech", title: "Research Engineer" })] });
  const other = store.listJobs({ text: "Research Engineer" }).find((j) => j.company === "Initech");
  assert.match(await (await fetch(`${base}/job/${job!.id}`)).text(), /Keep it in Settings/);
  assert.equal((await post("/materials/letter", { csrf, letter: "x".repeat(10_001) }, { origin: base })).status, 400);
  assert.equal((await post("/materials/letter", { csrf, letter: "I like <b>quiet</b> work.\r\nTruly." }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/materials`)).text(), /name="letter"[^>]*>I like &lt;b&gt;quiet&lt;\/b&gt; work\.\nTruly\.</);
  store.recordSent(other!.id, "cover note", "I shipped the PyTorch models that three of our product teams use.");
  assert.equal((await post(`/job/${job!.id}/kit/cover`, { csrf }, { origin: base })).status, 303);
  assert.match(aiCalls.at(-1)!.prompt, /<own_letter>\nI like/);
  const body = await (await fetch(`${base}/job/${job!.id}`)).text();
  assert.match(body, /One sentence is the same as in a note you sent before[\s\S]*Sent to Initech/);
  assert.match(body, /Most cover notes say “perfect fit”/);
  assert.ok(!body.includes("Keep it in Settings"));
  assert.equal((await post("/materials/letter", { csrf, letter: "" }, { origin: base })).status, 303);
  assert.match(await (await fetch(`${base}/job/${job!.id}`)).text(), /changed since/, "the draft followed a letter that is gone");
});

test("a job posted again under another company name says so, before and after applying there", async () => {
  const text = Array.from({ length: 12 }, (_, i) => `- Task ${i}: own the ${i}th service from its design to its running in production, and report on it.`).join("\n");
  const jobs = [["961", "Initech"], ["962", "Globex Staffing"]].map(([externalId, company]) => raw({ externalId: externalId!, company: company!, title: `Platform Engineer ${externalId}`, descriptionText: text }));
  store.upsertListing({ listingKey: "greenhouse:initech", complete: false, jobs }, new Date().toISOString());
  const [mine, copy] = ["961", "962"].map((id) => store.jobByExternal("greenhouse", id)!.id);
  assert.match(await (await fetch(`${base}/job/${mine}`)).text(), new RegExp(`Probably the same job</h2>[\\s\\S]*href="/job/${copy}"[\\s\\S]*Apply through one of them only`));
  store.setStage(copy!, "applied", "Applied");
  assert.match(await (await fetch(`${base}/job/${mine}`)).text(), /already applied to what looks like the same job at Globex Staffing/);
});

test("before the first check for jobs, Today and Jobs say how to start", async () => {
  const own = new Store(":memory:");
  const other = createApp({ store: own, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false });
  await new Promise<void>((resolve) => other.server.listen(0, "127.0.0.1", resolve));
  const at = `http://127.0.0.1:${(other.server.address() as AddressInfo).port}`;
  try {
    const today = await (await fetch(`${at}/today`)).text();
    assert.match(today, /Look for your first jobs/);
    assert.doesNotMatch(today, /done for today/);
    assert.match(await (await fetch(`${at}/`)).text(), /No jobs yet\. Add/);
    // A first check that no source answered leaves the same start, not "done for today".
    own.finishRun(own.startRun("lever:globex"), { ok: false, error: "Network error" });
    assert.match(await (await fetch(`${at}/today`)).text(), /Look for your first jobs/);
    own.finishRun(own.startRun("lever:globex"), { ok: true });
    assert.match(await (await fetch(`${at}/today`)).text(), /You(?:'|&#39;)re done for today/);
  } finally {
    other.server.close();
    own.close();
  }
});
