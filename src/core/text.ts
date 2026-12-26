// Text helpers: HTML to plain text, normalisation and keyword matching.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  pound: "£",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** Converts posting HTML to readable plain text. Handles entity-escaped HTML (Greenhouse). */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const once = stripHtml(html);
  // Some feeds put escaped HTML inside real HTML, so tags are left after the first pass. Two closing
  // block tags show it is markup and not a posting that names a tag.
  return (once.match(/<\/(?:p|li|ul|ol|div|h[1-6]|strong)>/gi)?.length ?? 0) > 1 ? stripHtml(once) : once;
}

function stripHtml(html: string): string {
  let s = html;
  // Greenhouse returns HTML whose tags are entity-escaped; decode once when that is the case.
  if (/&lt;\/?[a-z]/i.test(s) && !/<\/?[a-z][^>]*>/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr|section|article|blockquote)>/gi, "\n")
    .replace(/<(p|div|h[1-6]|ul|ol|tr|section|article|blockquote)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Lowercase, strips accents and collapses punctuation to single spaces. */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const termCache = new Map<string, RegExp>();

/**
 * Builds a case-insensitive whole-term matcher. Terms may contain symbols such as "c++" or ".net",
 * so word boundaries are emulated with look-arounds on letters and digits.
 */
export function termRegExp(term: string): RegExp {
  const key = term.toLowerCase().trim();
  let re = termCache.get(key);
  if (!re) {
    const body = escapeRegExp(key).replace(/\s+/g, "[\\s\\-_/]+");
    re = new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, "i");
    termCache.set(key, re);
  }
  return re;
}

const WORDS = /[a-z0-9]+/g;
/** The words of the last long text asked about: one posting is checked against every skill in turn. */
let lastText = "";
let lastWords: ReadonlySet<string> = new Set();

export function containsTerm(haystack: string, term: string): boolean {
  const key = term.toLowerCase().trim();
  if (!key) return false;
  // A title is quicker to search than to split.
  if (haystack.length < 300) return termRegExp(key).test(haystack);
  if (haystack !== lastText) [lastText, lastWords] = [haystack, new Set(haystack.toLowerCase().match(WORDS))];
  // A text without the term's words cannot hold it, and finding that out is far quicker than the pattern.
  return (key.match(WORDS) ?? []).every((w) => lastWords.has(w)) && termRegExp(key).test(haystack);
}

export function containsAny(haystack: string, terms: readonly string[]): string | undefined {
  return terms.find((t) => containsTerm(haystack, t));
}

// "Member of technical staff" is a job family some employers use for engineers, not the staff level.
const TITLE_SYNONYMS: [RegExp, string][] = [
  [/\bsr\b/g, "senior"],
  [/\bjr\b/g, "junior"],
  [/\beng\b/g, "engineer"],
  [/\bswe\b/g, "software engineer"],
  [/\bsde\b/g, "software engineer"],
  [/\bml\b/g, "machine learning"],
  [/\bai\b/g, "artificial intelligence"],
  [/\bfront end\b/g, "frontend"],
  [/\bback end\b/g, "backend"],
  [/\bfull stack\b/g, "fullstack"],
  [/\binfra\b/g, "infrastructure"],
];

/** A title normalised with its abbreviations and spelling variants written one way, for comparing titles. */
export function expandTitle(title: string): string {
  let t = normalizeText(title);
  for (const [re, rep] of TITLE_SYNONYMS) t = t.replace(re, rep);
  return t;
}

/** Returns a short excerpt around the first match of `re` in `text`. */
export function excerpt(text: string, re: RegExp, radius = 70): string | undefined {
  const m = re.exec(text);
  if (!m) return undefined;
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${body}${end < text.length ? "…" : ""}`;
}

/** The sentence or bullet around a match, on one line and short enough to quote. */
export function sentenceAt(text: string, index: number, length: number): string {
  const before = text.slice(0, index);
  const start = Math.max(before.lastIndexOf("\n"), before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "));
  const rest = text.slice(index + length);
  const end = /[.!?](?=\s|$)|\n/.exec(rest);
  const found = text.slice(start + 1, index + length + (end ? end.index + 1 : rest.length));
  return found.replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220);
}

/** Splits a comma or newline separated list typed by the user. */
export function splitList(input: string | null | undefined): string[] {
  if (!input) return [];
  return input
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A name at the end of a sentence, so "Globex, Inc." does not end in two full stops. */
export const atEnd = (name: string): string => name.replace(/\.$/, "");
