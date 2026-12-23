// Synthetic register rows; employer names are invented.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AddressInfo } from "node:net";
import { normalizeConfig } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { downloadUkSponsors } from "../src/employers.ts";
import { setFetcher } from "../src/sources/http.ts";
import { parseUkRegister, ukMatch, ukRegisterFile, UK_REGISTER_LOOKUP } from "../src/sources/uksponsors.ts";
import { createApp } from "../src/web/server.ts";
import { PROFILE, raw } from "./helpers.ts";

after(() => setFetcher(null));

const FILE = "https://assets.publishing.service.gov.uk/media/abc/register.csv";
const CSV = `Organisation Name,Town/City,County,Type & Rating,Route
"Globex UK Limited",London,,Worker (A rating),Skilled Worker
"Globex UK Limited",London,,Worker (A rating),Global Business Mobility: Senior or Specialist Worker
Quillwork Holdings Ltd t/a Quill,Leeds,,Worker (A rating),Skilled Worker
Initech Limited,Bath,,Worker (B rating),Skilled Worker
Umbra Systems Ltd,York,,Worker (A rating),Skilled Worker
Charity Of Hooli,Hull,,Temporary Worker (A rating),Charity Worker
The Ramble,Hull,,Worker (A rating),Skilled Worker
Hexa Gridwork Ltd,London,,Worker (A rating),Skilled Worker
`;
const lookup = (url: string) => ({ details: { attachments: [{ url: "https://assets.publishing.service.gov.uk/x.pdf", content_type: "application/pdf" }, { url, content_type: "text/csv" }] } });

test("only a CSV on GOV.UK's own file host is accepted", () => {
  assert.equal(ukRegisterFile(lookup(FILE)), FILE);
  for (const bad of [lookup("https://assets.publishing.service.gov.uk.evil.example/r.csv"), lookup("http://assets.publishing.service.gov.uk/r.csv"), {}, null]) assert.throws(() => ukRegisterFile(bad), /no CSV/);
});

test("the register groups routes by employer and splits trading names", () => {
  const m = parseUkRegister(CSV);
  assert.equal(m.get("quill")?.name, "Quillwork Holdings Ltd t/a Quill");
  assert.equal(m.get("initech")?.bRated, true);
  assert.equal([...m.values()].find((e) => e.name === "Globex UK Limited")?.routes.length, 2);
  assert.throws(() => parseUkRegister("Name,Count\nx,1"), /register of licensed sponsors/);
});

test("a UK arm is the same employer; other corporate words are only similar", () => {
  assert.equal(ukMatch("globex", "globex uk"), "exact");
  assert.equal(ukMatch("umbra", "umbra systems"), "similar");
  assert.equal(ukMatch("globex", "globex care homes"), undefined);
});

test("the register downloads, replaces itself and is found by company name", async () => {
  const st = new Store(":memory:");
  assert.equal(st.ukSponsorsLoaded(), undefined);
  const asked: string[] = [];
  setFetcher(async (url) => (asked.push(url), url === UK_REGISTER_LOOKUP ? Response.json(lookup(FILE)) : new Response(CSV)));
  const names = await downloadUkSponsors(st);
  assert.equal(await downloadUkSponsors(st), names);
  setFetcher(null);
  assert.deepEqual(asked.slice(0, 2), [UK_REGISTER_LOOKUP, FILE]);
  assert.equal(st.ukSponsorsLoaded()?.names, names);
  assert.deepEqual([st.ukSponsor("Globex")?.match, st.ukSponsor("Umbra")?.match, st.ukSponsor("Hexagridwork")?.match], ["exact", "similar", "similar"]);
  assert.equal(st.ukSponsor("Ramble"), null);
  assert.equal(st.ukSponsor("Nobody Here"), null);
  assert.equal(st.ukSponsor("Brandname", { Brandname: "Initech Limited" })?.name, "Initech Limited");
  st.close();
});

test("UK jobs show the licence, others do not, and a filter can be kept as a tab", async () => {
  const st = new Store(":memory:");
  st.importUkSponsors(parseUkRegister(CSV));
  st.upsertListing({
    listingKey: "greenhouse:globex", complete: true,
    jobs: [
      raw({ externalId: "1", company: "Globex", locationText: "London, UK", descriptionText: "We use Python.\n\nInterview process\n- Recruiter call\n- Take-home task\n- Final interview\n\nWe offer 25 days of paid holiday." }),
      raw({ externalId: "2", company: "Globex", title: "Data Engineer", locationText: "New York, NY" }),
      raw({ externalId: "3", company: "Initech", title: "Data Scientist", locationText: "London, UK" }),
    ],
  });
  st.rescoreAll(PROFILE);
  const app = createApp({ store: st, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const get = async (path: string) => (await fetch(base + path)).text();
  const post = (path: string, body: Record<string, string>) =>
    fetch(base + path, { method: "POST", redirect: "manual", headers: { origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: app.csrf, ...body }) });
  try {
    const id = (title: string, company: string) => st.listJobs({}).find((j) => j.title === title && j.company === company)!.id;
    assert.equal((await get("/?view=all")).split(">UK licensed sponsor<").length, 2);
    const uk = await get(`/job/${id("Machine Learning Engineer", "Globex")}`);
    assert.match(uk, /Globex UK Limited[\s\S]*Skilled Worker route/);
    assert.match(uk, /What the posting says to expect[\s\S]*Take-home task[\s\S]*on your own time/);
    assert.match(uk, /<dt>Benefits<\/dt>/);
    assert.doesNotMatch(await get(`/job/${id("Data Engineer", "Globex")}`), /Sponsoring in the UK/);
    assert.match(await get(`/job/${id("Data Scientist", "Initech")}`), /B rated/);
    assert.match(await get("/company?name=Globex"), /Sponsoring in the UK/);
    assert.match(await get("/sources"), /Open Government Licence v3\.0/);

    assert.doesNotMatch(await get("/?view=all"), /Keep this filter as a tab/);
    assert.match(await get("/?view=all&q=engineer&country=United+Kingdom"), /Keep this filter as a tab/);
    const kept = await post("/searches/keep", { name: "UK engineers", q: "not scientist", country: "United Kingdom" });
    assert.equal(kept.status, 303);
    const tab = await get(kept.headers.get("location")!);
    assert.match(tab, /Machine Learning Engineer/);
    assert.doesNotMatch(tab, /Data Engineer|Data Scientist/);
    assert.equal((await post("/searches/keep", { name: "UK engineers", q: "python" })).status, 400);
    assert.equal((await post("/searches/keep", { name: "Empty" })).status, 400);
    assert.match(await get("/searches?edit=1"), /name="plain"[^>]*value="not scientist"/);
    const saved = st.listSearches()[0]!;
    await post("/searches/keep", { name: "Narrower", q: "python", search: String(saved.id) });
    const narrow = st.listSearches().find((s) => s.name === "Narrower")!.spec;
    assert.deepEqual([narrow.plain, narrow.country], ["not scientist, python", "United Kingdom"]);
  } finally {
    app.server.close();
    st.close();
  }
});
