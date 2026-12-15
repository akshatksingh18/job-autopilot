import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync, crc32 } from "node:zlib";
import { xlsxRows, parseRow, columnIndex, decodeXml } from "../src/sources/xlsx.ts";
import { annualWage, fiscalYearOf, LcaAggregate, lcaRows, similarTitle, titleCore, usState } from "../src/sources/lca.ts";
import { payBenchmark, type LcaGroup } from "../src/core/pay.ts";
import { importLcaFiles, pickLcaFiles } from "../src/employers.ts";
import { matchNotice, notifyCommand } from "../src/notify.ts";
import { Store } from "../src/db/store.ts";
import { PROFILE, raw, record } from "./helpers.ts";

/** A minimal zip (deflate, or stored when `store` is set) holding the given parts. */
function zip(files: Record<string, string>, store = false): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const body = store ? data : deflateRawSync(data);
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(store ? 0 : 8, 10);
    cd.writeUInt32LE(crc32(data), 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

const HEADER = ["CASE_NUMBER", "CASE_STATUS", "DECISION_DATE", "VISA_CLASS", "JOB_TITLE", "SOC_CODE", "FULL_TIME_POSITION", "EMPLOYER_NAME", "TRADE_NAME_DBA", "WORKSITE_CITY", "WORKSITE_STATE", "WAGE_RATE_OF_PAY_FROM", "WAGE_UNIT_OF_PAY", "PREVAILING_WAGE", "PW_UNIT_OF_PAY", "PW_WAGE_LEVEL"];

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
  ["I-1", "Certified", 46000, "H-1B", "Machine Learning Engineer II", "15-2051", "Y", "ACME ROBOTICS INC", "", "New York", "NY", 150000, "Year", 120000, "Year", "II"],
  ["I-2", "Certified", 46000, "H-1B", "Senior Machine Learning Engineer", "15-2051", "Y", "Acme Robotics, Inc.", "", "New York", "NY", 170000, "Year", 140000, "Year", "III"],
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
    writeFileSync(q1, lcaWorkbook(ROWS.slice(0, 1)));
    writeFileSync(q2, lcaWorkbook([...ROWS, ROWS[0]!.map((v, i) => (i === 11 ? 160000 : v))]));
    assert.deepEqual(pickLcaFiles([q1, q2]), { read: [q2], skipped: [q1] });

    const res = await importLcaFiles(store, [q1, q2]);
    assert.deepEqual(res.years, [2025, 2026]);
    assert.equal(res.files.find((f) => f.file.endsWith("Q1.xlsx"))?.skipped !== undefined, true);
    assert.equal(res.files.find((f) => f.file.endsWith("Q2.xlsx"))?.filings, 6);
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

    // Re-importing a year replaces it rather than adding to it.
    const again = await importLcaFiles(store, [q2]);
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
