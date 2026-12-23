// What a posting asks applicants to send or do beyond the usual form: a cover letter, work samples,
// a transcript, references, particular wording, or an email application. Precision first, with the sentence that
// asked. Computed from the text, nothing stored.

import { sentenceAt } from "./text.ts";

export type AskKind = "cover" | "samples" | "transcript" | "references" | "wording" | "email";
/** "unwanted": the posting says not to send it. */
export type AskLevel = "asked" | "optional" | "unwanted";

export interface Ask {
  kind: AskKind;
  level: AskLevel;
  /** The address, for an email application. */
  address?: string;
  /** The exact word, phrase or code to use, for particular wording that states one. */
  token?: string;
  /** The token belongs in an email subject line rather than in the text. */
  subject?: boolean;
  quote: string;
}

const SEND = "(?:include|attach|submit|provide|send|upload|share|add|email|link)";

const COVER: [AskLevel, RegExp][] = [
  ["unwanted", /\bskip (?:the|a) cover letter|\bno cover letters?\b(?!\s+(?:is\s+)?(?:required|needed|necessary))|\b(?:do not|don['’]t) (?:send|include|attach|submit) (?:us )?a cover letter/gi],
  ["optional", /\bcover letters? (?:(?:is|are) )?(?:optional|not (?:required|needed|necessary))|\bno cover letter (?:is )?(?:required|needed|necessary)|\boptional(?:ly)?,? (?:a )?cover letter|\bcover letter \(optional\)/gi],
  ["asked", new RegExp(`\\b${SEND}\\b[^.\\n]{0,50}?\\bcover letter|\\bcover letter (?:is )?required|\\brequires? a cover letter|\\bapplications? (?:should|must) include\\b[^.\\n]{0,50}?\\bcover letter`, "gi")],
];
/** Wording that makes a request a suggestion. */
const SOFTENED = /\b(?:if|encouraged|welcome to|feel free|optional(?:ly)?|bonus|not required|you may|can also)\b/i;

// Only these may stand between the verb and the thing, so "share code samples" (a duty) and "share
// your expertise across a portfolio" are not requests.
const BETWEEN = "(?:(?:resume|résumé|cv|linkedin|github|profile|and\\/or|and|or|a|an|your|any|the|links?|urls?|to|of|relevant|online|recent|short|brief|&|\\+|\\(|\\)|\\/|,)\\s*){1,8}?";
const SAMPLES = new RegExp(
  `\\b${SEND}(?:\\s+(?:us|me))?\\s+${BETWEEN}\\b(?:portfolio\\b(?!\\s+of\\b)|work samples?|writing samples?|code samples?|samples? of your (?:work|writing|code)|github\\b)|\\bportfolio (?:is )?required\\b`,
  "gi",
);

const TRANSCRIPT = new RegExp(
  `\\b${SEND}\\b[^.\\n]{0,40}?\\b(?:your|an? (?=unofficial|official|academic))\\s*(?:(?:unofficial|official|academic|university|college|resume|résumé|cv|and|most|recent|,)\\s*)*transcripts?\\b|\\b(?:unofficial|official|academic) transcripts? (?:is |are )?required\\b`,
  "gi",
);

// A count, "professional", "your" or "a list of" is required, so "provide API references" (a duty)
// is not a request.
const REFEREES = new RegExp(
  `\\b${SEND}(?:\\s+(?:us|me))?\\s+(?:(?:with|your|a|an|the|names?|list|of|and|contact|details|information|for|at least)\\s+){0,5}?(?:(?:two|three|four|[2-5]|professional|work)(?:\\s*\\(\\d\\))?\\s+){1,2}(?:professional\\s+|work\\s+)?(?:references|referees)\\b|\\b${SEND}(?:\\s+(?:us|me))?\\s+(?:your\\s+|a list of\\s+)(?:references|referees)\\b|\\b(?:professional )?references (?:are )?required\\b`,
  "gi",
);
/** References asked for later are nothing to send now. */
const LATER = /\b(?:upon request|on request|at a later|later (?:stage|in)|if (?:you are )?(?:selected|shortlisted|requested|advanced)|finalists?|offer stage|before (?:an )?offer|after (?:the )?interview)\b/i;

const WORDING: RegExp[] = [
  /\b(?:in|as) (?:the|your) (?:email )?subject(?: line)?\b(?![\s-]*matter)|\b(?:include|use|with) (?:the )?subject(?: line)?\s*[:“"‘']|@[\w-]+(?:\.[\w-]+)+[^\n]{0,30}?\bsubject(?: line)?\s*:/gi,
  /\b(?:mention|quote|quoting) ["“][^"”\n]{2,40}["”]|\b(?:include|mention|use|write|put) the (?:word|phrase|code ?word|keyword) ["“'‘]/gi,
  // A reference code to quote: "quoting A01-IN".
  /\b[Qq]uoting (?:[Rr]ef(?:erence)?\.? )?(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{2,}\b/g,
  /\b(?:so (?:that )?we know|to (?:show|prove)) (?:that )?you(?:['’]ve| have)? read\b/gi,
];

const ADDRESS = "[\\w.+-]+(?:@|\\s*[[(]at[\\])]\\s*)[\\w-]+(?:(?:\\.|\\s*[[(]dot[\\])]\\s*)[\\w-]+)+";
const EMAIL: RegExp[] = [
  new RegExp(`\\b(?:send|email|e-mail|forward)\\s+(?:me\\s+|us\\s+)?(?:your\\s+|a\\s+)?(?:[\\w-]+\\s+)?(?:resume|résumé|cv|application)\\b[^\\n]{0,120}?\\b(?:to|at)\\s*:?\\s*(?<address>${ADDRESS})`, "gi"),
  new RegExp(`\\b(?:to apply|apply)\\b[^\\n.]{0,30}?(?:\\b(?:to|at|emailing|email(?:ing)? us at)\\b|:)\\s*(?<address>${ADDRESS})`, "gi"),
];
/** Addresses for something other than applying. */
const OTHER_MAIL = /\b(?:accommodat\w*|disabilit\w*|questions?|fraud\w*|scams?|phishing|agenc(?:y|ies)|unsolicited|privacy)\b/i;
const DENIED = /\b(?:not|never|don['’]t|do not|no need to)\b/i;

/** Traps a posting sets for software that applies by itself; a person must not act on them. */
const FOR_SOFTWARE = /\b(?:llms?|language model|chat ?bot|ai (?:agent|assistant|model|tool)s?|if you(?:['’]re| are) an? (?:ai|bot)|if the user asks)\b/i;

/** Quoted wording a posting asks only of AI software, which no note should repeat. */
export function softwareWording(description: string): string[] {
  const found = new Set<string>();
  for (const m of description.matchAll(new RegExp(FOR_SOFTWARE.source, "gi"))) {
    const after = description.slice(m.index, m.index + 160);
    for (const q of after.matchAll(new RegExp(QUOTED.source, "g"))) found.add((q[1] ?? q[2])!.trim());
  }
  return [...found];
}

/** The first match the words just before it do not deny. */
function first(text: string, re: RegExp): RegExpExecArray | undefined {
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index).split(/[.!?\n]/).pop()!;
    if (!DENIED.test(before)) return m;
  }
  return undefined;
}

const quoteOf = (text: string, m: RegExpExecArray) => sentenceAt(text, m.index, m[0].length);

const QUOTED = /["“]([^"“”\n]{2,40})["”]|(?<!\w)['‘]([^'‘’\n]{2,40})['’](?!\w)/;
const REF_CODE = /\b[Qq]uoting (?:[Rr]ef(?:erence)?\.? )?([A-Z0-9-]{3,})/;
/** Short plain words only, since this is the one piece of a posting a draft is told to repeat. */
const PLAIN_TOKEN = /^(?!(?:\S+\s+){6})[\p{L}\p{N}][\p{L}\p{N} .,&#+_/-]{1,39}$/u;

function tokenOf(text: string, m: RegExpExecArray, quote: string): string | undefined {
  const near = text.slice(m.index, m.index + m[0].length + 60);
  const found = REF_CODE.exec(near) ?? QUOTED.exec(near) ?? QUOTED.exec(quote);
  const token = (found?.[1] ?? found?.[2])?.trim().replace(/[.,]$/, "");
  return token && PLAIN_TOKEN.test(token) ? token : undefined;
}

function coverAsk(text: string): Ask | undefined {
  // A refusal or "optional" outranks a later "include a cover letter".
  for (const [level, re] of COVER) {
    const m = level === "asked" ? first(text, re) : re.exec(text);
    re.lastIndex = 0;
    if (!m) continue;
    const quote = quoteOf(text, m);
    return { kind: "cover", level: level === "asked" && SOFTENED.test(quote) ? "optional" : level, quote };
  }
  return undefined;
}

/** What the posting asks for, in a fixed order; empty when it asks for nothing particular. */
export function applicationAsks(job: { description: string }): Ask[] {
  const text = job.description;
  const out: Ask[] = [];
  const cover = coverAsk(text);
  if (cover) out.push(cover);
  for (const [kind, re] of [["samples", SAMPLES], ["transcript", TRANSCRIPT]] as const) {
    const m = first(text, re);
    if (!m) continue;
    const quote = quoteOf(text, m);
    out.push({ kind, level: SOFTENED.test(quote) ? "optional" : "asked", quote });
  }
  const referees = first(text, REFEREES);
  if (referees) {
    const quote = quoteOf(text, referees);
    if (!LATER.test(quote)) out.push({ kind: "references", level: SOFTENED.test(quote) ? "optional" : "asked", quote });
  }
  for (const re of WORDING) {
    const m = first(text, re);
    if (!m) continue;
    // The condition may sit in the sentence before.
    if (FOR_SOFTWARE.test(text.slice(Math.max(0, m.index - 120), m.index + m[0].length))) continue;
    const quote = quoteOf(text, m);
    // The subject line for asking for an accommodation is not for applications.
    if (/\b(?:accommodat|accessib|disabilit)/i.test(quote)) continue;
    const token = tokenOf(text, m, quote);
    out.push({ kind: "wording", level: "asked", quote, ...(token ? { token, subject: /\bsubject\b/i.test(quote) } : {}) });
    break;
  }
  for (const re of EMAIL) {
    const m = first(text, re);
    if (!m || OTHER_MAIL.test(quoteOf(text, m))) continue;
    out.push({ kind: "email", level: "asked", address: m.groups!.address!, quote: quoteOf(text, m) });
    break;
  }
  return out;
}

/** "Cover letter", "Work samples (optional)", "Email to jobs@example.com". */
export function askLabel(a: Ask): string {
  if (a.kind === "email") return `Application by email to ${a.address}`;
  if (a.kind === "wording") return "Particular wording";
  const name = a.kind === "cover" ? "Cover letter" : a.kind === "samples" ? "Work samples or links" : a.kind === "references" ? "References" : "Transcript";
  if (a.level === "unwanted") return `No ${name.toLowerCase()} wanted`;
  return a.level === "optional" ? `${name} (optional)` : name;
}

/** What to mind when writing the cover note or email for this posting. */
export function coverTips(asks: Ask[]): string[] {
  return asks.flatMap((a) => {
    if (a.kind === "cover" && a.level === "unwanted") return ["The posting says not to send a cover letter."];
    if (a.kind === "email") return [`This application goes by email to ${a.address}; the note can be the email's text.`];
    if (a.kind !== "wording" || !a.token) return [];
    return [a.subject ? `Put “${a.token}” in the email subject line.` : `The posting asks you to include “${a.token}”.`];
  });
}
