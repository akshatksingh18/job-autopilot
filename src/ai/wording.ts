// Wording checks on Claude's drafts: a resume line or claim that makes the candidate's part bigger than their own
// text does, phrases every cover note uses, blanks left to fill in, and sentences already sent to another employer.

import { normalizeForMatch } from "./evidence.ts";

/** Words that claim a bigger part, and what the original may say for them to be fair. */
const PARTS: { says: RegExp; fair: RegExp }[] = [
  {
    says: /\b(?:led|headed|directed|managed|managing|oversaw|overseeing|supervised|supervising|spearheaded|spearheading|leading (?=an?\b|the\b|\d))/gi,
    fair: /\b(?:led|lead(?:s|er|ing|ership)?|head(?:ed|ing)?|direct(?:ed|ing|or)|manag\w+|overs(?:aw|ee\w*)|supervis\w+|spearhead\w*|ran|run|running|in charge|chair\w*)\b/i,
  },
  { says: /\b(?:owned|owning|took ownership)\b/gi, fair: /\b(?:own(?:s|ed|er|ing|ership)?|led|ran|sole(?:ly)?|responsible|in charge|managed|end[- ]to[- ]end)\b/i },
  { says: /\barchitect(?:ed|ing)\b/gi, fair: /\b(?:architect\w*|design\w*)\b/i },
  { says: /\b(?:founded|pioneered|invented)\b/gi, fair: /\b(?:(?:co-?)?found(?:ed|er|ing)|pioneer\w*|invent\w*|first|started|launched|created)\b/i },
  { says: /\b(?:mentored|mentoring|coached|coaching)\b/gi, fair: /\b(?:mentor\w*|coach\w*|taught|teach\w*|train\w*|onboard\w*|guid(?:ed|ing))\b/i },
  { says: /\b(?:single-?handedly|solely|on my own|by myself)\b/gi, fair: /\b(?:single-?handed\w*|sole(?:ly)?|alone|on my own|by myself|independent\w*|only)\b/i },
];

const CO = String.raw`co-?(?:led|wrote|authored|built|founded|designed|developed|created|owned|managed|ran)`;
/** Words that say someone else did part of it, and any of the words that still say so. */
const SHARED: { said: RegExp; still: RegExp }[] = [
  {
    said: new RegExp(String.raw`(?:^|[.;]\s+)(?:i\s+)?(?:\w+ly\s+)?(helped|assisted|contributed|participated|supported|${CO})\b`, "i"),
    still: new RegExp(String.raw`\b(?:help(?:ed|ing)|assist(?:ed|ing)|contribut(?:ed|ing|or)|participat(?:ed|ing)|support(?:ed|ing)|${CO}|part of|with|alongside|together)\b`, "i"),
  },
  { said: /\b(under (?:the )?(?:supervision|guidance|direction)|(?:as )?part of an? [^.;,]{0,40}?team)\b/i, still: /\b(?:under|team|with|alongside|together|help(?:ed|ing))\b/i },
  { said: /(?:^|[.;]\s+)(?:i\s+)?((?:closely\s+)?(?:collaborated|partnered|worked) with)\b/i, still: /\b(?:with|alongside|together|team\w*|partner\w*|collaborat\w*|across)\b/i },
];

/** Where `proposed` gives the candidate a bigger part than `original` does. */
export function overstates(original: string, proposed: string): string[] {
  if (original === proposed) return [];
  const out: string[] = [];
  for (const { says, fair } of PARTS) {
    const said = proposed.match(says)?.[0]?.trim().toLowerCase();
    if (said && !fair.test(original)) out.push(`says “${said}”, which your own text does not`);
  }
  for (const { said, still } of SHARED) {
    const m = said.exec(original);
    if (m && !still.test(proposed)) out.push(`leaves out “${m[1]!.toLowerCase()}”`);
  }
  return out;
}

/** The sentence of `source` a quote was taken from, or the quote itself when it spans several. */
export function sentenceWith(source: string, quote: string): string {
  const q = normalizeForMatch(quote);
  return (q && source.split(/\n+|(?<=[.!?])\s+/).find((s) => normalizeForMatch(s).includes(q))) || quote;
}

const STOCK = [
  /\bI(?:['’]m| am) writing to (?:express|apply|convey)\b/gi,
  /\bI(?:['’]m| am) (?:very |truly |so )?(?:excited|thrilled|eager|delighted) to (?:apply|submit|bring|join|express|contribute)\b/gi,
  /\b(?:deeply |truly )?passionate about\b/gi,
  /\bproven track record\b/gi,
  /\b(?:perfect|ideal|great|strong|natural) fit\b/gi,
  /\bhit the ground running\b/gi,
  /\bteam player\b/gi,
  /\bresults[- ](?:driven|oriented)\b/gi,
  /\b(?:look|looking) forward to (?:hearing from you|the opportunity)\b/gi,
  /\bresonates? (?:deeply |strongly )?with (?:me|my)\b/gi,
  /\baligns? (?:perfectly|seamlessly|closely) with\b/gi,
  /\bunique (?:blend|combination|mix) of\b/gi,
  /\bleverag(?:e|ing) my\b/gi,
  /\bvaluable (?:asset|addition)\b/gi,
  /\bfast-paced environment\b/gi,
];

/** Phrases most cover notes use, except those the user wrote in a letter of their own. */
export function stockPhrases(text: string, own = ""): string[] {
  const mine = normalizeForMatch(own);
  const found = STOCK.flatMap((re) => text.match(re) ?? []).map((p) => p.trim());
  return [...new Map(found.map((p) => [normalizeForMatch(p), p])).entries()].filter(([key]) => !mine.includes(key)).map(([, p]) => p);
}

/** Blanks left to fill in: "[Company]", "{{role}}", "<Company Name>". */
export function blanksIn(text: string): string[] {
  return [...new Set(text.match(/\[[A-Za-z][^\]\n]{1,40}\](?!\()|\{\{?[^}\n]{2,40}\}?\}|<[A-Za-z][A-Za-z ]{2,40}>/g) ?? [])];
}

export interface SentNote {
  company: string;
  text: string;
}

const LONG_ENOUGH = 8;
/** Sentences of at least eight words by their even form, with the employer's name, or the blank for it, taken out. */
function sentences(text: string, company: string): Map<string, string> {
  const out = new Map<string, string>();
  const name = normalizeForMatch(company).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const gone = new RegExp(String.raw`\[[^\]]+\]|\{+[^}]+\}+${name ? String.raw`|(?<!\w)${name}(?!\w)` : ""}`, "g");
  for (const s of text.split(/\n+|(?<=[.!?])\s+/)) {
    if (s.trim().split(/\s+/).length < LONG_ENOUGH) continue;
    out.set(normalizeForMatch(s).replace(gone, "*"), s.trim());
  }
  return out;
}

/** Sentences of a note that an earlier note to another employer already used, except the user's own letter's. */
export function reusedSentences(note: SentNote, earlier: SentNote[], own = ""): { sentence: string; company: string }[] {
  const mine = sentences(own, "");
  const sent = new Map<string, string>();
  for (const e of earlier) if (e.company !== note.company) for (const key of sentences(e.text, e.company).keys()) sent.set(key, e.company);
  return [...sentences(note.text, note.company)].flatMap(([key, sentence]) => {
    const company = sent.get(key);
    return company && !mine.has(key) ? [{ sentence, company }] : [];
  });
}
