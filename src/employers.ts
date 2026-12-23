// Loading employer data into the store: USCIS H-1B counts (from USCIS directly or data/h1b/), DOL LCA
// wage filings (from dol.gov, or workbooks the user saves to data/lca/), the UK register of licensed sponsors and
// the employment permits Ireland issued by employer.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { paths } from "./config.ts";
import type { Store } from "./db/store.ts";
import { decodeText, delimitedRows, H1B_DIRECT_YEARS, H1bReader, h1bHubUrl, h1bUrl, parseH1bExport, yearFromFileName, type H1bRow } from "./sources/h1b.ts";
import { fetchBytes, fetchJson, fetchText, HttpError, type HttpOptions } from "./sources/http.ts";
import { iePermitsFile, iePermitsPage, parseIePermits } from "./sources/iepermits.ts";
import { fiscalYearFromFileName, LCA_PAGE, LcaAggregate, lcaLinks, lcaRows, quarterFromFileName, recentLca } from "./sources/lca.ts";
import { parseUkRegister, UK_REGISTER_LOOKUP, ukRegisterFile } from "./sources/uksponsors.ts";
import { xlsxRows } from "./sources/xlsx.ts";

export interface H1bImportResult {
  files: { file: string; rows: number; error?: string | undefined }[];
  years: number[];
  employers: number;
}

export function listH1bFiles(dir = paths.h1bDir()): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(csv|tsv|txt)$/i.test(f))
    .sort()
    .map((f) => join(dir, f));
}

/** Parses every file and loads the rows; a file that fails is reported and skipped. */
export function importH1bFiles(store: Store, files: string[]): H1bImportResult {
  const rows: H1bRow[] = [];
  const report: H1bImportResult["files"] = [];
  for (const file of files) {
    try {
      const parsed = parseH1bExport(decodeText(readFileSync(file)), yearFromFileName(basename(file)));
      rows.push(...parsed);
      report.push({ file: basename(file), rows: parsed.length });
    } catch (err) {
      report.push({ file: basename(file), rows: 0, error: (err as Error).message });
    }
  }
  const loaded = rows.length ? store.importH1b(rows) : { years: [], employers: 0 };
  return { files: report, ...loaded };
}

/** How many of the hub's fiscal years to have. */
const H1B_YEARS = 4;

/** One year of the hub's CSV (about 100 MB), read as it is and not kept. Without a year, the newest. */
async function hubYear(store: Store, year: number | undefined, http: HttpOptions): Promise<{ year: number; rows: number; employers: number }> {
  const bytes = await fetchBytes(h1bHubUrl(year), { ...http, timeoutMs: Math.max(http.timeoutMs ?? 0, 60_000), totalMs: 10 * 60_000 });
  const reader = new H1bReader();
  let n = 0;
  for (const row of delimitedRows(decodeText(bytes))) {
    reader.add(row);
    // Pages are still answered while the file is read.
    if (++n % 10_000 === 0) await new Promise((r) => setImmediate(r));
  }
  const rows = reader.rows();
  const got = [...new Set(rows.map((r) => r.year))];
  if (got.length !== 1 || (year !== undefined && got[0] !== year)) throw new Error(`USCIS sent ${got.length ? `FY${got.join(", FY")}` : "no employers"}${year ? ` when asked for FY${year}` : ""}`);
  return { year: got[0] as number, rows: rows.length, employers: store.importH1b(rows).employers };
}

/**
 * Downloads fiscal years from USCIS and loads each as it arrives. Without a list: the newest year, and
 * those of the three before it that are not fully loaded yet. Small files of years up to FY2022 are kept in
 * data/h1b/ for offline re-imports.
 */
export async function downloadH1b(store: Store, years: number[] = [], http: HttpOptions = {}, log: (line: string) => void = () => {}): Promise<H1bImportResult> {
  const res: H1bImportResult = { files: [], years: [], employers: 0 };
  const load = async (year: number | undefined): Promise<number | undefined> => {
    log(`Downloading ${year ? `FY${year}` : "the newest fiscal year"}…`);
    try {
      let got: { year: number; rows: number; employers: number };
      if (year !== undefined && year <= H1B_DIRECT_YEARS.last) {
        const text = await fetchText(h1bUrl(year), { ...http, timeoutMs: Math.max(http.timeoutMs ?? 0, 120_000) });
        const rows = parseH1bExport(text, year);
        mkdirSync(paths.h1bDir(), { recursive: true });
        writeFileSync(join(paths.h1bDir(), `h1b_datahubexport-${year}.csv`), text);
        got = { year, rows: rows.length, employers: store.importH1b(rows).employers };
      } else got = await hubYear(store, year, http);
      res.files.push({ file: `FY${got.year}`, rows: got.rows });
      res.years.push(got.year);
      res.employers = Math.max(res.employers, got.employers);
      return got.year;
    } catch (err) {
      res.files.push({ file: year ? `FY${year}` : "newest year", rows: 0, error: (err as Error).message });
      return undefined;
    }
  };
  if (years.length) for (const y of years) await load(y);
  else {
    const newest = await load(undefined);
    const full = new Set(store.h1bYears().filter((y) => y.full).map((y) => y.year));
    if (newest) for (let y = newest - 1; y > newest - H1B_YEARS; y--) if (!full.has(y)) await load(y);
  }
  res.years.sort((a, b) => a - b);
  return res;
}

// ---------- UK register of licensed sponsors ----------

/** Two requests to GOV.UK: which file is current, then the file (about 11 MB). Returns the names loaded. */
export async function downloadUkSponsors(store: Store, http: HttpOptions = {}): Promise<number> {
  const file = ukRegisterFile(await fetchJson(UK_REGISTER_LOOKUP, http));
  const entries = parseUkRegister(await fetchText(file, { ...http, timeoutMs: Math.max(http.timeoutMs ?? 0, 120_000) }));
  if (!entries.size) throw new Error("the register file has no employers");
  return store.importUkSponsors(entries);
}

// ---------- Irish employment permits ----------

/**
 * Two requests to the department's site: the year's page, then the workbook it links (about 0.5 MB).
 * Early in a year there is no file yet, so the year before is used.
 */
export async function downloadIePermits(store: Store, http: HttpOptions = {}, year = new Date().getFullYear()): Promise<{ names: number; period: string }> {
  for (const y of [year, year - 1]) {
    const page = await fetchText(iePermitsPage(y), http).catch((err: unknown) => {
      if (err instanceof HttpError && err.status === 404) return "";
      throw err;
    });
    const file = iePermitsFile(page, y);
    if (!file) continue;
    const bytes = await fetchBytes(file, { ...http, timeoutMs: Math.max(http.timeoutMs ?? 0, 60_000) });
    // The workbook reader streams from disk.
    const dir = mkdtempSync(join(tmpdir(), "job-autopilot-"));
    try {
      const path = join(dir, "permits.xlsx");
      writeFileSync(path, bytes);
      const { entries, period } = await parseIePermits(xlsxRows(path), y);
      if (!entries.size) throw new Error("the permits file has no employers");
      return { names: store.importIePermits(entries, period), period };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  throw new Error(`no file of permits by company is linked for ${year} or ${year - 1}; the page may have moved`);
}

// ---------- DOL LCA disclosure files ----------

export interface LcaImportResult {
  files: { file: string; filings: number; error?: string | undefined; skipped?: string | undefined }[];
  years: number[];
  employers: number;
}

export function listLcaFiles(dir = paths.lcaDir()): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.xlsx$/i.test(f) && !f.startsWith("~$"))
    .sort()
    .map((f) => join(dir, f));
}

/**
 * Each quarterly file holds only its own quarter's decisions, so all of a year's quarters are read; a
 * second copy of the same quarter would count its filings twice and is skipped.
 */
export function pickLcaFiles(files: string[]): { read: string[]; skipped: string[] } {
  const seen = new Set<string>();
  const read: string[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const name = basename(file);
    const quarter = `${fiscalYearFromFileName(name)}-${quarterFromFileName(name)}`;
    if (!quarter.includes("undefined") && seen.has(quarter)) skipped.push(file);
    else read.push(file);
    seen.add(quarter);
  }
  return { read, skipped };
}

/** Streams each workbook into one aggregate, then replaces the stored years it covers. */
export async function importLcaFiles(store: Store, files: string[], log: (line: string) => void = () => {}): Promise<LcaImportResult> {
  const { read, skipped } = pickLcaFiles(files);
  const agg = new LcaAggregate();
  const report: LcaImportResult["files"] = skipped.map((f) => ({ file: basename(f), filings: 0, skipped: "another file has the same quarter" }));
  const quarters: Record<string, number[]> = {};
  for (const file of read) {
    const before = agg.filings;
    try {
      log(`Reading ${basename(file)}…`);
      for await (const row of lcaRows(xlsxRows(file), fiscalYearFromFileName(basename(file)))) agg.add(row);
      report.push({ file: basename(file), filings: agg.filings - before });
      const [year, quarter] = [fiscalYearFromFileName(basename(file)), quarterFromFileName(basename(file))];
      if (year && quarter) (quarters[year] ??= []).push(quarter);
    } catch (err) {
      report.push({ file: basename(file), filings: agg.filings - before, error: (err as Error).message });
    }
  }
  const loaded = agg.filings ? store.importLca(agg) : { years: [], employers: 0 };
  if (agg.filings) store.setLcaQuarters(quarters);
  return { files: report, years: loaded.years, employers: loaded.employers };
}

/**
 * Reads the department's performance page, then the quarterly files it links for the newest fiscal
 * year (and the year before until the newest is complete), about 80 MB each. They are read from a
 * temporary folder and not kept. Returns undefined when every one is already loaded.
 */
export async function downloadLca(store: Store, http: HttpOptions = {}, log: (line: string) => void = () => {}): Promise<LcaImportResult | undefined> {
  const wanted = recentLca(lcaLinks(await fetchText(LCA_PAGE, http)));
  if (!wanted.length) throw new Error("the page links no LCA disclosure files; it may have moved");
  const have = store.lcaQuarters();
  const stale = new Set(wanted.filter((l) => !have[l.year]?.includes(l.quarter)).map((l) => l.year));
  if (!stale.size) return undefined;
  const dir = mkdtempSync(join(tmpdir(), "job-autopilot-"));
  try {
    const files: string[] = [];
    // A year is replaced whole, so all its quarters are needed even when only the last one is new.
    for (const l of wanted.filter((l) => stale.has(l.year))) {
      log(`Downloading FY${l.year} quarter ${l.quarter}…`);
      const path = join(dir, `LCA_Disclosure_Data_FY${l.year}_Q${l.quarter}.xlsx`);
      writeFileSync(path, await fetchBytes(l.url, { ...http, timeoutMs: Math.max(http.timeoutMs ?? 0, 60_000), totalMs: 20 * 60_000 }));
      files.push(path);
    }
    return await importLcaFiles(store, files, log);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
