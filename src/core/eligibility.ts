// Two conditions a posting can put on who may apply: when you must have graduated, and which spoken
// languages you need. Precision first, with the words that gave each answer. Computed from the
// stored text, so nothing is saved.

export interface GraduationWindow {
  /** First and last month accepted, as YYYY-MM; an absent end is open. */
  from?: string | undefined;
  to?: string | undefined;
  /** False when the posting only prefers it. */
  required: boolean;
  quote: string;
}

export interface LanguageAsk {
  /** Any one of these is enough. */
  anyOf: string[];
  required: boolean;
  quote: string;
}

const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220);
const sentences = (text: string): string[] => text.split("\n").flatMap((l) => l.split(/(?<=[.!?;])\s+(?=[A-Z•])/)).filter((s) => s.trim());
const PREFERRED = /\bprefer(?:red|ably|ence)?\b|\ba plus\b|\bbonus\b|\bnice[- ]to[- ]have\b|\bideal(?:ly)?\b|\badvantage(?:ous)?\b|\bdesired\b|\bhelpful\b|\bnot required\b|\bbeneficial\b|\basset\b|\bdesirable\b|\b(?:strong|big|huge|definite|major) plus\b|^[\s•*–—-]*plus:/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const SEASON = "(?:[Ss]pring|[Ss]ummer|[Ff]all|[Aa]utumn|[Ww]inter)";
const YEAR = "20[1-4]\\d";
/** A month, season or bare year; a month or season may leave the year to the date that follows it. */
const DATE = new RegExp(`\\b(?:(${MONTH}|${SEASON})(?:\\s+(?:of\\s+)?(${YEAR}))?|(${YEAR}))\\b`, "g");

const pad = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** The months a named month, season or year covers. */
function span(name: string | undefined, year: number): [string, string] {
  if (!name) return [pad(year, 1), pad(year, 12)];
  const word = name.toLowerCase().replace(".", "");
  if (word === "spring") return [pad(year, 3), pad(year, 6)];
  if (word === "summer") return [pad(year, 6), pad(year, 9)];
  if (word === "fall" || word === "autumn") return [pad(year, 9), pad(year, 12)];
  if (word === "winter") return [pad(year - 1, 12), pad(year, 3)];
  const m = MONTHS.indexOf(word.slice(0, 3)) + 1;
  return [pad(year, m), pad(year, m)];
}

interface Window {
  from?: string | undefined;
  to?: string | undefined;
  /** Only a year beside "graduates" or "new grad", which a sentence with dates overrides. */
  named?: boolean | undefined;
}

/** The window the text after a graduation word states. */
function datesAfter(tail: string): Window | undefined {
  const found = [...tail.matchAll(DATE)];
  const first = found[0];
  // The date has to belong to the graduation word, with no other figure between them.
  if (!first || first.index > 60 || /\d/.test(tail.slice(0, first.index))) return undefined;
  const lead = tail.slice(0, first.index);
  let second = found[1];
  if (second) {
    const between = tail.slice(first.index + first[0].length, second.index);
    if (!/^\s*,?\s*(?:-|–|—|to|and|or|through|thru|until|&|\/|and\/or)\s*(?:the\s+)?$/i.test(between)) second = undefined;
  }
  const year = (m: RegExpMatchArray | undefined) => Number(m?.[2] ?? m?.[3]) || undefined;
  const y1 = year(first) ?? year(second);
  if (!y1) return undefined;
  const [start, end] = span(first[1], y1);
  if (second) {
    const y2 = year(second);
    if (!y2) return undefined;
    const [, last] = span(second[1], y2);
    return start <= last ? { from: start, to: last } : undefined;
  }
  const after = tail.slice(first.index + first[0].length, first.index + first[0].length + 20);
  if (/\b(?:by|before|no later than|prior to|on or before)\b/i.test(lead) || /^\s*(?:or (?:earlier|before|sooner))\b/i.test(after)) return { to: end };
  if (/\b(?:after|no earlier than|no sooner than|since|from)\b[^.]{0,12}$/i.test(lead) || /^\s*(?:or (?:later|after|beyond)|onwards?|\+)/i.test(after)) return { from: start };
  return { from: start, to: end };
}

/** "graduating", "graduation date", "graduated" and so on; not a "graduate program" or "graduate degree". */
const GRADUATION = /\b(?:graduat(?:ing|ion|ed)|graduate (?:between|in|by|before|after|no)\b|(?:expected|anticipated) to graduate|(?<!(?:entering|incoming) )class of)\b/i;
const NAMED_YEARS = new RegExp(`\\b(${YEAR})(?:\\s*(?:/|or|and|&|-|–)\\s*(${YEAR}))?\\s+(?:new\\s+)?(?:college\\s+|university\\s+)?(?:grads?\\b|graduates\\b)`, "i");
const NEW_GRAD_YEAR = new RegExp(`\\bnew[- ]grad(?:uate)?s?\\b\\s*[,(:–-]?\\s*(${YEAR})(?:\\s*(?:/|or|and|&|-|–)\\s*(${YEAR}))?\\b(?!\\s*(?:start))`, "i");
const RECENT = /\bgraduated\b[^.]{0,30}?\b(?:with)?in the (?:last|past) (\d{1,2}|one|two|three) (months?|years?)\b/i;
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3 };

function windowIn(sentence: string, now: number): Window | undefined {
  const recent = RECENT.exec(sentence);
  if (recent) {
    const n = NUMBERS[recent[1]!.toLowerCase()] ?? Number(recent[1]);
    const d = new Date(now);
    const months = d.getUTCFullYear() * 12 + d.getUTCMonth() - n * (recent[2]!.startsWith("year") ? 12 : 1);
    return { from: pad(Math.floor(months / 12), (months % 12) + 1) };
  }
  const named = NAMED_YEARS.exec(sentence) ?? NEW_GRAD_YEAR.exec(sentence);
  if (named) {
    const years = [named[1], named[2]].filter(Boolean).map(Number);
    return { from: pad(Math.min(...years), 1), to: pad(Math.max(...years), 12), named: true };
  }
  const cue = GRADUATION.exec(sentence);
  if (!cue) return undefined;
  // "graduate between" keeps its "between", "by" or "after" for reading the dates.
  return datesAfter(sentence.slice(cue.index + cue[0].replace(/\s+(?:between|in|by|before|after|no)$/i, "").length));
}

/** Every graduation window the title and description state, widened into one. */
export function findGraduationWindow(text: string, now = Date.now()): GraduationWindow | undefined {
  const found: (GraduationWindow & Window)[] = [];
  for (const sentence of sentences(text)) {
    const w = windowIn(sentence, now);
    if (w) found.push({ ...w, required: !PREFERRED.test(sentence), quote: tidy(sentence) });
  }
  const firm = found.some((f) => f.required) ? found.filter((f) => f.required) : found;
  const pool = firm.some((f) => !f.named) ? firm.filter((f) => !f.named) : firm;
  if (!pool.length) return undefined;
  const from = pool.every((f) => f.from) ? pool.map((f) => f.from!).sort()[0] : undefined;
  const to = pool.every((f) => f.to) ? pool.map((f) => f.to!).sort().at(-1) : undefined;
  // Prefer quoting a sentence over a bare title.
  const quoted = pool.find((f) => /[.!?]$/.test(f.quote)) ?? pool[0]!;
  return { from, to, required: quoted.required, quote: quoted.quote };
}

const monthName = (ym: string) => `${SHORT[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

/** "Dec 2025 to Jun 2026", "May 2026 or earlier". */
export function windowLabel(w: Window): string {
  if (w.from && w.to) return w.from === w.to ? monthName(w.from) : `${monthName(w.from)} to ${monthName(w.to)}`;
  return w.from ? `${monthName(w.from)} or later` : `${monthName(w.to!)} or earlier`;
}

/** The months a profile's graduation date covers: "2026-05", "May 2026" or just "2026". */
export function graduationMonths(own: string | undefined): [string, string] | undefined {
  if (!own) return undefined;
  const iso = /^\s*(20\d\d)-(0[1-9]|1[0-2])(?:-\d\d)?\s*$/.exec(own);
  if (iso) return [`${iso[1]}-${iso[2]}`, `${iso[1]}-${iso[2]}`];
  const words = [...own.replace(/\b[a-z]/g, (c) => c.toUpperCase()).matchAll(DATE)][0];
  const year = Number(words?.[2] ?? words?.[3]);
  return words && year ? span(words[1], year) : undefined;
}

/** True only when the whole of the profile's graduation period falls outside the window. */
export function outsideWindow(own: string | undefined, w: Window): boolean {
  const mine = graduationMonths(own);
  if (!mine) return false;
  return (!!w.from && mine[1] < w.from) || (!!w.to && mine[0] > w.to);
}

const LANGUAGE = "(?:German|French|Spanish|Japanese|Mandarin|Cantonese|Chinese|Korean|Portuguese|Italian|Dutch|Hebrew|Arabic|Hindi|Polish|Swedish|Danish|Norwegian|Finnish|Turkish|Russian|Vietnamese|Thai|Indonesian|Flemish|Greek|Czech|Romanian|Hungarian|Ukrainian|Bengali|Tamil|Telugu|Malay|Tagalog|Urdu|Persian)";
/** One language or several joined by "and" or "or"; English may be among them. */
const LIST = `(?:English\\s*(?:and|&|\\+|/|,)\\s*)?${LANGUAGE}(?:\\s*(?:,|/|and|or|&)\\s*(?:(?:and|or)\\s+)?(?:${LANGUAGE}|English))*`;
const SKILL = "(?:[Ff]luen(?:t|cy)|[Nn]ative(?:[- ]level)?|[Pp]roficien(?:t|cy)|[Bb]usiness[- ](?:level|fluen(?:t|cy))|[Pp]rofessional(?: working)? proficiency|[Bb]ilingual)";
const LANGUAGE_PATTERNS = [
  new RegExp(`\\b${SKILL}(?:\\s+(?:level|proficiency|fluency|communication skills|skills))?(?:\\s+(?:in|with))?(?:\\s+(?:both|written and (?:spoken|verbal)|spoken and written|verbal and written))?(?:\\s+(?:in))?\\s+(?<list>${LIST})\\b`),
  new RegExp(`\\b(?<list>${LIST})(?:\\s+language)?(?:\\s+(?:skills?|proficiency|fluency))?\\s*(?:\\([^)]*\\)\\s*)?(?:is\\s+|are\\s+)?(?:[Rr]equired|[Mm]andatory|[Ee]ssential|a must)\\b`),
  new RegExp(`\\b${SKILL}\\s+(?<list>${LANGUAGE})\\s+(?:speaker|language)\\b`),
  new RegExp(`\\b(?:[Mm]ust|[Aa]ble to|[Aa]bility to)\\s+(?:speak|read and write|communicate in)\\s+(?:fluent\\s+)?(?<list>${LIST})\\b`),
  new RegExp(`\\b(?<list>${LIST})\\s+(?:fluency|proficiency)\\b`),
];
const TITLE_SPEAKING = new RegExp(`\\b(?<list>${LANGUAGE})(?:[- ][Ss]peaking|\\s+[Ss]peaker)\\b`);

const named = (list: string): string[] => [...new Set([...list.matchAll(new RegExp(LANGUAGE, "g"))].map((m) => m[0]))];

const OTHER_PREFERRED = new RegExp(`[,;]\\s*(?:with\\s+)?${LANGUAGE}\\s+(?:is\\s+)?(?:also\\s+(?:preferred|a plus)|a plus)\\b.*$`);

/** The languages besides English the posting asks you to speak. The first line is the title. */
export function findLanguages(title: string, description: string): LanguageAsk[] {
  const found: LanguageAsk[] = [];
  const add = (list: string, required: boolean, quote: string) => {
    const langs = named(list);
    if (!langs.length) return;
    // "German or French" is one ask met by either; "German and French" is two.
    const groups = /\bor\b|\//.test(list.replace(/English\s*\/\s*/g, "")) ? [langs] : langs.map((l) => [l]);
    for (const anyOf of groups) {
      const same = found.find((f) => f.anyOf.join() === anyOf.join());
      if (!same) found.push({ anyOf, required, quote: tidy(quote) });
      else if (required && !same.required) Object.assign(same, { required, quote: tidy(quote) });
    }
  };
  const speaking = TITLE_SPEAKING.exec(title);
  if (speaking) add(speaking.groups!.list!, true, title);
  for (const sentence of sentences(description)) {
    // "..., Spanish also preferred" speaks of another language, apart from the rest of the sentence.
    const other = OTHER_PREFERRED.exec(sentence);
    const main = other ? sentence.slice(0, other.index) : sentence;
    for (const re of LANGUAGE_PATTERNS) {
      const m = re.exec(main);
      if (!m) continue;
      add(m.groups!.list!, !PREFERRED.test(main), sentence);
      break;
    }
    if (other) add(other[0], false, sentence);
  }
  return found;
}

/** Chinese is met by Mandarin or Cantonese, and either of those by "Chinese". */
const COVERS: Record<string, string[]> = { chinese: ["mandarin", "cantonese"], mandarin: ["chinese"], cantonese: ["chinese"] };

export const languageLabel = (ask: LanguageAsk): string => ask.anyOf.join(" or ");

/** Required asks none of the profile's languages meets; nothing when the profile names none. */
export function missingLanguages(own: string | undefined, asks: LanguageAsk[]): LanguageAsk[] {
  const mine = (own ?? "").toLowerCase().split(/[,;/]|\band\b/).map((s) => s.trim().split(/\s|\(/)[0]!).filter(Boolean);
  if (!mine.length) return [];
  const has = (l: string) => [l.toLowerCase(), ...(COVERS[l.toLowerCase()] ?? [])].some((x) => mine.includes(x));
  return asks.filter((a) => a.required && !a.anyOf.some(has));
}
