// The user's own job-hunting guide: Markdown files on this computer, read fresh each time and never copied.
// The first file's "## " headings are the sections; every further file is one section named by its "# " heading.
// Checkboxes ("- [ ] ...") in the first file are the checklist: those under a "### " heading with the word
// "daily" start fresh every morning and are ticked in the app; the others are done once and ticked in the file.

import { createHash } from "node:crypto";

export interface GuideSection {
  /** Used in the address: lower-case words with dashes. */
  id: string;
  name: string;
  text: string;
}

export interface CheckItem {
  key: string;
  text: string;
  done: boolean;
  /** Sites named in the text whose address the guide gives under a heading of its own. */
  sites: { name: string; url: string }[];
}

export interface Guide {
  sections: GuideSection[];
  daily: CheckItem[];
  once: CheckItem[];
}

const BOX = /^(\s*[-*] \[)([ xX])(\] )(.+?)\s*$/;
const FENCE = /^\s*```/;

/** A heading without the pictures some people put in front of it. */
export const plainHeading = (s: string): string => s.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "").replace(/\s+/g, " ").trim();

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
const keyOf = (text: string) => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);

/** Lines with whether each stands inside a code block, where nothing is a heading or a checkbox. */
function lined(text: string): { line: string; code: boolean }[] {
  let code = false;
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => {
    if (!FENCE.test(line)) return { line, code };
    code = !code;
    return { line, code: true };
  });
}

/** Whether a section says anything besides rules and quoted remarks about itself. */
const saysSomething = (lines: string[]) => lines.some((l) => l.trim() && !/^\s*(---|>)/.test(l));

export function parseGuide(files: string[]): Guide {
  const [first = "", ...others] = files;
  const parts: { name: string; lines: string[]; boxes: { text: string; done: boolean; daily: boolean }[] }[] = [];
  const sites: { name: string; url: string }[] = [];
  let sub = "";
  const lines = lined(first);
  lines.forEach(({ line, code }, n) => {
    const h2 = code ? null : /^## +(.+)/.exec(line);
    if (h2) {
      parts.push({ name: plainHeading(h2[1]!), lines: [], boxes: [] });
      sub = "";
      return;
    }
    const part = parts.at(-1);
    if (!part) return;
    part.lines.push(line);
    if (code) return;
    const h3 = /^### +(.+)/.exec(line);
    if (h3) {
      sub = plainHeading(h3[1]!);
      const url = /^(https?:\/\/\S+)\s*$/.exec(lines[n + 1]?.line ?? "")?.[1];
      if (url) sites.push({ name: sub.split(/ [—–-] /)[0]!, url });
    }
    const box = BOX.exec(line);
    if (box) part.boxes.push({ text: box[4]!, done: box[2] !== " ", daily: /\bdaily\b/i.test(sub) });
  });
  const items = (daily: boolean): CheckItem[] =>
    parts.flatMap((p) => p.boxes).filter((b) => b.daily === daily).map((b) => ({
      key: keyOf(b.text),
      text: b.text,
      done: !daily && b.done,
      sites: sites.filter((s) => s.name.length > 2 && b.text.includes(s.name)),
    }));
  const taken = new Set<string>();
  const section = (name: string, body: string): GuideSection => {
    let id = slug(name);
    for (let n = 2; taken.has(id); n++) id = `${slug(name)}-${n}`;
    taken.add(id);
    return { id, name, text: body.trim() };
  };
  // A section made of checkboxes is the checklist, which has its own place; how to use the file is not for this page.
  const read = parts.filter((p) => !p.boxes.length && !/^how to use/i.test(p.name) && saysSomething(p.lines));
  return {
    sections: [
      ...read.map((p) => section(p.name, p.lines.join("\n"))),
      ...others.flatMap((text) => {
        const all = lined(text).map((l) => l.line);
        const at = all.findIndex((l) => /^# +/.test(l));
        const body = all.slice(at + 1);
        return saysSomething(body) ? [section(at < 0 ? "More" : plainHeading(all[at]!.slice(2)), body.join("\n"))] : [];
      }),
    ],
    daily: items(true),
    once: items(false),
  };
}

/** The file's text with one box ticked or cleared and nothing else touched; undefined when the item is not there. */
export function tickInText(text: string, key: string, on: boolean): string | undefined {
  let code = false;
  let hit = false;
  const out = text.split("\n").map((raw) => {
    if (FENCE.test(raw)) code = !code;
    if (code || hit) return raw;
    const cr = raw.endsWith("\r") ? "\r" : "";
    const line = cr ? raw.slice(0, -1) : raw;
    const box = BOX.exec(line);
    if (!box || keyOf(box[4]!) !== key) return raw;
    hit = true;
    const at = box[1]!.length;
    return `${line.slice(0, at)}${on ? "x" : " "}${line.slice(at + 1)}${cr}`;
  });
  return hit ? out.join("\n") : undefined;
}

/** Sections holding every word asked for. */
export function searchGuide(sections: GuideSection[], query: string): GuideSection[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return sections.filter((s) => {
    const text = `${s.name}\n${s.text}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Today's ticks, kept as the day and the items; any other day starts empty. */
export function ticksOn(stored: string | undefined, today: string): Set<string> {
  try {
    const v = JSON.parse(stored ?? "null") as { day?: unknown; keys?: unknown } | null;
    return new Set(v?.day === today && Array.isArray(v.keys) ? v.keys.filter((k): k is string => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

export function withTick(ticks: Set<string>, key: string, on: boolean, today: string): string {
  const keys = new Set(ticks);
  if (on) keys.add(key);
  else keys.delete(key);
  return JSON.stringify({ day: today, keys: [...keys].slice(0, 200) });
}
