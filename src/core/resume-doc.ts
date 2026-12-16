// The master resume as a document: its bullet groups and skill lists, found in a LaTeX file or in
// plain text / Markdown. A tailored resume is the same document with each group's bullets
// reordered, reworded or left out and each skill list reordered; everything else, the LaTeX
// layout included, is copied unchanged.

export type ResumeFormat = "tex" | "text";

export interface ResumeItem {
  /** "b<group>.i<item>" in document order. */
  id: string;
  /** Plain text of the bullet. */
  text: string;
  /** The bullet exactly as written in the source. */
  raw: string;
  /** How a reworded bullet is written: "\resumeItem{", "\item " or "- ". */
  lead: string;
  start: number;
  end: number;
}

export interface ResumeGroup {
  /** Plain text of what precedes the group (role, employer, dates), for context. */
  heading: string;
  items: ResumeItem[];
}

export interface SkillList {
  label: string;
  /** The listed skills as written in the source. */
  items: string[];
  /** Plain text of each skill. */
  names: string[];
  start: number;
  end: number;
}

export interface ResumeDoc {
  format: ResumeFormat;
  source: string;
  groups: ResumeGroup[];
  skills: SkillList[];
  /** Plain text of the whole resume, bullets as "- " lines: what drafts are checked against. */
  text: string;
}

export function resumeFormat(path: string): ResumeFormat {
  return /\.tex$/i.test(path) ? "tex" : "text";
}

export function parseResume(source: string, format: ResumeFormat): ResumeDoc {
  const src = source.replace(/^﻿/, "").replace(/\r\n/g, "\n");
  return format === "tex" ? parseTex(src) : parseText(src);
}

// ---- LaTeX ----

/** The source with comments and excluded environments blanked out, same length. */
export function maskTex(src: string): string {
  const out = src.split("");
  const blank = (a: number, b: number) => {
    for (let i = a; i < b; i++) if (out[i] !== "\n") out[i] = " ";
  };
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "%" && !isEscaped(src, i)) {
      const e = src.indexOf("\n", i);
      blank(i, e < 0 ? src.length : e);
      i = e < 0 ? src.length : e;
    }
  }
  let masked = out.join("");
  const hidden = new Set(["comment"]);
  for (const m of masked.matchAll(/\\excludecomment\s*\{([^}]+)\}/g)) hidden.add((m[1] ?? "").trim());
  for (const env of hidden) {
    const re = new RegExp(`\\\\begin\\s*\\{${env.replace(/[^\w*]/g, "")}\\}`, "g");
    for (const m of masked.matchAll(re)) {
      const endTag = masked.indexOf(`\\end{${env}}`, m.index);
      const stop = endTag < 0 ? masked.length : endTag + `\\end{${env}}`.length;
      blank(m.index, stop);
    }
    masked = out.join("");
  }
  return masked;
}

function isEscaped(s: string, i: number): boolean {
  let n = 0;
  for (let j = i - 1; j >= 0 && s[j] === "\\"; j--) n++;
  return n % 2 === 1;
}

/** Index just past the brace group opening at `open`, or -1 when unbalanced. */
function closeBrace(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

const DROP_WITH_ARG = /\\(?:vspace|hspace|setlength|addtolength|titleformat|titlespacing|resumeItemListStart|resumeItemListEnd|resumeSubHeadingListStart|resumeSubHeadingListEnd)\*?(?:\s*\{[^{}]*\})*/g;

/** Plain text of a LaTeX fragment: markup removed, escapes and dashes turned into characters. */
export function latexToText(s: string): string {
  return s
    .replace(/(?<!\\)%[^\n]*/g, "")
    .replace(/\\href\s*\{[^{}]*\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, "$1")
    .replace(/\{\s*\}/g, "")
    .replace(/\\(?:begin|end)\s*\{[^}]*\}(?:\s*\[[^\]]*\])?/g, " ")
    .replace(DROP_WITH_ARG, " ")
    .replace(/\\section\*?\s*\{([^{}]*)\}/g, "\n## $1\n")
    .replace(/\\\\(?:\[[^\]]*\])?/g, "\n")
    .replace(/\\([%&$#_{}])/g, "$1")
    .replace(/~/g, " ")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/``|''/g, '"')
    .replace(/\$([^$]*)\$/g, "$1")
    .replace(/\}\s*\{\s*:\s*/g, ": ")
    .replace(/\}\s*\{/g, " · ")
    .replace(/\\[a-zA-Z]+\*?(?:\s*\[[^\]]*\])?/g, " ")
    .replace(/[{}]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/ ·\s*(?=\n|$)/g, "")
    .replace(/(?<=^|\n)\s*·\s*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const TEX_SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/** Plain text made safe to place in LaTeX: every special character escaped, so no command can run. */
export function latexEscape(s: string): string {
  return s.replace(/[\\&%$#_{}~^]/g, (c) => TEX_SPECIAL[c] ?? c);
}

function parseTex(src: string): ResumeDoc {
  const masked = maskTex(src);
  const bodyStart = Math.max(0, masked.indexOf("\\begin{document}"));
  const items: ResumeItem[] = [];
  const itemRe = /\\resume(?:Sub)?Item\s*\{/g;
  itemRe.lastIndex = bodyStart;
  for (let m = itemRe.exec(masked); m; m = itemRe.exec(masked)) {
    const open = m.index + m[0].length - 1;
    const end = closeBrace(masked, open);
    if (end < 0) break;
    const inner = src.slice(open + 1, end - 1);
    items.push({ id: "", text: oneLine(latexToText(inner)), raw: src.slice(m.index, end), lead: "\\resumeItem{", start: m.index, end });
    itemRe.lastIndex = end;
  }
  if (!items.length) {
    // Templates without \resumeItem: plain \item lines inside itemize lists.
    const re = /\\item\b\s*/g;
    re.lastIndex = bodyStart;
    for (let m = re.exec(masked); m; m = re.exec(masked)) {
      const rest = masked.slice(m.index + m[0].length);
      const stop = rest.search(/\\item\b|\\end\s*\{itemize\}/);
      let end = m.index + m[0].length + (stop < 0 ? rest.length : stop);
      while (end > m.index && /\s/.test(src[end - 1] ?? "")) end--;
      const text = oneLine(latexToText(src.slice(m.index + m[0].length, end)));
      if (text) items.push({ id: "", text, raw: src.slice(m.index, end), lead: "\\item ", start: m.index, end });
    }
  }
  const groups = groupItems(items, (a, b) => /^\s*$/.test(masked.slice(a.end, b.start)), (prevEnd, start) => {
    const lines = latexToText(masked.slice(Math.max(prevEnd, bodyStart), start)).split("\n").map((l) => l.trim());
    return (lines.filter((l) => l && !l.startsWith("## ")).pop() ?? "").slice(0, 200);
  });

  const skills: SkillList[] = [];
  for (const m of masked.slice(bodyStart).matchAll(/\\textbf\s*\{([^{}]*)\}\s*\{\s*:\s*/g)) {
    const at = bodyStart + m.index;
    const open = masked.indexOf("{", at + m[0].indexOf("}") + 1);
    const end = closeBrace(masked, open);
    if (end < 0) continue;
    const start = at + m[0].length;
    const list = src.slice(start, end - 1);
    const parts = splitList(list);
    if (parts.length >= 3) skills.push({ label: latexToText(m[1] ?? ""), items: parts, names: parts.map((p) => latexToText(p)), start, end: end - 1 });
  }

  // Plain text: bullets as "- " lines, the rest converted.
  let marked = "";
  let at = bodyStart;
  items.forEach((it, i) => {
    marked += `${masked.slice(at, it.start)}\n\u0001${i}\u0001\n`;
    at = it.end;
  });
  marked += masked.slice(at);
  const text = latexToText(marked.replace(/\\end\s*\{document\}[\s\S]*$/, ""))
    .replace(/\u0001(\d+)\u0001/g, (_, n: string) => `- ${items[Number(n)]?.text ?? ""}`)
    .replace(/\n{3,}/g, "\n\n");
  return { format: "tex", source: src, groups, skills, text };
}

function splitList(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] ?? "";
    if (c === "\\") {
      cur += c + (s[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

// ---- Plain text / Markdown ----

function parseText(src: string): ResumeDoc {
  const items: ResumeItem[] = [];
  const re = /^([ \t]*[-*•][ \t]+)(.+)$/gm;
  for (const m of src.matchAll(re)) {
    const text = oneLine(m[2] ?? "");
    if (text) items.push({ id: "", text, raw: m[0], lead: (m[1] ?? "- ").trimStart(), start: m.index, end: m.index + m[0].length });
  }
  const groups = groupItems(items, (a, b) => src.slice(a.end, b.start) === "\n", (prevEnd, start) => {
    const lines = src.slice(prevEnd, start).split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).filter(Boolean);
    return lines.slice(-2).join(" · ").slice(-200);
  });
  return { format: "text", source: src, groups, skills: [], text: src.trim() };
}

function groupItems(items: ResumeItem[], together: (a: ResumeItem, b: ResumeItem) => boolean, heading: (prevEnd: number, start: number) => string): ResumeGroup[] {
  const groups: ResumeGroup[] = [];
  let prevEnd = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const prev = items[i - 1];
    if (!prev || !together(prev, it)) {
      groups.push({ heading: heading(prevEnd, it.start), items: [] });
    }
    const g = groups[groups.length - 1]!;
    it.id = `b${groups.length - 1}.i${g.items.length}`;
    g.items.push(it);
    prevEnd = it.end;
  }
  return groups;
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// ---- Tailoring ----

export interface TailoredItem {
  id: string;
  /** Replacement text, or undefined to keep the bullet exactly as written. */
  text?: string | undefined;
}

/** Per group, the bullets to keep in order; skill lists reordered so `skillsFirst` come first. */
export interface TailorPlan {
  groups: TailoredItem[][];
  skillsFirst: string[];
}

/** The resume rewritten by a plan: only bullet groups and skill lists change. */
export function renderTailored(doc: ResumeDoc, plan: TailorPlan): string {
  const edits: { start: number; end: number; with: string }[] = [];
  doc.groups.forEach((g, gi) => {
    if (!g.items.length) return;
    const keep = (plan.groups[gi] ?? g.items.map((it): TailoredItem => ({ id: it.id }))).flatMap((t) => {
      const it = g.items.find((x) => x.id === t.id);
      return it ? [{ it, text: t.text }] : [];
    });
    const chosen = keep.length ? keep : [{ it: g.items[0]!, text: undefined }];
    const first = g.items[0]!;
    const last = g.items[g.items.length - 1]!;
    // The text between bullets (whitespace, commented-out bullets) stays in place; gaps left over
    // when bullets are dropped are kept after the last one if they hold more than whitespace.
    const gaps = g.items.slice(1).map((it, i) => doc.source.slice(g.items[i]!.end, it.start));
    const lines = chosen.map(({ it, text }) => (text === undefined || text === it.text ? it.raw : writeItem(doc.format, it, text)));
    const body = lines.map((l, i) => (i ? (gaps[i - 1] ?? gaps[0] ?? "\n") : "") + l).join("") + gaps.slice(Math.max(0, lines.length - 1)).filter((x) => x.trim()).map((x) => x.trimEnd()).join("");
    edits.push({ start: first.start, end: last.end, with: body });
  });
  const firstSet = plan.skillsFirst.map((s) => s.toLowerCase());
  for (const s of doc.skills) {
    const order = s.items.map((raw, i) => ({ raw, hit: firstSet.includes((s.names[i] ?? "").toLowerCase()) }));
    const sorted = [...order.filter((o) => o.hit), ...order.filter((o) => !o.hit)].map((o) => o.raw);
    edits.push({ start: s.start, end: s.end, with: sorted.join(", ") });
  }
  edits.sort((a, b) => b.start - a.start);
  let out = doc.source;
  for (const e of edits) out = out.slice(0, e.start) + e.with + out.slice(e.end);
  return out;
}

function writeItem(format: ResumeFormat, it: ResumeItem, text: string): string {
  const t = oneLine(text);
  if (format === "text") return `${it.raw.slice(0, it.raw.length - it.raw.trimStart().length)}${it.lead}${t}`;
  return it.lead === "\\resumeItem{" ? `\\resumeItem{${latexEscape(t)}}` : `\\item ${latexEscape(t)}`;
}

/** Plain text of a tailored resume, for copying into forms and recording what was sent. */
export function tailoredText(doc: ResumeDoc, plan: TailorPlan): string {
  return parseResume(renderTailored(doc, plan), doc.format).text;
}
