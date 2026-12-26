// What a posting states it needs of you beyond skills and years: a degree, days in the office and
// whether it pays to relocate. Precision first, with the words that gave each answer. Computed from
// the stored text, so nothing is saved.

import type { JobRecord } from "./types.ts";

export type DegreeLevel = "bachelor" | "master" | "phd";

export interface DegreeAsked {
  level: DegreeLevel;
  /** False when the posting only prefers it. */
  required: boolean;
  /** The posting accepts experience instead. */
  orExperience: boolean;
  quote: string;
}

export interface OfficeDays {
  /** The fewest days a week the posting states. */
  days: number;
  /** Worked out from a share of the time ("at least 25% of the time"). */
  about?: true;
  /** The employer's rule for its offices, which a remote job there may not share. */
  general?: true;
  quote: string;
}

export interface Relocation {
  offered: boolean;
  quote: string;
}

export const DEGREE_NAMES: Record<DegreeLevel, string> = { bachelor: "Bachelor's", master: "Master's", phd: "PhD" };
export const DEGREE_RANK: Record<DegreeLevel, number> = { bachelor: 1, master: 2, phd: 3 };

const PHD = [/\bph\.?\s?d\b|\bphds\b|\bdoctorate\b|\bdoctoral degree\b/i];
const MASTER = [
  /\bmaster['’]s\b|\bmasters?\s+(?:degree|of (?:science|engineering|arts))\b|\bmasters\b(?=\s*(?:\/|,|or\b|in\b|degree\b|level\b))|\badvanced degree in\b|\bmaster\b(?=\s*(?:\/|,|or)\s*(?:an? )?ph\.?\s?d)|(?<=\bph\.?\s?d\.?\s*(?:\/|,|or)\s*(?:an? )?)master\b/i,
  // Case-sensitive: "MS" counts only next to words a degree sits beside, so "MS Office" does not.
  /\bM\.S\.|\bM\.?Sc\b|\bM\.?Eng\b|\bMS\b(?=\s*(?:\/|,\s*(?:or\s+)?Ph|(?:or|and)\s|degree\b|in\s))|\bMs\b(?=\s*(?:\/|or)\s*Ph)/,
];
const BACHELOR = [
  /\bbachelor(?:['’]?s)?\b|\b(?:undergraduate|university|college|4[- ]year|four[- ]year) degree\b|\bundergraduate\b(?=\s*(?:\/|or\b|and\b|,\s*(?:post|ph)))/i,
  /\bB\.[SE]\b|\bB\.A\.|\bB\.?Sc\b|\bB\.?Tech\b|\bBS\b(?=\s*(?:\/|\(or higher\)|,\s*(?:or\s+)?(?:MS|Master)|(?:or|and)\s|degrees?\b|in\s))|\bBA\b(?=\s*(?:\/|degree\b|in\s|or B\.?S))/,
];
const LEVEL_PATTERNS: [DegreeLevel, RegExp[]][] = [["bachelor", BACHELOR], ["master", MASTER], ["phd", PHD]];

/** The lowest degree a piece of text names: "BS, MS or PhD" asks for the first. */
function lowestLevel(text: string): DegreeLevel | undefined {
  const named = LEVEL_PATTERNS.find(([, res]) => res.some((re) => re.test(text)))?.[0];
  return named ?? (/\bdegree in\b/i.test(text) ? "bachelor" : undefined);
}

const REQUIREMENT_CUE =
  /\bdegree\b|\brequir|\bmust\b|\bholds?\b|\b(?:have|has) an?\b|\bpursuing\b|\benrolled\b|\bequivalent\b|\bor (?:higher|above)\b|(?:ph\.?d|\bMS\b|\bBS\b|\bM\.S\.|\bB\.S\.|master['’]?s|bachelor['’]?s)[^\n]{0,30}?\bin\b|^[\s•*–—-]*(?:an? )?(?:ph\.?d|MS|BS|M\.S|B\.S|MSc|BSc|master['’]?s|bachelor['’]?s|(?:master|bachelor) of)\b/i;
/** Sentences about the people already there, or about not needing a degree. */
const NOT_A_REQUIREMENT =
  /\bour (?:team|founders|researchers|engineers|staff)\b|\bteam (?:of|includes|comprises)\b|\bfounded by\b|\b(?:work|collaborat|partner)(?:e|es|ing)? (?:closely )?(?:with|alongside)\b|\bno (?:\w+ )?degree\b|\bdegree (?:is )?not (?:required|necessary)\b|\b(?:don['’]t|do not) (?:need|require) (?:a |an )?(?:\w+ )?degree\b|\bwe welcome\b|\bplans? to attend\b|\b(?:source|sourcing|attract|attracting|recruiters)\b|\bfocus on ph\.?d\b|https?:\/\//i;
export const PREFERRED = /\bprefer(?:red|ably|ence)?\b|\ba plus\b|\bbonus\b|\bnice[- ]to[- ]have\b|\bideal(?:ly)?\b|\badvantage(?:ous)?\b|\bdesired\b|\boptional\b|\bhelpful\b|\bnot required\b/i;
const OR_EXPERIENCE =
  /\bor (?:equivalent|comparable)\b|\bequivalen(?:cy|ce) of (?:education|experience)\b|\bequivalent (?:combination|mix) of\b|\b(?:combination|mix) of education and\b|\bor (?:similar |related |relevant )?(?:practical |professional |work |industry )(?:experience)\b|\bequivalent (?:practical |professional |work |industry |relevant )?experience\b|\bin lieu of\b|\bor (?:have )?(?:an? )?(?:equivalent|comparable|(?:\w+ )?(?:research|faculty|industry) experience)\b|\bequivalent track record\b|\bor (?:you(?:['’]re| are) )?self-(?:made|taught)\b|\bexceptional candidates? from (?:an? )?(?:other|different) backgrounds?\b|\bor \d+(?:\s*[–-]\s*\d+)?\+?\s*(?:years?|yrs?)\b|\bin industry or\b/i;
const EXPERIENCE_ACCEPTED = /\bequivalent (?:\w+ )?experience (?:will be |is |may be )?(?:also )?(?:considered|accepted|welcome)/i;
export const PREFERRED_HEADING = /prefer|nice[- ]to[- ]have|bonus|plus points|extra credit|stand out/i;
export const REQUIRED_HEADING = /requirements?|qualifications?|what you(?:['’]?ll)? (?:need|bring)|must[- ]haves?|you have|about you|who you are|minimum|basic/i;

const WISH_ASIDE = new RegExp(String.raw`\s*\((?!preferred\))(?:(?!\d)[^()])*?(?:${PREFERRED.source})(?:(?!\d)[^()])*\)`, "gi");
const WISH_TAIL = /[,;]\s*(?:preferably|ideally)\b[^\d]*$/i;
/** A sentence without its side wishes: "5+ years with AWS (GCP is a plus)", "a degree, preferably in maths". */
export const withoutSideWishes = (text: string): string => text.replace(WISH_ASIDE, "").replace(WISH_TAIL, "");

const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220);

/** Sentences and bullets, without breaking after "B.S." or "Ph.D.". */
function clauses(line: string): string[] {
  return line
    .split(/(?<![A-Z]\.|Ph\.D\.)(?<=[.!?;])\s+(?=[A-Z•])/)
    // "Bachelor's required, Master's preferred" says two different things.
    .flatMap((s) => (/\brequired,/i.test(s) && PREFERRED.test(s) ? s.split(/(?<=\brequired),\s*/i) : [s]));
}

/** The degree the posting requires, or failing that the one it prefers. */
export function findDegree(text: string): DegreeAsked | undefined {
  const found: DegreeAsked[] = [];
  let section: "required" | "preferred" | undefined;
  for (const line of text.split("\n")) {
    const heading = line.trim();
    if (heading && heading.length <= 60 && !/[.!?]$/.test(heading) && !lowestLevel(heading)) {
      if (PREFERRED_HEADING.test(heading)) section = "preferred";
      else if (REQUIRED_HEADING.test(heading)) section = "required";
      else if (heading.endsWith(":")) section = undefined;
    }
    for (const clause of clauses(line)) {
      const main = withoutSideWishes(clause);
      const asked = lowestLevel(main) ? main : clause;
      const level = lowestLevel(asked);
      if (!level || NOT_A_REQUIREMENT.test(clause) || (!section && !REQUIREMENT_CUE.test(clause) && !PREFERRED.test(clause))) continue;
      const required = /\bnot required\b/i.test(asked) ? false : /\brequired\b/i.test(asked) && !PREFERRED.test(asked) ? true : !PREFERRED.test(asked) && section !== "preferred";
      found.push({ level, required, orExperience: OR_EXPERIENCE.test(clause), quote: tidy(clause) });
    }
  }
  const pool = found.some((f) => f.required) ? found.filter((f) => f.required) : found;
  const best = [...pool].sort((a, b) => DEGREE_RANK[a.level] - DEGREE_RANK[b.level])[0];
  if (!best) return undefined;
  const orExperience = pool.some((f) => f.level === best.level && f.orExperience) || EXPERIENCE_ACCEPTED.test(text);
  return { ...best, orExperience };
}

/** The highest degree in a profile's own words, such as "Master of Science" or "B.Tech". */
export function degreeLevel(own: string | undefined): DegreeLevel | undefined {
  if (!own) return undefined;
  if (/ph\.?\s?d|doctor/i.test(own)) return "phd";
  if (/master|\bm\.?\s?(?:s|sc|eng|tech|a|ba)\b\.?/i.test(own)) return "master";
  if (/bachelor|\bb\.?\s?(?:s|sc|e|eng|tech|a)\b\.?/i.test(own)) return "bachelor";
  return undefined;
}

const COUNT = "(?:[1-5]|one|two|three|four|five)";
const WEEKLY = "[\\s-]*(?:(?:a|per|each|every|of the|/)[\\s-]*(?:week|wk)|weekly)";
const DAYS = `\\b(?<![\\d.,$-])(?<n>${COUNT})(?:\\s*(?:-|–|to|or)\\s*${COUNT})?\\s*(?:\\+|x|or more)?[\\s-]*days?`;
/** Not a visit, an interview or a perk. */
const NOT_A_ROUTINE = "(?!\\s*(?:interview|visit|trial|workshop|event|training|onboarding|loop|trip|a month|per month|a quarter|per quarter|a year|per year|every other))";
const PLACE = "(?:\\boffices?\\b|\\bpresence in our\\b|\\bon-?site\\b|\\bin[- ]person\\b)";
/** "In-office lunch (5 days per week)" is a perk. */
const NOT_A_PERK = "(?!\\s*(?:lunch|meal|breakfast|dinner|snack|gym|perk))";
const NOT_REMOTE = "(?!\\s*(?:of )?(?:remote|from home|working from home|wfh))";
const TIMES = `\\b(?<![\\d.,$-])(?<n>once|twice|${COUNT}(?:\\s*(?:-|–|to|or)\\s*${COUNT})?\\s*(?:x|times)(?=[\\s/]))${WEEKLY}`;
const OFFICE_PATTERNS = [
  new RegExp(`${DAYS}${WEEKLY}${NOT_REMOTE}[^.\\n]{0,60}?${PLACE}`, "i"),
  new RegExp(`(?:${PLACE}|\\bhybrid\\b)${NOT_A_PERK}[^.\\n]{0,60}?${DAYS}${WEEKLY}${NOT_REMOTE}`, "i"),
  new RegExp(`${DAYS}(?:${WEEKLY})?\\s+(?:in|at|from)\\s+(?:(?:the|our)\\s+(?:[\\w-]+\\s+){0,3})?office\\b${NOT_A_ROUTINE}`, "i"),
  // "4 days onsite/week", "2 days in office", "five-day in-office role".
  new RegExp(`(?!\\b(?:1|one)[\\s-]*day\\b)${DAYS}\\s+(?:in[- ](?:the[- ])?office|on-?site|in[- ]person)\\b${NOT_A_ROUTINE}`, "i"),
  // "3 in-office days per week", "three office days each week".
  new RegExp(`\\b(?<![\\d.,$-])(?<n>${COUNT})\\s+(?:(?:in[- ])?office|on-?site|in[- ]person)\\s+days?${WEEKLY}`, "i"),
  // "In-office 4 days", "Onsite: 5 days".
  new RegExp(`(?:^|\\n|[|(,;])[\\s•*–-]*(?:hybrid|in[- ]office|on-?site)\\s*[:(,–-]?\\s*${DAYS}${NOT_REMOTE}${NOT_A_ROUTINE}(?=\\s*(?:[|),.;/\\n]|$|in\\b))`, "i"),
  // "in the office twice a week", "commute to our office at least 3 times per week", "hybrid (2x/week in office)".
  new RegExp(`(?:${PLACE}|\\bhybrid\\b)${NOT_A_PERK}[^.\\n]{0,40}?${TIMES}`, "i"),
  new RegExp(`${TIMES}\\s+(?:in|at|from)\\s+(?:(?:the|our)\\s+)?office\\b`, "i"),
];
const WEEKDAY = "(?:mon|tues|wednes|thurs|fri)days?";
const WEEKDAYS = `(?<list>\\b${WEEKDAY}(?:\\s*(?:,|&|-|–|\\band\\b|\\bto\\b|\\bthrough\\b)\\s*(?:and\\s+)?${WEEKDAY})+)`;
/** "from our offices on Mondays, Tuesdays and Thursdays", "based in our office Monday to Friday", "Monday - Wednesday in office". */
const WEEKDAY_PATTERNS = [
  new RegExp(`(?:\\boffices?\\b(?!\\s+hours)|\\bin[- ]office\\b|\\bin[- ]person\\b)${NOT_A_PERK}${NOT_A_ROUTINE}(?:(?!especially)[^.\\n]){0,40}?${WEEKDAYS}`, "i"),
  new RegExp(`${WEEKDAYS}\\s+in\\s+(?:the\\s+)?office\\b(?!\\s+hours)`, "i"),
];
/** "in one of our offices at least 25% of the time", "at least 60% of the work week in the office". */
const SHARE = /\boffices?\s+(?:for\s+)?(?:at least\s+|around\s+|about\s+)?(\d{2,3})%\s+of\s+the\s+time\b|\b(\d{2,3})%\s+of\s+the\s+(?:work\s+)?week\s+in\s+(?:the|our)\s+office\b/gi;
const WORDS: Record<string, number> = { once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5 };

export function findOfficeDays(text: string): OfficeDays | undefined {
  for (const re of OFFICE_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const n = /^\w+?(?=x|\W|$)/.exec(m.groups!.n!.toLowerCase())![0];
    return { days: WORDS[n] ?? Number(n), quote: tidy(m[0]) };
  }
  for (const re of WEEKDAY_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const named = m.groups!.list!.toLowerCase().match(/mon|tue|wed|thu|fri/g)!.map((d) => ["mon", "tue", "wed", "thu", "fri"].indexOf(d));
    const range = named.length === 2 && !/,|&|\band\b/i.test(m.groups!.list!);
    return { days: range ? Math.abs(named[1]! - named[0]!) + 1 : new Set(named).size, quote: tidy(m[0]), general: true };
  }
  // The highest share: a job's own "75% of the time" stands beside the employer's general 25%.
  const share = [...text.matchAll(SHARE)].map((m) => ({ part: Number(m[1] ?? m[2]), quote: tidy(m[0]) })).sort((a, b) => b.part - a.part)[0];
  return share && share.part <= 100 ? { days: Math.max(1, Math.round(share.part / 20)), quote: share.quote, about: true, general: true } : undefined;
}

/** "3 days a week", "About 1 day a week". */
export const officeDaysText = (o: OfficeDays): string => `${o.about ? "About " : ""}${o.days} day${o.days === 1 ? "" : "s"} a week`;

/**
 * Days a week a job needs at the workplace: none when remote, the posting's own figure when it
 * states one, five when it is plainly onsite, otherwise unknown.
 */
export function officeDaysNeeded(job: Pick<JobRecord, "remote" | "workplace" | "description">): number | undefined {
  if (job.remote) return 0;
  return findOfficeDays(job.description)?.days ?? (job.workplace === "onsite" ? 5 : undefined);
}

const PACKAGE = "(?:\\s+(?:assistance|support|package|benefits?|bonus|stipend|reimbursement|expenses|costs))?";
const NO_RELOCATION = new RegExp(
  `\\bno relocation\\b|\\brelocation${PACKAGE}\\s+(?:(?:is|are|will)\\s+)?(?:not|isn['’]t|aren['’]t)\\s+(?:be\\s+)?(?:available|offered|provided|supported|covered)` +
    "|\\b(?:do not|don['’]t|does not|cannot|can['’]t|unable to|not able to|will not|won['’]t)\\s+(?:offer|provide|support|pay for|cover|assist with)\\b[^.\\n]{0,30}?\\brelocation\\b" +
    "|\\bnot eligible for relocation\\b",
  "i",
);
const YES_RELOCATION = new RegExp(
  "\\brelocation\\s+(?:assistance|support|package|bonus|stipend|reimbursement|expense coverage)\\b|\\brelocation\\s+(?:is\\s+)?(?:available|offered|provided|covered)\\b" +
    "|\\b(?:we\\s+(?:offer|provide|cover)|offers?|provides?)\\b[^.\\n]{0,30}?\\brelocation\\b" +
    "|\\b(?:we\\s+can|will|['’]ll)\\s+(?:help\\s+you\\s+relocate|sponsor\\s+you\\s+for\\s+relocation)\\b",
  "i",
);

export function findRelocation(text: string): Relocation | undefined {
  const no = NO_RELOCATION.exec(text);
  const hit = no ?? YES_RELOCATION.exec(text);
  return hit ? { offered: !no, quote: tidy(hit[0]) } : undefined;
}
