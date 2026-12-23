// Synthetic permit rows; employer names are invented.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AddressInfo } from "node:net";
import { normalizeConfig } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { downloadIePermits } from "../src/employers.ts";
import { setFetcher } from "../src/sources/http.ts";
import { iePermitsFile, iePermitsPage, parseIePermits } from "../src/sources/iepermits.ts";
import { createApp } from "../src/web/server.ts";
import { PROFILE, raw, zip } from "./helpers.ts";

after(() => setFetcher(null));

const ROWS = [
  ["Permits issued to companies"],
  ["Employer Name", "Permits Issued Jan", "Permits Issued Feb", "Permits Issued Mar", "Total"],
  ["Globex Ireland Limited", "2", "", "3", "5"],
  ["Umbra Systems Ltd", "1", "", "", "1"],
  ["Hooli Ireland Limited", "1", "", "", "1"],
  ["Hooli R&D Unlimited Company", "7", "", "", "7"],
  ["Initech Limited", "1", "", "", "1"],
  ["Initech Ltd.", "", "1", "", "1"],
  ["Total", "12", "1", "3", "16"],
];
const link = (href: string) => `<a href="${href}">file</a>`;
const PATH = "/en/publications/publication-files/employment-permits-issued-to-companies-2026.xlsx";

test("only the company file on the department's own site is accepted", () => {
  assert.equal(iePermitsFile(link("/en/x/employment-permits-by-county-2026.xlsx") + link(PATH), 2026), `https://enterprise.gov.ie${PATH}`);
  assert.equal(iePermitsFile(link(`https://evil.example${PATH}`), 2026), undefined);
  assert.equal(iePermitsFile(link(PATH), 2025), undefined);
});

test("rows are read by their header, with the months covered", async () => {
  const { entries, period } = await parseIePermits(ROWS, 2026);
  assert.equal(period, "January to March 2026");
  assert.deepEqual([entries.size, entries.get("initech")?.permits], [5, 2]);
  await assert.rejects(parseIePermits([["Name", "Count"]], 2026), /permits issued to companies/);
});

const cell = (v: string) => (/^\d+$/.test(v) ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t>${v}</t></is></c>`);
const WORKBOOK = zip({ "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${ROWS.map((r) => `<row>${r.map(cell).join("")}</row>`).join("")}</sheetData></worksheet>` });

test("the file downloads, falling back a year when the new one has none yet", async () => {
  const st = new Store(":memory:");
  assert.equal(st.iePermitsLoaded(), undefined);
  const asked: string[] = [];
  setFetcher(async (url) => {
    asked.push(url);
    if (url === iePermitsPage(2027)) return new Response("", { status: 404 });
    return url === iePermitsPage(2026) ? new Response(link(PATH)) : new Response(new Uint8Array(WORKBOOK));
  });
  const r = await downloadIePermits(st, {}, 2027);
  setFetcher(async () => new Response("no links"));
  await assert.rejects(downloadIePermits(st, {}, 2027), /may have moved/);
  setFetcher(null);
  assert.deepEqual(asked, [iePermitsPage(2027), iePermitsPage(2026), `https://enterprise.gov.ie${PATH}`]);
  assert.deepEqual(r, { names: 5, period: "January to March 2026" });
  assert.equal(st.iePermitsLoaded()?.names, 5);
  assert.deepEqual([st.iePermits("Globex")?.match, st.iePermits("Globex")?.permits, st.iePermits("Umbra")?.match], ["exact", 5, "similar"]);
  // Of two arms of one employer, the one with most permits is shown.
  assert.deepEqual([st.iePermits("Hooli")?.permits, st.iePermits("Hooli")?.match], [7, "exact"]);
  assert.equal(st.iePermits("Nobody Here"), null);
  assert.equal(st.iePermits("Brandname", { Brandname: "Initech Limited" })?.permits, 2);
  st.close();
});

test("Irish jobs show the permits, others do not, and the posting's own facts are on the page", async () => {
  const st = new Store(":memory:");
  const { entries, period } = await parseIePermits(ROWS, 2026);
  st.importIePermits(entries, period);
  st.upsertListing({
    listingKey: "greenhouse:globex", complete: true,
    jobs: [
      raw({ externalId: "1", company: "Globex", locationText: "Dublin, Ireland", descriptionText: "We've raised $40M from investors. You will report to the Head of Data.\n\nWhat success looks like\n- Faster reports\n- Fewer errors\n\nWe do not permit the use of AI tools in the application process." }),
      raw({ externalId: "2", company: "Globex", title: "Data Engineer", locationText: "New York, NY" }),
    ],
  });
  st.rescoreAll(PROFILE);
  const { server } = createApp({ store: st, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false, notifier: async () => {} });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const get = async (path: string) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)).text();
  const [irish, us, company, list, sources] = await Promise.all([get("/job/1"), get("/job/2"), get("/company?name=Globex"), get("/?view=all"), get("/sources")]);
  server.close();
  st.close();
  assert.match(irish, /<b>5<\/b> permits issued, January to March 2026/);
  assert.match(irish, /Head of Data/);
  assert.match(irish, /What they will judge you on/);
  assert.match(irish, /does not allow AI in applications/);
  assert.doesNotMatch(us, /Work permits in Ireland/);
  assert.match(company, /Work permits in Ireland/);
  assert.match(company, /Says it raised \$40M/);
  assert.equal(list.match(/Irish permits issued/g)?.length, 1);
  assert.match(sources, /5 employers, January to March 2026/);
});
