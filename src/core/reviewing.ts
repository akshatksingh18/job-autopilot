// Small things a posting says about how it handles applicants: that it reads applications as they
// arrive, how soon it replies, that it hires at several levels, the hours it asks you to keep, that an
// interview is in person, and that the pay shown includes commission. Read from the stored text with
// the sentence that says so, never saved.

import type { JobRecord, Level } from "./types.ts";

const sentences = (text: string): string[] =>
  text
    .split(/\n|(?<=[.!?])\s+(?=[A-Z<“"])/)
    .map((s) => s.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " ").replace(/^[\s•*·–—-]+/, "").trim())
    .filter((s) => s.length > 8 && s.length < 500);

const ROLLING = /\b(?:applications?|resumes?|résumés?|interns?)\b[^.]{0,60}\bon a rolling basis\b/i;
const EARLY = /\b(?:encouraged? (?:you )?to apply early|early applications? (?:is|are) (?:strongly )?encouraged|apply early)\b/i;

/** The posting says applications are read as they come in, or asks for early ones. */
export function readAsTheyArrive(description: string): string | undefined {
  if (!/rolling basis|apply early|early application/i.test(description)) return undefined;
  return sentences(description).find((s) => ROLLING.test(s) || EARLY.test(s));
}

const IN_PERSON = /\b(?:in[- ]person|on-?site|face[- ]to[- ]face)\b/i;
const FOR_YOU = /\b(?:(?:applicants?|candidates?) (?:who|may|will|must)|you(?:['’]ll| will| may)|interviews?\b[^.]{0,40}\bmay be held|includes? (?:one|an?)|rounds?|you['’]re invited)\b/i;
/** Someone else's interviews: a recruiting duty. */
const DUTY = /^(?:coordinat|schedul|support|manag|host|greet|facilitat|provid|act|serve|own|lead|partner|handl|deliver|experience)|\b(?:logistics|you(?:['’]ll| will) (?:be (?:primarily )?responsible|own|manage|host|coordinate|schedule|support)|greet candidates|host candidates|experience (?:for|with)|interview guides|this team|this is a)\b/i;

/** The posting says an interview is, or may be, in person. */
export function inPersonInterview(description: string): string | undefined {
  if (!/in[- ]person|on-?site|face[- ]to[- ]face/i.test(description)) return undefined;
  return sentences(description).find((s) => {
    const near = /\binterviews?\b/i.test(s) && IN_PERSON.test(s.replace(/\bvirtual (?:and |or )?on-?site\b/gi, ""));
    return near && FOR_YOU.test(s) && !DUTY.test(s);
  });
}

const ON_TARGET = /\bOTE\b|\bon[- ]target earnings\b|\bcommissions?\b/i;

/** The sentence giving the shown pay as on-target earnings; a general line about sales roles is no such sentence. */
export function payWithCommission(job: Pick<JobRecord, "salary" | "description">): string | undefined {
  const figures = [job.salary?.min, job.salary?.max].filter((v): v is number => !!v && v >= 1000);
  if (!figures.length || !ON_TARGET.test(job.description)) return undefined;
  const says = (s: string, v: number) => s.includes(v.toLocaleString("en-US")) || (v % 1000 === 0 && new RegExp(`\\b${v / 1000}\\s?k\\b`, "i").test(s));
  return sentences(job.description).find((s) => ON_TARGET.test(s) && figures.some((v) => says(s, v)) && !/\bfor (?:sales|commissionable) roles\b|\bbefore commissions?\b|\bif (?:applicable|eligible)\b/i.test(s));
}

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const REPLY = /\b(?:get back to you|be in touch|respond to (?:you|your application|all applications|every application)|repl(?:y|ies) to (?:you|your application|all applications|every application)|review your application|let you know|hear (?:back )?from us|you(?:['’]ll| will)(?: \w+)? hear back)\b[^.]{0,80}?\bwithin (?:the next )?(?:\w+ \()?(?<n>\d{1,2}|one|two|three|four|five|six|seven|ten)\)? (?<unit>business days?|working days?|days?|weeks?)\b/i;
/** After an interview or a request, not after applying. */
const LATER_REPLY = /\b(?:after|following) (?:the|your|each|an?) (?:\w+ )?(?:interview|call|assessment|visit)|\baccommodation|\bcustomers?\b/i;

export interface ReplyPromise {
  /** Calendar days, with business days counted as five a week. */
  days: number;
  /** "5 business days", as the posting puts it. */
  label: string;
  quote: string;
}

/** How soon the posting says you will hear back after applying. */
export function replyPromise(description: string): ReplyPromise | undefined {
  if (!/\bwithin\b/i.test(description)) return undefined;
  for (const s of sentences(description)) {
    const g = LATER_REPLY.test(s) ? undefined : REPLY.exec(s)?.groups;
    if (!g) continue;
    const count = NUMBERS[g.n!.toLowerCase()] ?? Number(g.n);
    const unit = g.unit!.toLowerCase();
    const days = unit.startsWith("week") ? count * 7 : /^(?:business|working)/.test(unit) ? Math.ceil((count * 7) / 5) : count;
    if (days) return { days, label: `${count} ${unit}`, quote: s };
  }
  return undefined;
}

const HIRING = "(?:(?:we(?:['’]re| are)|is|are) (?:currently |also |actively )?(?:hiring|recruiting|looking for|open to|considering)|open to hiring|we welcome (?:candidates|applicants|applications)|role (?:is )?open|hiring (?:multiple|several) positions)";
const LEVEL_WORD = "(?:intern|junior|entry|mid|senior|staff|principal|lead)";
const AT_LEVELS = new RegExp(
  `\\b${HIRING}\\b[^.]{0,120}?\\b(?:(?:multiple|various|different|several|all|a range of|a variety of)(?: experience| seniority)? levels\\b|${LEVEL_WORD}(?:[- ]level)?(?:, ${LEVEL_WORD}(?:[- ]level)?)*,? (?:and|or|to|through) ${LEVEL_WORD}[- ]levels?\\b)`,
  "i",
);
/** The levels are those of people the job works with, manages or recruits. */
const OTHERS_LEVELS = /\b(?:communicat|influenc|stakeholder|manag(?:e|ing) (?:people|engineers|teams)|mentor|coach|ability to|experience (?:in|with|managing)|able to|audiences?|customers? (?:at|with|across))\w*/i;

const WORD_LEVEL: Record<string, Level> = { intern: "intern", junior: "entry", entry: "entry", mid: "mid", senior: "senior", staff: "staff", lead: "staff", principal: "principal" };

export interface HiringLevels {
  /** The levels named; empty when the posting only says there are several. */
  levels: Level[];
  quote: string;
}

/** The posting says the same opening is hired at more than one level, whatever its title says. */
export function hiringLevels(description: string): HiringLevels | undefined {
  const lines = description.split("\n").filter((l) => /\blevels?\b/i.test(l));
  for (const s of sentences(lines.join("\n"))) {
    const m = AT_LEVELS.exec(s);
    if (!m || OTHERS_LEVELS.test(s.slice(0, m.index + m[0].length))) continue;
    const words = [...new Set([...s.slice(m.index).matchAll(new RegExp(`\\b${LEVEL_WORD}\\b`, "gi"))].map((w) => w[0].toLowerCase()))];
    // One level alone is a preference or the end of a range, not the whole list.
    return { levels: words.length > 1 ? [...new Set(words.map((w) => WORD_LEVEL[w]!))] : [], quote: s };
  }
  return undefined;
}

const ZONE_NAME = "(?:UTC(?:[+-]\\d{1,2})?|GMT(?:[+-]\\d{1,2})?|C?EST|EDT|CET|CST|CDT|MST|PST|PDT|ET|PT|CT|Eastern|Central|Mountain|Pacific|European?|EMEA|APAC|APJ|US|U\\.S\\.|UK|North American?|Americas)";
const HOURS = new RegExp(
  [
    `\\b(?:ability|able|willing(?:ness)?|available|preparedness|expected|required|must|need) (?:\\w+ ){0,3}?(?:to )?(?:operate|work|be available|overlap)\\b[^.]{0,60}\\b${ZONE_NAME}\\b[^.]{0,25}\\b(?:time ?zones?|(?:business |working |core )?hours)\\b`,
    `\\bat least (?:\\d+|\\w+) hours?(?: of)? overlap\\b[^.]{0,40}\\b${ZONE_NAME}\\b`,
    `\\b(?:some|significant|\\d\\+?|enough|sufficient|daily) (?:hours? (?:of )?)?overlap with\\b[^.]{0,20}\\b${ZONE_NAME}\\b[^.]{0,40}\\b(?:is |are )?(?:required|needed|expected|necessary)\\b`,
    `\\b${ZONE_NAME}(?: time(?: zone)?)? (?:business |working |core )hours (?:is |are )?(?:required|expected)\\b`,
    `\\bon an? ${ZONE_NAME} time ?zone schedule\\b`,
    `\\b(?:role|position|job) (?:has|involves|requires)\\b[^.]{0,30}\\btime ?zone(?: restrictions)?\\b`,
    `\\bcandidates\\b[^.]{0,60}\\b(?:in|within|between)\\b[^.]{0,30}\\b${ZONE_NAME}\\b[^.]{0,30}\\btime ?zones?\\b`,
  ].join("|"),
  "i",
);
/** Working with people elsewhere is not a rule about your own hours. */
const AMONG_ZONES = /\bacross (?:\w+ ){0,3}time ?zones\b|\b(?:experience|colleagues|collaborat\w+|headquarters)\b/i;

/** The working hours or time zone the posting asks you to keep, in its own words. */
export function askedHours(description: string): string | undefined {
  if (!/time ?zone|hours/i.test(description)) return undefined;
  return sentences(description).find((s) => HOURS.test(s) && !AMONG_ZONES.test(s));
}
