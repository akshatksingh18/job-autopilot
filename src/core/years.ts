// The years of experience a posting requires. A posting often names several figures: asks that all
// apply ("5+ years of engineering", "1+ years of one tool") count as the highest, choices between
// them ("Bachelor's and 5 years, or Master's and 2") as the lowest, and wishes only when nothing is required.

import { PREFERRED, PREFERRED_HEADING, REQUIRED_HEADING } from "./requirements.ts";

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "5+", "3-5", "5 to 8", "3 and 5", "two (2)", "five or more", then the word years. */
const years = (count: string): string =>
  String.raw`(${count})\)?\s*(?:\+|or more\s|(?:(?:years?|yrs?)\s*)?(?:-|–|—|to|and)\s*(?:${count})\s*\+?)?\s*(?:years?|yrs?)\b`;
const YEARS = years(String.raw`\d{1,2}|${NUMBER_WORDS.join("|")}`);
/** "Less than two years of experience" asks for none. */
const AT_MOST = /\b(?:less than|fewer than|under|up to|no more than)\s*$/i;
const PLAIN = [
  new RegExp(String.raw`(?<![\w.])${years(String.raw`\d{1,2}`)}[^.\n]{0,40}?(?:experience|exp\b|industry|professional|working)`, "gi"),
  // "4+ years of software development", "3-5 years building ..." say it without "experience".
  // "For 10+ years, building ..." is the employer talking about itself.
  /(?<!\b(?:for|past|last)\s(?:over\s)?)\b(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2}\s*\+?)\s*(?:years?|yrs?)\s+(?:of\s+)?(?:(?:hands-on|relevant|professional)\s+)?(?:software|engineering|development|programming|coding|building|developing|designing|shipping)\b/gi,
];
/** Other ways to say it, read only when the plain ones find nothing. */
const LOOSER = [
  // "At least five years of progressive professional experience".
  new RegExp(String.raw`(?<![\w.-])${YEARS}[^.\n]{0,40}?(?:experience|exp\b|industry|professional)`, "gi"),
  // A bullet that opens with it: "- You have 6+ years in site reliability engineering".
  new RegExp(String.raw`(?:^|\n)[^\w\n]*(?:(?:you|we|have|has|bring|hold|with|need|you['’]ve got|you['’]ll have|a|an?|at least|minimum|min\.?|of|requires?|typically|ideally|around|approximately|experience:)\s+)*${YEARS}(?!['’]?\s*(?:ago|old|of (?:employment|service|age|growth|tenure)|in (?:business|a row)|vest))\s+(?:in|of|as|across|with|on|leading|managing|building|writing|operating|running|working|delivering|supporting|designing)\b`, "gi"),
  // "Years of Experience: 12+ years", "Experience: 0-2 years".
  new RegExp(String.raw`\bexperience(?:\s+(?:required|level|needed))?\s*[:–-]\s*(?:at least\s+|minimum\s+)?${YEARS}`, "gi"),
];

/** The employer speaking of itself or its people: "our team has 20 years of ...", "for over 10 years". */
const THEIRS = /\b(?:our|we(?:['’]ve| have)|(?:company|firm|team|founders) (?:with|has|have|of)|combined|collective(?:ly)?|founded|for (?:over|more than|the (?:past|last)))\b[^.\n]*$/i;
/** Words that make the same sentence about you after all. */
const YOURS = /\b(?:you|look(?:ing)?|seek(?:ing)?|need|hiring|candidates?|applicants?|minimum|at least|requires?|must)\b[^.\n]*$/i;
/** "or 4 years of experience in lieu of a degree" stands in for the degree. */
const INSTEAD = /^[^.;\n]{0,160}\bin lieu\b/i;
const ANY_DEGREE = /\b(?:bachelor|master|ph\.?\s?d|doctora|degree|diploma|ged|high school)|\b(?:BS|BA|MS|B\.S|M\.S|BSc|MSc)\b/i;
/** Between two figures of one sentence: what makes the second a choice instead of a further ask. */
const CHOICE = /(?:\bor\b|\/|\||;)[^,.]{0,60}$|\b(?:master|ph\.?\s?d|doctora|senior|staff|principal|lead)\b[^,.]{0,30}$/i;
/** "6 years (4 years with a Ph.D.)". */
const WITH_HIGHER = /^[^,;)]{0,50}\bwith (?:an? )?(?:master|ph\.?\s?d|doctora|MS\b)/i;
const FURTHER = /\b(?:including|include|with at least|of which|plus|and)\b[^,;]{0,25}$/i;

interface Ask {
  n: number;
  required: boolean;
  /** One of several ways to qualify, such as a degree with its own number of years. */
  option: boolean;
}

/** Years the posting requires, ignoring figures above 20; 0 for "0-2 years"; undefined when it names none. */
export function inferMinYears(text: string): number | undefined {
  const plain = asks(text, PLAIN);
  const found = plain.length ? plain : asks(text, LOOSER);
  const required = found.filter((a) => a.required);
  if (!required.length) return found.length ? Math.min(...found.map((a) => a.n)) : undefined;
  const options = required.filter((a) => a.option).map((a) => a.n);
  return Math.max(...required.filter((a) => !a.option).map((a) => a.n), ...(options.length ? [Math.min(...options)] : []));
}

function asks(text: string, patterns: RegExp[]): Ask[] {
  const out: Ask[] = [];
  let wishes = false;
  let afterOr = false;
  for (const line of text.split("\n")) {
    const words = line.trim();
    if (!words) continue;
    const found = figures(line, patterns);
    if (!found.length) {
      if (words.length <= 60 && !/[.!?]$/.test(words)) {
        if (PREFERRED_HEADING.test(words)) wishes = true;
        else if (REQUIRED_HEADING.test(words) || words.endsWith(":")) wishes = false;
      }
      afterOr = /^\W*or\W*$/i.test(words);
      continue;
    }
    const choice = afterOr || /^\W*or\b/i.test(words);
    if (choice && out.length) out.at(-1)!.option = true;
    for (const sentence of sentences(line, found)) {
      out.push({
        n: sentence.n,
        required: !wishes && !PREFERRED.test(sentence.text),
        option: choice || ANY_DEGREE.test(sentence.text) || /\bor\W*$/i.test(words),
      });
    }
    afterOr = /\bor\W*$/i.test(words);
  }
  return out;
}

interface Figure {
  n: number;
  at: number;
  end: number;
}

function figures(line: string, patterns: RegExp[]): Figure[] {
  const found = new Map<number, Figure>();
  for (const re of patterns) {
    for (const m of line.matchAll(re)) {
      const word = m[1]!.toLowerCase();
      const at = m.index + m[0].toLowerCase().indexOf(word);
      const before = line.slice(0, at);
      if ((THEIRS.test(before) && !YOURS.test(before)) || INSTEAD.test(line.slice(m.index + m[0].length))) continue;
      const n = AT_MOST.test(before) ? 0 : NUMBER_WORDS.includes(word) ? NUMBER_WORDS.indexOf(word) + 1 : Number(word);
      if (n <= 20) found.set(at, { n, at, end: m.index + m[0].length });
    }
  }
  return [...found.values()].sort((a, b) => a.at - b.at);
}

/** Each sentence with a figure, and the years it comes to. */
function sentences(line: string, found: Figure[]): { text: string; n: number }[] {
  const out: { text: string; n: number }[] = [];
  let start = 0;
  for (const text of line.split(/(?<=[.!?])\s+(?=[A-Z•])/)) {
    const at = line.indexOf(text, start);
    start = at + text.length;
    const here = found.filter((f) => f.at >= at && f.at < start);
    if (!here.length) continue;
    let n = here[0]!.n;
    for (const [i, f] of here.entries()) {
      if (!i) continue;
      const between = line.slice(here[i - 1]!.at, f.at);
      const choice = (CHOICE.test(between) && !FURTHER.test(between)) || WITH_HIGHER.test(line.slice(f.at));
      n = choice ? Math.min(n, f.n) : Math.max(n, f.n);
    }
    out.push({ text, n });
  }
  return out;
}
