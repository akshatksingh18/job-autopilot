import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { latexEscape, latexToText, parseResume, renderTailored, resumeFormat, tailoredText } from "../src/core/resume-doc.ts";
import { buildTailored, type LatexCompiler } from "../src/core/tailor-build.ts";
import type { TailorDraft, TailorLine } from "../src/ai/kit.ts";

const TEX = String.raw`\documentclass{article}
\usepackage{comment}
\excludecomment{hiddensection}
\newcommand{\resumeItem}[1]{\item\small{#1}}
\begin{document}
\textbf{Sam Rivera} $|$ \href{mailto:sam@example.com}{\underline{sam@example.com}}
\section{Experience}
\resumeSubheading{Platform Engineer}{2023 -- Present}{Initech}{Remote}
\resumeItemListStart
  \resumeItem{Built a \textbf{model-serving} platform on Kubernetes used by 4 teams}
  % \resumeItem{An idea I never shipped}
  \resumeItem{Cut inference cost 30\% by moving batch jobs to spot GPUs}
  \resumeItem{Wrote the onboarding guide}
\resumeItemListEnd
\begin{hiddensection}
\resumeItem{Hidden bullet}
\end{hiddensection}
\section{Technical Skills}
\textbf{Languages}{: Python, Go, SQL} \\
\textbf{Tools}{: Terraform, Kubernetes, Docker}
\end{document}
`;

const line = (id: string, original: string, text = original): TailorLine => ({ id, original, proposed: text, text, requirement: null, added: [], moved: false, ok: true, problems: [] });

test("a LaTeX resume parses into bullet groups and skill lists, skipping comments and hidden sections", () => {
  assert.equal(resumeFormat("C:/x/resume.TEX"), "tex");
  assert.equal(resumeFormat("resume.md"), "text");
  const doc = parseResume(TEX, "tex");
  assert.equal(doc.groups.length, 1);
  assert.deepEqual(doc.groups[0]!.items.map((i) => i.text), ["Built a model-serving platform on Kubernetes used by 4 teams", "Cut inference cost 30% by moving batch jobs to spot GPUs", "Wrote the onboarding guide"]);
  assert.deepEqual(doc.skills.map((s) => [s.label, s.names]), [["Languages", ["Python", "Go", "SQL"]], ["Tools", ["Terraform", "Kubernetes", "Docker"]]]);
  assert.ok(!doc.text.includes("Hidden bullet") && !doc.text.includes("never shipped"));
  assert.match(doc.text, /## Experience/);
  assert.match(doc.text, /- Cut inference cost 30% by moving/);
  const same = renderTailored(doc, { groups: doc.groups.map((g) => g.items.map((i) => ({ id: i.id }))), skillsFirst: [] });
  assert.equal(same, TEX, "an unchanged plan renders the source back byte for byte");
});

test("tailoring rewrites only the bullets and skill order, escaping new text", () => {
  const doc = parseResume(TEX, "tex");
  const out = renderTailored(doc, {
    groups: [[{ id: "b0.i1", text: "Cut GPU inference cost 30% & more_ with {spot} capacity \\input{x}" }, { id: "b0.i0" }]],
    skillsFirst: ["Kubernetes", "Go"],
  });
  assert.match(out, /\\resumeItem\{Cut GPU inference cost 30\\% \\& more\\_ with \\\{spot\\\} capacity \\textbackslash\{\}input\\\{x\\\}\}/);
  assert.ok(out.includes(String.raw`\resumeItem{Built a \textbf{model-serving} platform`), "an unchanged bullet keeps its formatting");
  assert.ok(!out.includes("onboarding guide"));
  assert.ok(out.includes(String.raw`\textbf{Languages}{: Go, Python, SQL}`));
  assert.ok(out.includes(String.raw`\textbf{Tools}{: Kubernetes, Terraform, Docker}`));
  assert.equal(latexToText(String.raw`\href{https://example.com/a}{\underline{Site}} \textbf{Go}{: 1}`), "Site Go: 1");
  assert.equal(latexEscape("50% of $5 ~ #1"), String.raw`50\% of \$5 \textasciitilde{} \#1`);
});

test("a Markdown resume tailors to Markdown", () => {
  const doc = parseResume("# Sam Rivera\n\n## Experience\nACME, Engineer\n- Shipped the billing API\n- Ran the on-call rota\n\nSkills: Go, SQL\n", "text");
  assert.equal(doc.groups.length, 1);
  const plan = { groups: [[{ id: "b0.i1" }, { id: "b0.i0", text: "Shipped the ACME billing API" }]], skillsFirst: [] };
  assert.equal(renderTailored(doc, plan), "# Sam Rivera\n\n## Experience\nACME, Engineer\n- Ran the on-call rota\n- Shipped the ACME billing API\n\nSkills: Go, SQL\n");
  assert.equal(tailoredText(doc, plan), renderTailored(doc, plan).trim());
});

test("a tailored LaTeX resume is trimmed until it fits the master's pages", async () => {
  const doc = parseResume(TEX, "tex");
  const dir = mkdtempSync(join(tmpdir(), "jap-build-"));
  try {
    const seen: string[] = [];
    // Pretend every bullet beyond two adds a page to the tailored copy; the master is one page.
    const compile: LatexCompiler = async (d, name) => {
      const src = readFileSync(join(d, `${name}.tex`), "utf8");
      seen.push(d);
      const bullets = (src.match(/^  \\resumeItem\{/gm) ?? []).length;
      const pages = d.endsWith("master") ? 1 : Math.max(1, bullets - 1);
      writeFileSync(join(d, `${name}.pdf`), "%PDF-fake");
      return { pages, error: null };
    };
    const items = doc.groups[0]!.items;
    const draft: TailorDraft = { format: "tex", groups: [{ heading: "Experience", lines: items.map((i) => line(i.id, i.text)) }], left: [], gaps: [], skillsFirst: [], text: "", pdf: null };
    const out = await buildTailored(doc, draft, dir, compile);
    assert.deepEqual(out.pdf, { pages: 1, error: null });
    assert.deepEqual(out.left.map((l) => [l.text, l.reason]), [["Wrote the onboarding guide", "to fit the page"]]);
    assert.ok(existsSync(join(dir, "resume.pdf")) && existsSync(join(dir, "resume.tex")));
    assert.ok(!existsSync(join(dir, "master")), "the master's test build is removed");
    assert.ok(!out.text.includes("onboarding") && out.text.includes("spot GPUs"));
    assert.equal(draft.left.length, 0, "the stored draft is not changed in place");

    const plain = await buildTailored(doc, draft, dir, null);
    assert.equal(plain.pdf, null);
    assert.ok(!existsSync(join(dir, "resume.pdf")), "a rebuild replaces the earlier files");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
