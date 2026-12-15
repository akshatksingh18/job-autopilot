// Local checks that keep AI drafts tied to what the user actually wrote. A claim passes only when
// its quoted evidence appears verbatim in the source text and every number in the claim also
// appears in that evidence. This runs after the model, so a made-up quote or metric is caught.

export interface CheckedClaim {
  text: string;
  evidence: string;
  /** The posting requirement the claim answers, when the model named one. */
  requirement?: string | undefined;
  ok: boolean;
  problems: string[];
}

/** Lowercases and evens out quotes, dashes, bullets and whitespace for verbatim matching. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[•▪◦●·*]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim()
    .replace(/[.;:,]$/, "");
}

/** True when `quote` (at least 8 characters) appears in `source`, ignoring case, spacing and punctuation style. */
export function quoteFound(source: string, quote: string): boolean {
  const q = normalizeForMatch(quote).replace(/^\.+|\.+$/g, "").trim();
  if (q.length < 8) return false;
  return normalizeForMatch(source).includes(q);
}

/** Numbers as written: "40%", "1,200" -> "1200", "3.5", "$2m" -> "2m". */
export function numbersIn(s: string): string[] {
  const out = new Set<string>();
  for (const m of s.matchAll(/(?<![\w.])\$?(\d[\d,]*(?:\.\d+)?)\s*(%|[kmb]\b|x\b)?/gi)) {
    const n = (m[1] ?? "").replace(/,/g, "");
    out.add(`${n}${(m[2] ?? "").toLowerCase()}`);
  }
  return [...out];
}

/** Numbers in `text` that do not occur in any of `sources`. */
export function unsupportedNumbers(text: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap(numbersIn));
  const bare = new Set([...known].map((n) => n.replace(/[%kmbx]$/, "")));
  return numbersIn(text).filter((n) => !known.has(n) && !bare.has(n.replace(/[%kmbx]$/, "")));
}

export function checkClaim(source: string, sourceName: string, claim: { text: string; evidence: string; requirement?: string | null | undefined }): CheckedClaim {
  const problems: string[] = [];
  if (!claim.evidence.trim()) problems.push(`no quote from your ${sourceName}`);
  else if (!quoteFound(source, claim.evidence)) problems.push(`quote not found in your ${sourceName}`);
  const extra = unsupportedNumbers(claim.text, [claim.evidence]);
  if (extra.length) problems.push(`number${extra.length > 1 ? "s" : ""} ${extra.join(", ")} not in the quote`);
  return { text: claim.text.trim(), evidence: claim.evidence.trim(), requirement: claim.requirement ?? undefined, ok: problems.length === 0, problems };
}
