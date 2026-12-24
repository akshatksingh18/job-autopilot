// Synthetic test data only; employer names and counts are invented.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { downloadH1b } from "../src/employers.ts";
import { decodeText, employerKey, employerKeys, initialSpellings, parseDelimited, parseH1bExport, sameBusiness, yearFromFileName } from "../src/sources/h1b.ts";
import { fetchBoard, parseRecruitee, parseSmartRecruitersDetail, parseSmartRecruitersList, parseWorkable, validToken } from "../src/sources/ats.ts";
import { setFetcher } from "../src/sources/http.ts";
import { Store } from "../src/db/store.ts";
import { scoreJob } from "../src/core/score.ts";
import { rejectReason, withDefaults } from "../src/core/search.ts";
import { detailFilter } from "../src/refresh.ts";
import { NOW, PROFILE, raw, record } from "./helpers.ts";

after(() => setFetcher(null));

const FY2023 = `"Fiscal Year",Employer,"Initial Approval","Initial Denial","Continuing Approval","Continuing Denial",NAICS,"Tax ID",State,City,ZIP
2023,"ACME ROBOTICS INC",12,1,30,0,54,1234,NY,NEW YORK,10001
2023,"ACME ROBOTICS INC",3,0,5,1,54,1234,CA,SAN JOSE,95101
2023,"QUILLWORK HOLDINGS LLC DBA QUILL AI",0,0,4,0,51,,WA,SEATTLE,98101
2023,"BIGBANK NA",40,2,100,3,52,,NY,NEW YORK,10002
`;

test("parseDelimited handles quotes, embedded commas, tabs and CRLF", () => {
  assert.deepEqual(parseDelimited('a,"b, c","d ""q"""\r\n1,2,3\r\n'), [["a", "b, c", 'd "q"'], ["1", "2", "3"]]);
  assert.deepEqual(parseDelimited("x\ty\n1\t2"), [["x", "y"], ["1", "2"]]);
});

test("parseH1bExport reads the FY2023 file layout", () => {
  const rows = parseH1bExport(FY2023);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], { year: 2023, employer: "ACME ROBOTICS INC", initial: 12, continuing: 30, transfers: null, denials: 1, naics: "54", state: "NY", city: "NEW YORK" });
});

test("parseH1bExport reads a UTF-16 tab export with renamed columns and a title row", () => {
  const text = "H-1B Employer Data Hub\nEmployer (Petitioner) Name\tNew Employment Approval\tContinuation Approval\tChange of Employer Approval\tNew Employment Denial\tIndustry (NAICS) Code\tPetitioner State\n" +
    "Acme Robotics Inc\t1,204\t10\t5\t2\t54 - Professional\tNY\n";
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  const rows = parseH1bExport(decodeText(le), 2025);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.year, 2025);
  assert.equal(rows[0]?.initial, 1204);
  assert.equal(rows[0]?.continuing, 15);
  assert.equal(rows[0]?.transfers, 5);
  assert.equal(rows[0]?.denials, 2);
  assert.throws(() => parseH1bExport("Name,Count\nx,1"), /employer and approval/);
  assert.throws(() => parseH1bExport("Employer,Initial Approval\nx,1"), /fiscal year/);
});

test("employer keys drop suffixes and split DBA names", () => {
  assert.equal(employerKey("Acme Robotics, Inc."), "acme robotics");
  assert.equal(employerKey("ACME ROBOTICS INC"), "acme robotics");
  assert.deepEqual(employerKeys("QUILLWORK HOLDINGS LLC DBA QUILL AI"), ["quillwork holdings", "quill ai"]);
  assert.equal(yearFromFileName("h1b_datahubexport-2022.csv"), 2022);
  assert.equal(yearFromFileName("export.csv"), undefined);
  assert.ok(sameBusiness("quillwork", "quillwork holdings"));
  assert.ok(sameBusiness("acme", "acme robotics") === false);
});

test("store imports H-1B data, aggregates sites and matches company names", () => {
  const st = new Store(":memory:");
  assert.equal(st.h1bLoaded(), false);
  const res = st.importH1b(parseH1bExport(FY2023));
  assert.deepEqual(res.years, [2023]);
  const acme = st.sponsorHistory("Acme Robotics");
  assert.equal(acme?.name, "ACME ROBOTICS INC");
  assert.equal(acme?.state, "NY");
  assert.deepEqual(acme?.years, [{ year: 2023, initial: 15, continuing: 35, transfers: null, denials: 2 }]);
  // Prefix match ("Quillwork" -> "quillwork holdings") and DBA name.
  assert.equal(st.sponsorHistory("Quillwork")?.years[0]?.continuing, 4);
  assert.equal(st.sponsorHistory("Quill AI")?.years[0]?.continuing, 4);
  assert.equal(st.sponsorHistory("Nobody Here"), null);
  assert.equal(st.sponsorHistory("Initech", { Initech: "Acme Robotics Inc" })?.name, "ACME ROBOTICS INC");
  // Re-importing a year replaces it.
  st.importH1b(parseH1bExport(FY2023));
  assert.equal(st.sponsorHistory("Acme Robotics")?.years[0]?.initial, 15);
  assert.deepEqual(st.topSponsors({ naicsPrefixes: ["51", "54"] }).map((l) => l.key), ["acme robotics", "quillwork holdings", "quill ai"]);
  // "Quillwork Holdings DBA Quill AI" is one employer.
  assert.deepEqual(st.h1bYears(), [{ year: 2023, employers: 3, initial: 55, full: false }]);
  st.close();
});

/** The hub's own CSV: one row per count, twelve to an employer line. */
const hub = (year: number, lines: [name: string, state: string, counts: Record<string, string>][]): string => {
  const kinds = ["New Employment", "Continuation", "Change with Same Employer", "New Concurrent", "Change of Employer", "Amended"].flatMap((k) => [`${k} Approval`, `${k} Denial`]);
  const cell = (v: string) => (/[,"]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return ["Employer (Petitioner) Name,Fiscal Year   ,Industry (NAICS) Code,Measure Names,Petitioner City,Petitioner State,Petitioner Zip Code,Tax ID,Line by line,Measure Values"]
    .concat(lines.flatMap(([name, state, counts], i) => kinds.map((k) => [name, String(year), "54 - Professional, Scientific, and Technical Services", k, "TOWN", state, "10001", "1234", String(i + 1), counts[k] ?? "0"].map(cell).join(","))))
    .join("\r\n");
};

test("parseH1bExport reads the hub's one-row-per-count CSV", () => {
  const rows = parseH1bExport(hub(2026, [
    ["GLOBEX, INC.", "NY", { "New Employment Approval": "1,508", "Continuation Approval": "7", "Change of Employer Approval": "20", "Amended Approval": "3", "New Employment Denial": "2", "Amended Denial": "1" }],
    ["GLOBEX, INC.", "NY", { "New Employment Approval": "4" }],
    ["", "TX", { "New Employment Approval": "9" }],
  ]));
  assert.deepEqual(rows, [
    { year: 2026, employer: "GLOBEX, INC.", initial: 1508, continuing: 30, transfers: 20, denials: 3, naics: "54 - Professional, Scientific, and Technical Services", state: "NY", city: "TOWN" },
    { year: 2026, employer: "GLOBEX, INC.", initial: 4, continuing: 0, transfers: 0, denials: 0, naics: "54 - Professional, Scientific, and Technical Services", state: "NY", city: "TOWN" },
  ]);
  assert.throws(() => parseH1bExport(hub(2026, [["GLOBEX", "NY", {}]])), /no approvals/);
});

test("a sponsor keeps its history when the files spell or name it differently", () => {
  const st = new Store(":memory:");
  const one = { "New Employment Approval": "1" };
  st.importH1b(parseH1bExport(FY2023.replace("BIGBANK NA", "SMITH & SONS LLP").replaceAll("ACME ROBOTICS INC", "INITECH LLC")));
  st.importH1b(parseH1bExport(hub(2026, [
    ["SMITH AND SONS LLP", "NY", { "New Employment Approval": "5", "Change of Employer Approval": "2" }],
    ["INITECH OPCO LLC", "NY", { "New Employment Approval": "9" }],
    ["INITECH HEALTH INC", "NY", { "New Employment Approval": "90" }],
    ["QUILLWORK HOLDINGS LLC", "WA", one],
    ["QUILLWORK LABS INC", "TX", { "New Employment Approval": "3" }],
  ])));
  const years = (c: string) => st.sponsorHistory(c)?.years.map((y) => [y.year, y.initial]);
  assert.deepEqual(years("Smith & Sons"), [[2026, 5], [2023, 40]]);
  assert.deepEqual(years("Smith and Sons"), [[2026, 5], [2023, 40]]);
  assert.equal(st.sponsorHistory("Smith & Sons")?.years[0]?.transfers, 2);
  // Renamed with a corporate word: carried on. "Initech Health" is someone else.
  assert.deepEqual(years("Initech"), [[2026, 9], [2023, 15]]);
  assert.equal(st.sponsorHistory("Initech")?.match, "prefix");
  // A trade name dropped in the next year still leads to its owner, and one record under both names counts once.
  assert.deepEqual(years("Quill AI"), [[2026, 1], [2023, 0]]);
  assert.equal(st.sponsorHistory("Quill AI")?.years[1]?.continuing, 4);
  assert.equal(st.sponsorHistory("Quill AI")?.latest, 2026);
  st.close();
});

test("the download loads the newest year and fills the three before it once", async () => {
  const st = new Store(":memory:");
  st.importH1b(parseH1bExport(FY2023));
  const asked: string[] = [];
  let wrong = false;
  setFetcher(async (url) => {
    const year = new URL(url).searchParams.get("Fiscal Year   ");
    asked.push(year ?? "newest");
    return new Response(hub(wrong && year ? 2026 : Number(year ?? 2026), [["ACME ROBOTICS INC", "NY", { "New Employment Approval": "6" }]]));
  });
  const first = await downloadH1b(st);
  assert.deepEqual(asked, ["newest", "2025", "2024", "2023"]);
  assert.deepEqual(first.years, [2023, 2024, 2025, 2026]);
  // The part-year FY2023 file is replaced.
  assert.deepEqual(st.h1bYears().map((y) => [y.year, y.initial, y.full]), [[2026, 6, true], [2025, 6, true], [2024, 6, true], [2023, 6, true]]);
  asked.length = 0;
  await downloadH1b(st);
  assert.deepEqual(asked, ["newest"]);
  wrong = true;
  const bad = await downloadH1b(st, [2025]);
  assert.match(bad.files[0]?.error ?? "", /sent FY2026 when asked for FY2025/);
  assert.equal(st.h1bYears().length, 4);
  setFetcher(null);
  st.close();
});

test("H-1B rows stored before keys left out AND are kept and merged", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-h1b-"));
  try {
    const file = join(dir, "jobs.db");
    new Store(file).close();
    const db = new DatabaseSync(file);
    db.exec(`drop table h1b; drop table practice; drop table referral_offers;
      create table h1b (employer_key text not null, year integer not null, name text not null, initial integer not null, continuing integer not null,
        denials integer not null, naics text, state text, city text, primary key (employer_key, year));
      insert into h1b values ('smith and sons', 2022, 'SMITH AND SONS LLP', 1, 2, 0, null, 'NJ', null), ('smith sons', 2022, 'SMITH & SONS LLP', 10, 20, 1, null, 'NY', null);
      pragma user_version = 25`);
    db.close();
    const st = new Store(file);
    const h = st.sponsorHistory("Smith & Sons");
    assert.deepEqual([h?.name, h?.state, h?.years], ["SMITH & SONS LLP", "NY", [{ year: 2022, initial: 11, continuing: 22, transfers: null, denials: 1 }]]);
    st.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("approvals from long ago are not counted as recent", () => {
  const silent = record({ descriptionText: "Python." });
  const r = scoreJob(silent, PROFILE, NOW, { name: "ACME", state: "NY", latest: 2026, years: [{ year: 2021, initial: 15, continuing: 0, denials: 0 }] });
  const visa = r.parts.find((p) => p.key === "visa");
  assert.equal(visa?.points, 1);
  assert.match(visa?.detail ?? "", /last had H-1B approvals in FY2021/);
});

test("sponsor history fills the work-authorisation score when the posting is silent", () => {
  const silent = record({ descriptionText: "Python, PyTorch, k8s." });
  const base = scoreJob(silent, PROFILE, NOW);
  const strong = scoreJob(silent, PROFILE, NOW, { name: "ACME", state: "NY", years: [{ year: 2023, initial: 15, continuing: 35, denials: 0 }] });
  const none = scoreJob(silent, PROFILE, NOW, null);
  const visa = (r: typeof base) => r.parts.find((p) => p.key === "visa")?.points ?? -1;
  assert.equal(visa(strong), 4);
  assert.match(strong.parts.find((p) => p.key === "visa")?.detail ?? "", /15 new/);
  assert.equal(strong.sponsor?.initial, 15);
  assert.ok(visa(none) < visa(base));
  assert.ok(none.flags.includes("No H-1B record found"));
  // An explicit "no sponsorship" in the posting still wins.
  const blocked = scoreJob(record({ descriptionText: "We are unable to sponsor visas." }), PROFILE, NOW, { name: "ACME", state: null, years: [{ year: 2023, initial: 50, continuing: 0, denials: 0 }] });
  assert.equal(blocked.blocked, true);
});

test("the sponsor-evidence filter keeps postings that sponsor or employers with new approvals", () => {
  const spec = withDefaults({ sponsorEvidence: true, hideBlocked: false });
  const silent = record({ descriptionText: "Python." });
  assert.equal(rejectReason(silent, spec, NOW), "no sponsor evidence");
  const says = record({ descriptionText: "We sponsor H-1B visas." });
  assert.equal(rejectReason(says, spec, NOW), undefined);
  const withHistory = { ...silent, score: scoreJob(silent, PROFILE, NOW, { name: "A", state: null, years: [{ year: 2023, initial: 2, continuing: 0, denials: 0 }] }) };
  assert.equal(rejectReason(withHistory, spec, NOW), undefined);
});

test("upserts keep a stored description when a paged source sends none and report new ids", () => {
  const st = new Store(":memory:");
  const first = st.upsertListing({ listingKey: "smartrecruiters:acme", complete: true, jobs: [raw({ source: "smartrecruiters", externalId: "9" })] });
  assert.equal(first.addedIds.length, 1);
  assert.deepEqual([...st.describedIds("smartrecruiters:acme")], ["9"]);
  const second = st.upsertListing({ listingKey: "smartrecruiters:acme", complete: true, jobs: [raw({ source: "smartrecruiters", externalId: "9", descriptionText: "" })] });
  assert.equal(second.updated, 0);
  assert.equal(second.addedIds.length, 0);
  assert.match(st.listJobs({}).at(0)?.description ?? "", /PyTorch/);
  st.close();
});

test("SmartRecruiters list and detail parsers", () => {
  const board = { ats: "smartrecruiters" as const, token: "AcmeCo" };
  const [j] = parseSmartRecruitersList(
    {
      totalFound: 1,
      content: [
        {
          id: "744000",
          name: "Data Scientist ",
          releasedDate: "2026-06-01T10:00:00.000Z",
          company: { identifier: "AcmeCo", name: "Acme Co" },
          location: { city: "Austin", region: "TX", country: "us", remote: false, hybrid: true, fullLocation: "Austin, TX, United States" },
          department: { label: "Data" },
          typeOfEmployment: { label: "Full-time" },
          experienceLevel: { label: "Mid-Senior Level" },
        },
      ],
    },
    board,
  );
  assert.ok(j);
  assert.equal(j.company, "Acme Co");
  assert.equal(j.workplace, "hybrid");
  assert.equal(j.url, "https://jobs.smartrecruiters.com/AcmeCo/744000");
  assert.equal(j.locationText, "Austin, TX, United States");
  const d = parseSmartRecruitersDetail({
    postingUrl: "https://jobs.smartrecruiters.com/AcmeCo/744000-data-scientist",
    applyUrl: "https://jobs.smartrecruiters.com/AcmeCo/744000-data-scientist?oga=true",
    jobAd: { sections: { companyDescription: { title: "About", text: "<p>We build.</p>" }, jobDescription: { title: "Role", text: "<p>Use <b>SQL</b></p>" } } },
  });
  assert.equal(d.text, "Role\nUse SQL\n\nAbout\nWe build.");
  assert.match(d.applyUrl ?? "", /oga=true/);
});

test("SmartRecruiters fetch pages, skips known jobs and only details wanted ones", async () => {
  const urls: string[] = [];
  setFetcher(async (url) => {
    urls.push(url);
    if (url.includes("?limit=")) {
      const offset = Number(new URL(url).searchParams.get("offset"));
      const content = Array.from({ length: offset === 0 ? 100 : 2 }, (_, i) => ({ id: String(offset + i), name: i === 0 ? "ML Engineer" : "Accountant", location: {} }));
      return Response.json({ totalFound: 102, content });
    }
    return Response.json({ jobAd: { sections: { jobDescription: { title: "Role", text: "Python" } } } });
  });
  const res = await fetchBoard({ ats: "smartrecruiters", token: "acme" }, {}, { known: new Set(["0"]), wantDetail: (j) => j.title.includes("ML") });
  assert.equal(res.jobs.length, 102);
  assert.equal(res.complete, true);
  const details = urls.filter((u) => !u.includes("?limit="));
  assert.deepEqual(details, ["https://api.smartrecruiters.com/v1/companies/acme/postings/100"]);
  assert.equal(res.jobs.find((j) => j.externalId === "100")?.descriptionText, "Role\nPython");
});

test("Recruitee and Workable parsers", () => {
  const [r] = parseRecruitee(
    {
      offers: [
        {
          id: 77,
          status: "published",
          title: "Backend Engineer",
          careers_url: "https://acme.recruitee.com/o/backend-engineer",
          careers_apply_url: "https://acme.recruitee.com/o/backend-engineer/c/new",
          location: "Berlin, Germany",
          remote: false,
          hybrid: true,
          description: "<p>Go and Postgres</p>",
          requirements: "<ul><li>3 years</li></ul>",
          published_at: "2026-06-01 09:00:00 UTC",
          salary: { min: "60000", max: "80000", period: "year", currency: "EUR" },
          company_name: "Acme GmbH",
        },
        { id: 78, status: "draft", title: "Hidden", careers_url: "https://x" },
      ],
    },
    { ats: "recruitee", token: "acme" },
  );
  assert.ok(r);
  assert.equal(r.workplace, "hybrid");
  assert.equal(r.postedAt, "2026-06-01T09:00:00.000Z");
  assert.deepEqual(r.salary, { min: 60000, max: 80000, currency: "EUR", interval: "year", origin: "structured" });
  assert.match(r.descriptionText, /Go and Postgres\n\n- 3 years/);

  const [w] = parseWorkable(
    {
      name: "Acme Inc",
      jobs: [
        {
          title: "Data Analyst",
          shortcode: "AB12CD",
          url: "https://apply.workable.com/j/AB12CD",
          application_url: "https://apply.workable.com/j/AB12CD/apply",
          telecommuting: true,
          published_on: "2026-06-02",
          city: "Denver",
          state: "Colorado",
          country: "United States",
          locations: [{ city: "Denver", region: "Colorado", country: "United States", hidden: false }],
          description: "<p>SQL</p>",
        },
      ],
    },
    { ats: "workable", token: "acme" },
  );
  assert.ok(w);
  assert.equal(w.company, "Acme Inc");
  assert.equal(w.workplace, "remote");
  assert.equal(w.locationText, "Denver, Colorado, United States");
  assert.equal(w.descriptionText, "SQL");
  assert.equal(validToken("recruitee", "Acme_Co"), false);
  assert.equal(validToken("workable", "acme-co"), true);
});

test("detailFilter keeps target titles in allowed countries", () => {
  const f = detailFilter(PROFILE);
  assert.equal(f(raw({ title: "Senior Machine Learning Engineer" })), true);
  assert.equal(f(raw({ title: "Account Executive" })), false);
  assert.equal(f(raw({ title: "Data Scientist", locationText: "London, United Kingdom" })), false);
  assert.equal(f(raw({ title: "Data Scientist", locationText: "London, United Kingdom", workplace: "remote" })), true);
});

test("a prefix match adds only corporate words, so a busier namesake is not matched", () => {
  const st = new Store(":memory:");
  st.importH1b(parseH1bExport(`"Fiscal Year",Employer,"Initial Approval","Initial Denial","Continuing Approval","Continuing Denial",NAICS,"Tax ID",State,City,ZIP
2023,"GLOBEX HEALTH INC",9,0,9,0,62,,MA,BOSTON,02110
2023,"GLOBEX LABS INC",1,0,2,0,54,,CA,PALO ALTO,94301
2023,"INITECH STAFFING LLC",30,0,30,0,56,,TX,AUSTIN,73301
`));
  assert.equal(st.sponsorHistory("Globex")?.name, "GLOBEX LABS INC");
  assert.equal(st.sponsorHistory("Initech"), null, "Initech Staffing is another business");
  st.close();
});

test("a name written with initials is the same employer as the joined spelling", () => {
  assert.deepEqual(initialSpellings("quill depot u s a"), ["quill depot u s a", "quill depot usa"]);
  assert.deepEqual(initialSpellings("quill depot usa"), ["quill depot usa", "quill depot u s a"]);
  assert.deepEqual(initialSpellings("a b acme"), ["a b acme", "ab acme"]);
  assert.deepEqual(initialSpellings("acme"), ["acme"]);
  const st = new Store(":memory:");
  st.importH1b(parseH1bExport(FY2023.replace("BIGBANK NA", "QUILL DEPOT U.S.A., INC.")));
  st.importH1b(parseH1bExport(hub(2026, [["QUILL DEPOT USA INC", "NY", { "New Employment Approval": "8" }]])));
  for (const name of ["Quill Depot U.S.A., Inc.", "Quill Depot USA"]) {
    const h = st.sponsorHistory(name);
    assert.deepEqual(h?.years.map((y) => [y.year, y.initial]), [[2026, 8], [2023, 40]], name);
    assert.equal(h?.match, "exact");
  }
  st.close();
});

test("figures over a whole file are kept, and counted again after a load", () => {
  const st = new Store(":memory:");
  assert.deepEqual(st.h1bYears(), []);
  st.importH1b(parseH1bExport(FY2023));
  assert.equal(st.h1bYears().length, 1);
  assert.match(st.meta("count_h1b") ?? "", /"year":2023/);
  st.importH1b(parseH1bExport(hub(2026, [["ACME ROBOTICS INC", "NY", { "New Employment Approval": "1" }]])));
  assert.deepEqual(st.h1bYears().map((y) => y.year), [2026, 2023]);
  st.close();
});
