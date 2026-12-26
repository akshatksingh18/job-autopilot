import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { xlsxRows, parseRow, columnIndex, decodeXml } from "../src/sources/xlsx.ts";
import { annualWage, fiscalYearOf, LCA_PAGE, LcaAggregate, lcaLinks, lcaRows, recentLca, similarTitle, titleCore, usState, type LcaRow } from "../src/sources/lca.ts";
import { setFetcher } from "../src/sources/http.ts";
import type { PageContext } from "../src/web/layout.ts";
import { sponsorSection, visaBadge } from "../src/web/views.ts";
import { filingText, newerQuarterLikely, placesStaff } from "../src/core/filings.ts";
import { fitReasons } from "../src/core/fitwords.ts";
import { hasSponsorEvidence, NO_RECORD_FLAG, scoreJob } from "../src/core/score.ts";
import { payBenchmark, type LcaGroup } from "../src/core/pay.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { downloadLca, importLcaFiles, pickLcaFiles } from "../src/employers.ts";
import { matchNotice, notifyCommand } from "../src/notify.ts";
import { Store } from "../src/db/store.ts";
import { PROFILE, raw, record, zip } from "./helpers.ts";

const HEADER = ["CASE_NUMBER", "CASE_STATUS", "DECISION_DATE", "VISA_CLASS", "JOB_TITLE", "SOC_CODE", "FULL_TIME_POSITION", "EMPLOYER_NAME", "TRADE_NAME_DBA", "WORKSITE_CITY", "WORKSITE_STATE", "WAGE_RATE_OF_PAY_FROM", "WAGE_UNIT_OF_PAY", "PREVAILING_WAGE", "PW_UNIT_OF_PAY", "PW_WAGE_LEVEL", "NEW_EMPLOYMENT", "CHANGE_EMPLOYER", "SECONDARY_ENTITY"];

/** An LCA-shaped workbook: strings shared, numbers inline, one row with a gap and one empty row. */
function lcaWorkbook(rows: (string | number)[][]): Buffer {
  const strings: string[] = [];
  const sid = (s: string) => {
    const i = strings.indexOf(s);
    return i >= 0 ? i : strings.push(s) - 1;
  };
  const col = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : "A" + String.fromCharCode(65 + i - 26));
  const xmlRows = [HEADER, ...rows].map((r, ri) => {
    const cells = r
      .map((v, ci) => (v === "" ? "" : typeof v === "number" ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${sid(v)}</v></c>`))
      .join("");
    return `<row r="${ri + 1}">${cells}</row>`;
  });
  const sst = `<?xml version="1.0"?><sst count="${strings.length}">${strings.map((s) => `<si><t>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</t></si>`).join("")}</sst>`;
  return zip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": sst,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${xmlRows.join("")}<row r="99"/></sheetData></worksheet>`,
  });
}

// Excel serials: 46000 = 2025-12-09 (FY2026), 45700 = 2025-02-12 (FY2025).
const ROWS: (string | number)[][] = [
  ["I-1", "Certified", 46000, "H-1B", "Machine Learning Engineer II", "15-2051", "Y", "ACME ROBOTICS INC", "", "New York", "NY", 150000, "Year", 120000, "Year", "II", 1, 0, "N"],
  ["I-2", "Certified", 46000, "H-1B", "Senior Machine Learning Engineer", "15-2051", "Y", "Acme Robotics, Inc.", "", "New York", "NY", 170000, "Year", 140000, "Year", "III", 0, 1, "Y"],
  ["I-3", "Certified", 46000, "H-1B", "ML Engineer", "15-2051", "Y", "ACME ROBOTICS INC", "", "Austin", "TX", 80, "Hour", 60, "Hour", "II"],
  ["I-4", "Certified", 46000, "H-1B", "Machine Learning Engineer", "15-2051", "Y", "ACME ROBOTICS INC", "", "New York", "NY", 190000, "Year", "", "", "Level IV"],
  ["I-5", "Denied", 46000, "H-1B", "Machine Learning Engineer", "15-2051", "Y", "ACME ROBOTICS INC", "", "New York", "NY", 999000, "Year", "", "", ""],
  ["I-6", "Certified", 46000, "H-1B", "Machine Learning Engineer", "15-2051", "N", "ACME ROBOTICS INC", "", "New York", "NY", 50000, "Year", "", "", ""],
  ["I-7", "Certified", 46000, "H-1B", "Machine Learning Engineer", "15-2051", "Y", "ACME ROBOTICS INC", "", "New York", "NY", 12, "Year", "", "", ""],
  ["I-8", "Certified", 45700, "E-3 Australian", "Data Scientist", "15-2051", "Y", "Globex LLC", "Globex AI", "Boston", "MA", 9000, "Month", "", "", "I"],
];

test("xlsx reader decodes cells, gaps and entities", () => {
  assert.equal(columnIndex("A"), 0);
  assert.equal(columnIndex("AB"), 27);
  assert.equal(decodeXml("R&amp;D &lt;x&gt; _x000D_"), "R&D <x> \r");
  assert.deepEqual(parseRow(`<c r="A1" t="s"><v>1</v></c><c r="C1"><v>42</v></c><c r="D1" t="inlineStr"><is><t>a&amp;b</t></is></c>`, ["zero", "one"]), ["one", "", "42", "a&b"]);
});

test("LCA rows: only certified full-time filings with sane wages, annualised", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-lca-"));
  try {
    const file = join(dir, "LCA_Disclosure_Data_FY2026_Q1.xlsx");
    writeFileSync(file, lcaWorkbook(ROWS));
    const all: string[][] = [];
    for await (const r of xlsxRows(file)) all.push(r);
    assert.equal(all[0]![1], "CASE_STATUS");
    assert.equal(all[3]![11], "80");
    const rows = [];
    for await (const r of lcaRows(xlsxRows(file), 2026)) rows.push(r);
    assert.deepEqual(rows.map((r) => r.wage), [150000, 170000, 166400, 190000, 108000]);
    assert.equal(rows[3]!.level, "IV");
    assert.equal(rows[2]!.pw, 124800);
    assert.equal(rows[4]!.year, 2025);
    assert.ok(rows[4]!.keys.length >= 2, "trade name indexed too");
    assert.deepEqual(rows.map((r) => [r.hire, r.placed]), [[true, false], [true, true], [false, false], [false, false], [false, false]], "a new job and a move are hires; an extension is not");

    // A stored (uncompressed) workbook reads the same.
    writeFileSync(file, zip({ "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>x</t></is></c></row></sheetData></worksheet>` }, true));
    const stored: string[][] = [];
    for await (const r of xlsxRows(file)) stored.push(r);
    assert.deepEqual(stored, [["x"]]);

    writeFileSync(file, lcaWorkbook([]).subarray(0, 100));
    await assert.rejects(async () => {
      for await (const _ of xlsxRows(file)) void _;
    }, /not a zip/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("LCA helpers: wages, fiscal years, titles and states", () => {
  assert.equal(annualWage("50", "Hour"), 104000);
  assert.equal(annualWage("4,000", "Bi-Weekly"), 104000);
  assert.equal(annualWage("150000", "Hour"), undefined);
  assert.equal(annualWage("x", "Year"), undefined);
  assert.equal(fiscalYearOf("2025-10-01"), 2026);
  assert.equal(fiscalYearOf("2025-09-30"), 2025);
  assert.equal(titleCore("Sr. Software Engineer II"), "engineer software");
  assert.equal(titleCore("Senior Software Engineer"), titleCore("Software Engineer I"));
  assert.ok(similarTitle(titleCore("Machine Learning Engineer"), titleCore("Senior Machine Learning Engineer, Ads")));
  assert.ok(!similarTitle(titleCore("Software Engineer"), titleCore("Data Engineer")));
  assert.equal(usState("New York, NY"), "NY");
  assert.equal(usState("Remote - California"), "CA");
  assert.equal(usState("Seattle"), "WA");
  assert.equal(usState("Washington, DC"), "DC");
  assert.equal(usState("New York, NY or Austin, TX"), undefined);
  assert.equal(usState("London"), undefined);
});

const group = (over: Partial<LcaGroup>): LcaGroup => ({
  employer: "ACME ROBOTICS INC",
  year: 2026,
  titleCore: titleCore("Machine Learning Engineer"),
  title: "Machine Learning Engineer",
  state: "NY",
  soc: "15-2051",
  n: 4,
  wages: [140000, 150000, 160000, 170000],
  pw: [120000, 130000],
  levels: { II: 3, III: 1 },
  hires: 2,
  placed: 0,
  ...over,
});

test("pay benchmark narrows to similar titles and the posting's state, and judges posted pay", () => {
  const groups = [group({}), group({ state: "TX", wages: [90000, 95000, 100000], n: 3 }), group({ titleCore: "manager product", title: "Product Manager", wages: [300000], n: 1 })];
  const job = record({ title: "Senior Machine Learning Engineer", locationText: "New York, NY" });
  const b = payBenchmark(job, groups)!;
  assert.equal(b.scope, "NY");
  assert.equal(b.n, 4);
  assert.equal(b.p50, 155000);
  assert.equal(b.level, "II");
  assert.equal(b.verdict, "unstated");

  const remote = payBenchmark(record({ title: "ML Engineer", locationText: "Remote" }), groups);
  assert.equal(remote?.n, 0, "ML abbreviation does not match the spelled-out title");
  const spelled = payBenchmark(record({ title: "Machine Learning Engineer", locationText: "Remote" }), groups)!;
  assert.equal(spelled.scope, "all states");
  assert.equal(spelled.n, 7);

  const low = payBenchmark({ ...job, salary: { min: 100000, max: 120000, currency: "USD", interval: "year", origin: "text" } }, groups)!;
  assert.equal(low.verdict, "below");
  const high = payBenchmark({ ...job, salary: { min: 100, currency: "USD", interval: "hour", origin: "text" } }, groups)!;
  assert.equal(high.verdict, "above");
  assert.deepEqual(high.posted, { lo: 208000, hi: 208000 });
  const old = payBenchmark(job, [group({ year: 2026 }), group({ year: 2025 }), group({ year: 2024, wages: [1, 2, 3] })])!;
  assert.deepEqual(old.years, [2026, 2025]);
  assert.equal(old.n, 8);
});

test("LCA import replaces its years, matches employers and feeds the salary score", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-lca-"));
  const store = new Store(":memory:");
  try {
    const q1 = join(dir, "LCA_Disclosure_Data_FY2026_Q1.xlsx");
    const q2 = join(dir, "LCA_Disclosure_Data_FY2026_Q2.xlsx");
    const copy = join(dir, "LCA_Disclosure_Data_FY2026_Q1 (1).xlsx");
    writeFileSync(q1, lcaWorkbook([ROWS[0]!.map((v, i) => (i === 11 ? 160000 : v))]));
    writeFileSync(q2, lcaWorkbook(ROWS));
    assert.deepEqual(pickLcaFiles([copy, q1, q2]), { read: [copy, q2], skipped: [q1] }, "each quarter is read once");

    writeFileSync(copy, readFileSync(q1));
    const res = await importLcaFiles(store, [q1, q2, copy]);
    assert.deepEqual(store.lcaQuarters(), { 2026: [1, 2] });
    assert.deepEqual(res.years, [2025, 2026]);
    assert.equal(res.files.find((f) => f.file.endsWith("(1).xlsx"))?.skipped !== undefined, true);
    assert.equal(res.files.find((f) => f.file.endsWith("Q1.xlsx"))?.filings, 1);
    assert.equal(res.files.find((f) => f.file.endsWith("Q2.xlsx"))?.filings, 5);
    assert.ok(store.lcaLoaded());
    assert.deepEqual(store.lcaSummary().map((y) => y.year), [2026, 2025]);
    assert.equal(store.lcaGroups("Globex AI", {}).length, 1, "matched through the trade name");

    store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw({ externalId: "1", title: "Machine Learning Engineer", descriptionText: "Python and PyTorch." })] });
    store.rescoreAll(PROFILE);
    const job = store.listJobs({ limit: 5 })[0]!;
    const salary = job.score!.parts.find((p) => p.key === "salary")!;
    assert.equal(job.score!.pay?.n, 4);
    assert.match(salary.detail, /4 similar certified LCAs pay a median of \$165k/);
    assert.equal(salary.points, 4);
    assert.deepEqual(job.score!.filings && { ...job.score!.filings, name: job.score!.filings.name.toLowerCase().replace(/[.,]/g, "") }, { name: "acme robotics inc", year: 2026, n: 5, hires: 3 });
    assert.ok(hasSponsorEvidence(job), "filings for new hires are signs of sponsorship");

    // Re-importing a year replaces it rather than adding to it.
    const again = await importLcaFiles(store, [q1, q2]);
    assert.deepEqual(again.years, [2025, 2026]);
    assert.equal(store.lcaGroups("Acme Robotics", {}).reduce((a, g) => a + g.n, 0), 5);

    const bad = join(dir, "notes.xlsx");
    writeFileSync(bad, zip({ "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c t="inlineStr"><is><t>hello</t></is></c></row></sheetData></worksheet>` }));
    const failed = await importLcaFiles(store, [bad]);
    assert.match(failed.files[0]!.error ?? "", /not an LCA disclosure file/);
    assert.deepEqual(failed.years, []);
    assert.equal(store.lcaSummary().length, 2, "a failed import keeps what was loaded");
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A store holding filings: employer, title, state, how many, of those to hire, of those placed elsewhere. */
function filed(rows: [string, string, string, number, number, number?][], year = 2026): Store {
  const store = new Store(":memory:");
  const agg = new LcaAggregate();
  for (const [employer, title, state, n, hires, placed = 0] of rows)
    for (let i = 0; i < n; i++) {
      const row: LcaRow = { employer, keys: [employer.toLowerCase().replace(/[.,]| inc| llc/g, "").trim()], title, soc: "15-2051", city: "", state, wage: 150000 + i, pw: null, level: "II", visa: "H-1B", year, hire: i < hires, placed: i < placed };
      agg.add(row);
    }
  store.importLca(agg);
  return store;
}

test("the newest year's files are found on the department's page and nowhere else", () => {
  const link = (y: number, q: number, at = "https://www.dol.gov/media/") => `<a href="${at}LCA_Disclosure_Data_FY${y}_Q${q}.xlsx">x</a>`;
  const page = [1, 2, 3, 4].map((q) => link(2025, q, "/sites/files/")).join("") + link(2026, 1) + link(2026, 2, "https://files.example/") + link(2024, 4);
  const links = lcaLinks(page);
  assert.deepEqual(links.filter((l) => l.year === 2026).map((l) => l.url), ["https://www.dol.gov/media/LCA_Disclosure_Data_FY2026_Q1.xlsx"]);
  assert.equal(links.find((l) => l.year === 2025)?.url, "https://www.dol.gov/sites/files/LCA_Disclosure_Data_FY2025_Q1.xlsx");
  assert.deepEqual(recentLca(links).map((l) => `${l.year}-${l.quarter}`), ["2025-1", "2025-2", "2025-3", "2025-4", "2026-1"], "the year before fills in until the newest is complete");
  assert.deepEqual(recentLca(links.filter((l) => l.year < 2026)).length, 4);
  assert.deepEqual(recentLca([]), []);
  const loaded = { 2025: [1, 2, 3, 4], 2026: [1, 2, 3, 4] };
  assert.equal(newerQuarterLikely(loaded, Date.UTC(2027, 1, 20)), false);
  assert.equal(newerQuarterLikely(loaded, Date.UTC(2027, 2, 2)), true, "the first quarter ends in December");
  assert.equal(newerQuarterLikely({}, Date.now()), false);
});

test("downloading filings reads every quarter once and keeps no files", async () => {
  const store = new Store(":memory:");
  const asked: string[] = [];
  let quarters = [1, 2];
  setFetcher(async (url) => {
    asked.push(url);
    if (url === LCA_PAGE) return new Response(quarters.map((q) => `<a href="/media/LCA_Disclosure_Data_FY2026_Q${q}.xlsx">q</a>`).join(""));
    return new Response(new Uint8Array(lcaWorkbook([ROWS[url.includes("Q1") ? 0 : 1]!])));
  });
  try {
    const first = await downloadLca(store);
    assert.deepEqual(first?.years, [2026]);
    assert.equal(store.lcaGroups("Acme Robotics").reduce((a, g) => a + g.n, 0), 2);
    assert.equal(asked.length, 3);
    assert.equal(await downloadLca(store), undefined, "nothing newer");
    assert.equal(asked.length, 4, "only the page is read again");
    quarters = [1, 2, 3];
    await downloadLca(store);
    assert.equal(asked.length, 8, "a year is replaced whole");
    assert.deepEqual(store.lcaQuarters(), { 2026: [1, 2, 3] });
    setFetcher(async () => new Response("<p>moved</p>"));
    await assert.rejects(downloadLca(store), /links no LCA disclosure files/);
    assert.ok(store.lcaLoaded());
  } finally {
    setFetcher(null);
    store.close();
  }
});

test("filings speak for employers the H-1B files do not know", () => {
  const silent = record({ descriptionText: "Python." });
  const visa = (r: ReturnType<typeof scoreJob>) => r.parts.find((p) => p.key === "visa")!;
  const f = { name: "ACME INC", year: 2026, n: 21, hires: 12 };
  const young = scoreJob(silent, PROFILE, Date.now(), null, undefined, undefined, f);
  assert.equal(visa(young).points, 4);
  assert.equal(visa(young).detail, "Not stated; employer made 21 visa filings in FY2026, 12 to hire someone new (ACME INC)");
  assert.ok(!young.flags.includes(NO_RECORD_FLAG));
  assert.equal(visa(scoreJob(silent, PROFILE, Date.now(), null, undefined, undefined, { ...f, hires: 0 })).points, 2);
  const both = scoreJob(silent, PROFILE, Date.now(), { name: "ACME", state: null, years: [{ year: 2023, initial: 2, continuing: 1, denials: 0 }] }, undefined, undefined, f);
  assert.equal(visa(both).points, 4, "the stronger of the two");
  assert.match(visa(both).detail, /21 visa filings.*; employer had 2 new and 1 continuing/);
  const none = scoreJob(silent, PROFILE, Date.now(), null, undefined, undefined, null);
  assert.ok(none.flags.includes(NO_RECORD_FLAG));
  const reasons = fitReasons({ ...silent, score: none }, { needsSponsorship: true, most: 9 }).map((r) => r.text);
  assert.equal(reasons.filter((r) => /record|found under this name/.test(r)).length, 1, "said once");
  assert.equal(filingText({ n: 1, hires: 0, year: 2026 }), "1 visa filing in FY2026, none to hire someone new");
  assert.ok(placesStaff({ n: 10, placed: 6 }) && !placesStaff({ n: 10, placed: 5 }) && !placesStaff({ n: 2, placed: 2 }));
});

test("a posting's age is said when it matters, and one up for over half a year loses points", () => {
  const now = Date.parse("2026-06-15T00:00:00.000Z");
  const at = (days: number) => {
    const r = record({ descriptionText: "Python.", postedAt: new Date(now - days * 86_400_000).toISOString() });
    const score = scoreJob(r, PROFILE, now);
    return { score, said: fitReasons({ ...r, score }, { needsSponsorship: false, most: 9 }).find((x) => x.text.startsWith("Posted")) };
  };
  assert.equal(at(1).said?.ok, true);
  assert.equal(at(12).said, undefined);
  assert.equal(at(25).said, undefined);
  assert.equal(at(60).said?.ok, false);
  assert.match(at(200).said!.text, /often no longer being filled/);
  assert.equal(at(60).score.total - at(200).score.total, 6);
});

test("applying where nothing shows they sponsor comes with a word first", () => {
  const r = record({ descriptionText: "Python." });
  const bare = { ...r, score: scoreJob(r, PROFILE, Date.now(), undefined, undefined, undefined, null) };
  const says = (o: Parameters<typeof preApplyChecks>[1]) => preApplyChecks(bare, o).some((c) => c.level === "warn" && /no visa filings or approvals were found/.test(c.text));
  assert.ok(says({ needsSponsorship: true }));
  assert.ok(!says({ needsSponsorship: false }));
  assert.ok(!says({ needsSponsorship: true, promised: true }), "they said they sponsor");
});

test("one visa label a job: the posting's words, else the US record, and none for a job abroad", () => {
  const f = { name: "ACME INC", year: 2026, n: 21, hires: 12 };
  const label = (job: Parameters<typeof record>[0], filings: typeof f | null | undefined) => {
    const r = record(job);
    return visaBadge({ ...r, score: scoreJob(r, PROFILE, Date.now(), undefined, undefined, undefined, filings) }).value.replace(/<[^>]+>/g, " ").trim();
  };
  const silent = { descriptionText: "Python." };
  assert.equal(label(silent, f), "Visa filings for 12 new hires");
  assert.equal(label(silent, null), "No H-1B record");
  assert.equal(label(silent, undefined), "Visa not stated", "no government file loaded");
  assert.match(label({ descriptionText: "We cannot sponsor visas." }, f), /^No sponsorship\s+Visa filings/);
  for (const filings of [f, null]) assert.equal(label({ ...silent, locationText: "Bengaluru, India" }, filings), "Visa not stated");
});

test("a brand is found under its legal name, and one with a namesake is not mistaken for it", () => {
  const store = filed([["Eleven Labs Inc", "Engineer", "NY", 8, 5], ["Harvey", "Consultant", "TX", 3, 3], ["Together Computer Inc", "Engineer", "CA", 4, 4], ["Google LLC", "Engineer", "CA", 9, 9], ["1X Technologies Inc", "Engineer", "CA", 6, 4], ["Mellis Inc", "Engineer", "CA", 2, 2], ["Pika International Inc", "Engineer", "TX", 5, 1]]);
  assert.equal(store.filingHistory("1X")?.name, "1X Technologies Inc", "a two-letter brand on the list is looked up");
  assert.deepEqual([store.filingHistory("ElevenLabs")?.name, store.filingHistory("ElevenLabs")?.match], ["Eleven Labs Inc", "legal"]);
  assert.equal(store.filingHistory("Together AI")?.years[0]?.n, 4);
  assert.equal(store.filingHistory("Google DeepMind")?.name, "Google LLC");
  assert.equal(store.filingHistory("Harvey"), null, "the namesake is another business");
  assert.equal(store.filingHistory("Pika")?.name, "Mellis Inc", "not the bigger business whose name starts the same");
  assert.equal(store.filingHistory("Harvey", { Harvey: "Google LLC" })?.match, "alias", "the user's own name wins");
  store.close();
});

test("a one-word brand is found under the same name written as two words, unless it is short", () => {
  const store = filed([["Quill Works Inc", "Engineer", "NY", 6, 2], ["H and Co LLP", "Engineer", "NY", 3, 1]]);
  assert.deepEqual([store.filingHistory("QuillWorks")?.name, store.filingHistory("QuillWorks")?.match], ["Quill Works Inc", "prefix"]);
  assert.equal(store.filingHistory("Quill")?.name, undefined);
  assert.equal(store.filingHistory("Hand"), null);
  store.close();
});

test("an unmatched company is offered longer and differently spaced names", () => {
  const store = filed([["Globex Insights Inc", "Engineer", "CA", 14, 9], ["Globex Foods", "Buyer", "OH", 2, 0], ["Initech", "Engineer", "CA", 3, 0], ["Quill Works Inc", "Engineer", "NY", 6, 2]]);
  assert.equal(store.filingHistory("Globex"), null);
  assert.deepEqual(store.similarEmployers("Globex").map((e) => [e.name, e.filings, e.state]), [["Globex Insights Inc", 14, "CA"], ["Globex Foods", 2, "OH"]]);
  assert.deepEqual(store.similarEmployers("QuillWorks").map((e) => e.name), ["Quill Works Inc"]);
  assert.deepEqual(store.similarEmployers("Nobody Here"), []);
  const alias = store.similarEmployers("Globex")[0]!.alias;
  assert.equal(store.filingHistory("Globex", { Globex: alias })?.years[0]?.hires, 9);
  const ctx = { csrf: "t" } as unknown as PageContext;
  const rec = { history: null, filings: null, similar: store.similarEmployers("Globex"), alias: undefined };
  const text = (x: ReturnType<typeof sponsorSection>) => (typeof x === "string" ? x : x.value);
  const shown = text(sponsorSection(ctx, 7, rec));
  assert.match(shown, /No visa filings or H-1B approvals found under this name[\s\S]*Globex Insights Inc[\s\S]*CA · 14 filings[\s\S]*value="Globex Insights Inc"[\s\S]*This is them/);
  assert.doesNotMatch(text(sponsorSection(ctx, null, rec)), /<form/, "a company page has no job to save it on");
  assert.match(text(sponsorSection(ctx, 7, { ...rec, similar: [], filings: undefined })), /new to sponsoring[\s\S]*Load visa filings/);
  store.close();
});

test("employers sponsoring the user's titles are listed, staffing firms last", () => {
  const store = filed([
    ["Globex", "Senior Machine Learning Engineer", "CA", 5, 3],
    ["Initech", "Machine Learning Engineer", "TX", 40, 40, 39],
    ["Quillwork", "Machine Learning Engineer II", "NY", 9, 0],
    ["Acme Foods", "Buyer", "OH", 9, 9],
  ]);
  assert.deepEqual(store.topFilers(["Machine Learning Engineer"]).map((f) => [f.name, f.hires]), [["Globex", 3], ["Initech", 40]]);
  assert.deepEqual(store.topFilers([]), []);
  assert.deepEqual(store.topFilers(["Machine Learning Engineer"], 1).map((f) => f.name), ["Globex"]);
  assert.deepEqual(store.topFilers(["Senior Buyer", "Fashion Buyer"]).map((f) => f.name), [], "other titles are counted anew");
  store.close();
});

test("LcaAggregate counts filings once per employer key", () => {
  const a = new LcaAggregate();
  a.add({ employer: "X", keys: ["x", "x labs"], title: "Engineer", soc: "", city: "", state: "CA", wage: 100000, pw: null, level: "", visa: "H-1B", year: 2026 });
  assert.equal(a.filings, 1);
  assert.equal(a.groups.size, 2);
});

test("notifications carry text as data, never as script", () => {
  const notice = matchNotice([
    { title: "ML <Engineer> & 'friends' $(calc)", company: "Acme", score: { total: 82, parts: [], flags: [], blocked: false } },
    { title: "B", company: "C", score: null },
    { title: "D", company: "E", score: null },
    { title: "F", company: "G", score: null },
  ], "http://127.0.0.1:4517/")!;
  assert.equal(notice.title, "4 new job matches");
  assert.match(notice.body, /\+1 more$/);
  assert.equal(matchNotice([]), undefined);

  const win = notifyCommand(notice, "win32")!;
  assert.equal(win.command, "powershell.exe");
  const script = Buffer.from(win.args.at(-1)!, "base64").toString("utf16le");
  assert.ok(!script.includes("calc") && !script.includes("Acme"), "titles stay out of the script");
  assert.match(script, /SecurityElement\]::Escape/);
  assert.match(win.env.JAP_NOTIFY_BODY!, /\$\(calc\)/);
  assert.equal(win.env.JAP_NOTIFY_URL, "http://127.0.0.1:4517/");
  assert.equal(notifyCommand({ ...notice, url: "https://evil.example/" }, "win32")!.env.JAP_NOTIFY_URL, "", "only the local app opens on click");

  const mac = notifyCommand(notice, "darwin")!;
  assert.equal(mac.args.at(-2), notice.title);
  assert.ok(!mac.args[1]!.includes("Acme"));
  const linux = notifyCommand(notice, "linux")!;
  assert.deepEqual(linux.args.slice(0, 2), ["--app-name=Job Autopilot", "--"]);
  assert.equal(notifyCommand(notice, "aix"), undefined);
});
