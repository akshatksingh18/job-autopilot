// The years of experience a posting requires. A posting often names several figures: asks that all
// apply ("5+ years of engineering", "1+ years of one tool") count as the highest, choices between
// them ("Bachelor's and 5 years, or Master's and 2") as the lowest, and wishes only when nothing is required.

import { PREFERRED, PREFERRED_HEADING, REQUIRED_HEADING, withoutSideWishes } from "./requirements.ts";

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "5+", "4.5+", "3-5", "5 to 8", "3 and 5", "two (2)", "[7+]", "five or more", "15+ total", then the word years. */
const years = (count: string, half = ""): string =>
  String.raw`(${count})${half}\)?\s*(?:\+|plus\s|or more\s|(?:(?:years?|yrs?)\s*)?(?:-|–|—|to|and)\s*(?:${count})\s*\+?)?\]?\s*(?:(?:total|overall|combined)\s+)?(?:year\(s\)|(?:years?|yrs?)\b)`;
/** Half years are rounded down: "4.5+ years". */
const YEARS = years(String.raw`\d{1,2}|${NUMBER_WORDS.join("|")}`, String.raw`(?:\.\d)?`);
/** "(not including internships)" may stand right after the figure. */
const ASIDE = String.raw`(?:\s*\([^)\n]{0,60}\))?`;
/** Words before the figure that still open the line: "You have at least", "Typically". */
const OPENERS = String.raw`(?:(?:you|we|have|has|bring|hold|with|need|you['’]ve got|you['’]ll have|a|an?|at least|minimum|min\.?|of|requires?|typically|usually|ideally|around|about|roughly|approximately|over|more than|experience:)\s+)*`;
/** "Security foundation: 5+ years in ...", but not "Vesting: 4 years with a cliff". */
const LABEL = String.raw`(?:(?![^:\n]*\b(?:vest|sabbatical|leave|equity|stock|option|tenure|benefit|term|runway|year))[^:\n]{2,60}:\s+)?`;
/** What follows a figure that is about experience: "in", "as", "managing", "for Senior Manager". */
const AFTER = String.raw`\s+(?:(?:combined|total|either)\s+)?(?:in|of|as|across|with|on|at|using|(?:\w+ly\s+)?(?!during|following|pending|according|spring)\w+ing|for (?:an? )?(?:analyst|associate|junior|mid|senior|staff|manager|director))\b`;
/** Years that are not experience: "4 years ago", "3 years in business", "5 years of employment". */
const NOT_THESE = String.raw`(?!['’]?\s*(?:ago|old|of (?:employment|service|age|growth|tenure)|in (?:a row|business\s*(?:[.,;)]|$))|vest))`;
/** "Less than two years of experience" asks for none. */
const AT_MOST = /\b(?:less than|fewer than|under|up to|no more than)\s*$/i;
const PLAIN = [
  new RegExp(String.raw`(?<![\w.])${years(String.raw`\d{1,2}`)}${ASIDE}[^.\n]{0,40}?(?:experience|exp\b|industry|professional|working)`, "gi"),
  // "4+ years of software development", "3-5 years building ..." say it without "experience".
  // "For 10+ years, building ..." is the employer talking about itself.
  /(?<!\b(?:for|past|last)\s(?:over\s)?)\b(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2}\s*\+?)\s*(?:years?|yrs?)\s+(?:(?:of|in)\s+)?(?:(?:hands-on|relevant|professional)\s+)?(?:software|engineering|development|programming|coding|building|developing|designing|shipping)\b/gi,
];
/** Other ways to say it, read only when the plain ones find nothing. */
const LOOSER = [
  // "At least five years of progressive professional experience".
  new RegExp(String.raw`(?<![\w.-])${YEARS}[^.\n]{0,40}?(?:experience|exp\b|industry|professional)`, "gi"),
  // A bullet or sentence that opens with it: "- You have 6+ years in site reliability engineering".
  new RegExp(String.raw`(?:^[^\w\n]*${LABEL}|[.!?]\s+)${OPENERS}(?:[a-z]+\s+\()?${YEARS}${NOT_THESE}${ASIDE}${AFTER}`, "gi"),
  // "You'll fit if you have 6+ years in DevOps".
  new RegExp(String.raw`\byou(?:['’]ve| have)\s+(?:(?:got|at least|over|more than)\s+)?${YEARS}${NOT_THESE}${ASIDE}${AFTER}`, "gi"),
  // "An experienced recruiter with 5+ years at a search firm".
  new RegExp(String.raw`\bwith\s+\+?(?:(?:at least|over|more than|about|around|roughly|approximately)\s+)?${YEARS}${NOT_THESE}${ASIDE}${AFTER}`, "gi"),
  // "Proven experience (typically 5+ years) in data center planning".
  new RegExp(String.raw`\b(?:experienced?|expertise|background|track record|leader(?:ship)?)\b[^.\n(]{0,80}\((?:(?:typically|usually|ideally|around|about|approximately|roughly|at least|minimum|preferably)\s+)*${YEARS}[^)\n]{0,40}\)`, "gi"),
  // "Overall experience of 4+ years, with at least 2 years in ...".
  new RegExp(String.raw`\bexperience of\s+(?:(?:at least|over|more than|minimum)\s+)?${YEARS}`, "gi"),
  // "Python: 3 years (Required)".
  new RegExp(String.raw`^[^:\n]{2,60}:\s+${YEARS}\s*\((?:required|preferred)\)`, "gi"),
  // "Years of Experience: 12+ years", "Experience: 0-2 years", "Exp: 3-5yrs".
  new RegExp(String.raw`\b(?:experience|exp)(?:\s+(?:required|level|needed))?\s*[:–-]\s*(?:at least\s+|minimum\s+)?${YEARS}`, "gi"),
  // "10+ YoE (post-BS/MS) in a product-focused role", "Software Engineer (~3 YOE)".
  /(?<![\w.-])(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?yoe\b/gi,
  // "... and a minimum of 6+ years in electrical engineering", "including at least 2 years leading a team".
  new RegExp(String.raw`\b(?:(?:with|and)\s+an?\s+minimum of|at least)\s+${YEARS}${NOT_THESE}${ASIDE}${AFTER}`, "gi"),
  // "Strong backend skills with Python, typically 5+ years", "senior experience, often around 8+ years of relevant work".
  new RegExp(String.raw`,\s+(?:typically|usually|often|ideally|preferably)\s+(?:(?:around|about|at least|more than|over)\s+)?${YEARS}${NOT_THESE}`, "gi"),
  // "Senior engineers (8+ years) who ...", "Ruby (5+ years, expert-level)", "Python or Go [3yrs]".
  /[(\[](\d{1,2})\s*\+\s*(?:years?|yrs?)\b[^)\]\n]{0,30}[)\]]/gi,
  /\[(\d{1,2})\s*(?:years?|yrs?)\]/gi,
  // "Experienced in 6+ years of direct sales", "Looking for 5-8 yrs B2B marketing".
  new RegExp(String.raw`\b(?:experienced? in|looking for)\s+(?:at least\s+)?${YEARS}${NOT_THESE}`, "gi"),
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
        required: !wishes && !PREFERRED.test(withoutSideWishes(sentence.text)),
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
  // Every pattern needs the word, and most lines do not have it.
  if (!/year|yr|yoe/i.test(line)) return [];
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
