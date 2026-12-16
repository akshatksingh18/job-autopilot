// Writes a tailored resume to disk and, for LaTeX resumes, compiles it to a PDF that fits the
// master's page count, leaving out the least relevant remaining bullets when it runs over.

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { renderTailored, tailoredText, type ResumeDoc } from "./resume-doc.ts";
import { tailorPlan, type TailorDraft } from "../ai/kit.ts";

export interface CompileResult {
  pages: number | null;
  error: string | null;
}

/** Compiles `dir/<name>.tex` to `dir/<name>.pdf`. */
export type LatexCompiler = (dir: string, name: string) => Promise<CompileResult>;

/**
 * Runs a pdflatex-style command with shell escape off. `sourceDir` (the master resume's folder) is
 * searched for files the resume includes. Build leftovers are removed; the .tex and .pdf stay.
 */
export function latexCompiler(command: string, sourceDir: string | null, timeoutMs = 120_000): LatexCompiler {
  return (dir, name) =>
    new Promise((resolve) => {
      const env = { ...process.env };
      // The build folder comes first: the master's folder holds a file of the same name.
      if (sourceDir) env.TEXINPUTS = `.${delimiter}${sourceDir}${delimiter}${env.TEXINPUTS ?? ""}`;
      execFile(command, ["-interaction=nonstopmode", "-halt-on-error", "-no-shell-escape", `${name}.tex`], { cwd: dir, env, timeout: timeoutMs, windowsHide: true }, (err) => {
        const logPath = join(dir, `${name}.log`);
        const log = existsSync(logPath) ? readFileSync(logPath, "latin1") : "";
        for (const ext of ["aux", "log", "out"]) rmSync(join(dir, `${name}.${ext}`), { force: true });
        const pages = /Output written on .*?\((\d+) pages?/.exec(log);
        if (pages) return resolve({ pages: Number(pages[1]), error: null });
        const msg = log.split("\n").find((l) => l.startsWith("!"));
        const why = (err as NodeJS.ErrnoException | null)?.code === "ENOENT" ? `${command} was not found; install a LaTeX distribution or set resume.latexCommand` : (msg ?? err?.message ?? "no PDF was produced");
        resolve({ pages: null, error: why.slice(0, 300) });
      });
    });
}

/** Whether the LaTeX command runs at all (its version prints). */
export function latexAvailable(command: string): Promise<boolean> {
  return new Promise((resolve) => execFile(command, ["-version"], { timeout: 30_000, windowsHide: true }, (err) => resolve(!err)));
}

export function tailoredFile(dir: string, format: ResumeDoc["format"], ext: "pdf" | "source"): string {
  return join(dir, ext === "pdf" ? "resume.pdf" : format === "tex" ? "resume.tex" : "resume.md");
}

/**
 * Writes the tailored resume into `dir` (replacing an earlier one) and fills in the draft's text
 * and PDF result. A LaTeX resume is compiled and, while it has more pages than the master, the last
 * bullet of the longest group is left out (up to four times).
 */
export async function buildTailored(doc: ResumeDoc, draft: TailorDraft, dir: string, compile: LatexCompiler | null): Promise<TailorDraft> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const d: TailorDraft = structuredClone(draft);
  const write = () => {
    const plan = tailorPlan(d);
    writeFileSync(tailoredFile(dir, doc.format, "source"), renderTailored(doc, plan));
    d.text = tailoredText(doc, plan);
  };
  write();
  if (doc.format !== "tex" || !compile) return d;
  const masterDir = join(dir, "master");
  mkdirSync(masterDir, { recursive: true });
  writeFileSync(join(masterDir, "resume.tex"), doc.source);
  const master = await compile(masterDir, "resume");
  rmSync(masterDir, { recursive: true, force: true });
  const limit = master.pages ?? 1;
  let r = await compile(dir, "resume");
  for (let tries = 0; r.pages !== null && r.pages > limit && tries < 4; tries++) {
    const g = [...d.groups].filter((x) => x.lines.length > 1).sort((a, b) => b.lines.length - a.lines.length)[0];
    if (!g) break;
    const line = g.lines.pop()!;
    d.left.push({ id: line.id, text: line.original, reason: "to fit the page" });
    write();
    r = await compile(dir, "resume");
  }
  d.pdf = r.pages !== null && r.pages > limit ? { pages: r.pages, error: `Still ${r.pages} pages; the master has ${limit}.` } : r;
  return d;
}

/** The folder the master resume lives in, searched for files a LaTeX resume includes. */
export function sourceDirOf(file: string | null): string | null {
  return file ? dirname(file) : null;
}
