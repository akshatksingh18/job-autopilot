// Deterministic enrichment: seniority, experience, remote/workplace, country, salary, visa.

import type { Country, Enrichment, Level, RawJob, Salary, Workplace } from "./types.ts";
import { normalizeText } from "./text.ts";
import { detectVisa } from "./visa.ts";

const word = (alts: string) => new RegExp(String.raw`(?:^|[^a-z0-9])(?:${alts})(?=[^a-z0-9]|$)`);
const SENIORITY_RULES: [RegExp, Level][] = [
  [word("intern|internship|co op|co-op|apprentice"), "intern"],
  [word("vp|vice president|director|head of|chief"), "director"],
  [word("principal|distinguished|fellow|l7"), "principal"],
  [word("staff|lead|architect|l6"), "staff"],
  [word("senior|sr|iii|iv|l5"), "senior"],
  [word("junior|jr|entry|entry level|early career|new grad|new college grad|graduate|associate|i|l3|level 1"), "entry"],
  [word("ii|mid|mid level|intermediate|l4|level 2"), "mid"],
];
/** "Engineer 2", "SDE 3": a number right after the job noun, read like I, II and III. */
const NUMBERED_LEVEL = /\b(?:engineer|developer|sde|swe|scientist|analyst)[ -]*([123])\b(?!\s*(?:\+|-?\s*(?:years?|yrs?|months?|openings?|positions?)\b))/i;
const NUMBER_LEVELS: Record<string, Level> = { "1": "entry", "2": "mid", "3": "senior" };
const MANAGER = word("manager|mgr");
const NON_PEOPLE_MANAGER = word("product manager|program manager|project manager|account manager");

export function inferSeniority(title: string): Level {
  // "Member of Technical Staff" is a job family, not the staff level.
  const t = normalizeText(title).replace(/\btechnical staff\b/g, " ");
  for (const [re, level] of SENIORITY_RULES.slice(0, 2)) if (re.test(t)) return level;
  if (MANAGER.test(t) && !NON_PEOPLE_MANAGER.test(t)) return "manager";
  for (const [re, level] of SENIORITY_RULES.slice(2)) if (re.test(t)) return level;
  const numbered = NUMBERED_LEVEL.exec(title);
  return numbered ? NUMBER_LEVELS[numbered[1]!]! : "unknown";
}

/** Smallest "N+ years" figure stated in the posting, ignoring numbers above 20. */
export function inferMinYears(text: string): number | undefined {
  const re = /(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs?)\b[^.\n]{0,40}?(?:experience|exp\b|industry|professional|working)/gi;
  // "4+ years of software development", "3-5 years building ..." say it without "experience".
  // "For 10+ years, building ..." is the employer talking about itself.
  const work = /(?<!\b(?:for|past|last)\s(?:over\s)?)\b(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2}\s*\+?)\s*(?:years?|yrs?)\s+(?:of\s+)?(?:(?:hands-on|relevant|professional)\s+)?(?:software|engineering|development|programming|coding|building|developing|designing|shipping)\b/gi;
  let best: number | undefined;
  for (const m of [...text.matchAll(re), ...text.matchAll(work)]) {
    const n = Number(m[1]);
    if (n > 0 && n <= 20 && (best === undefined || n < best)) best = n;
  }
  return best;
}

const US_STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
  "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky",
  "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi",
  "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico",
  "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania",
  "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont",
  "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming", "District of Columbia",
];
const US_ABBR =
  "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
const US_CITIES = [
  "San Francisco", "SF", "Bay Area", "NYC", "Seattle", "Austin", "Boston", "Chicago", "Los Angeles",
  "Denver", "Atlanta", "Palo Alto", "Mountain View", "Menlo Park", "Sunnyvale", "San Jose",
  "San Mateo", "Redwood City", "Cambridge, MA", "Pittsburgh", "Miami", "Dallas", "Houston",
  "Philadelphia", "Portland", "Salt Lake City", "San Diego", "Raleigh", "Durham", "Phoenix",
  "Minneapolis", "Detroit", "Columbus", "Nashville", "Charlotte", "Arlington", "Washington, DC",
];
const US_NAME_RE = new RegExp(
  String.raw`\b(?:United States|U\.S\.A?\.?|USA|Americas|North America|${US_STATES.join("|")}|${US_CITIES.map((c) => c.replace(/[.,]/g, "\\$&")).join("|")})\b`,
  "i",
);
// Case-sensitive so "us" in prose and "Ca" in other words do not count.
const US_CODE_RE = new RegExp(String.raw`\bUS\b|,\s*(?:${US_ABBR})\b`);
const OTHER_COUNTRIES_RE =
  /\b(?:Canada|Toronto|Vancouver|Montreal|United Kingdom|UK|England|London|Ireland|Dublin|Germany|Berlin|Munich|France|Paris|Netherlands|Amsterdam|Spain|Madrid|Barcelona|Portugal|Lisbon|Italy|Poland|Warsaw|Sweden|Stockholm|Denmark|Norway|Finland|Switzerland|Zurich|Austria|Belgium|Czech|Romania|Israel|Tel Aviv|India|Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi|Gurgaon|Noida|Chennai|Singapore|Japan|Tokyo|Korea|Seoul|China|Shanghai|Beijing|Hong Kong|Taiwan|Australia|Sydney|Melbourne|New Zealand|Brazil|Sao Paulo|Mexico|Argentina|Colombia|Chile|Philippines|Vietnam|Indonesia|Malaysia|EMEA|APAC|LATAM|Europe|EU|Middle East|UAE|United Arab Emirates|Dubai|Abu Dhabi|Saudi Arabia|Riyadh|Qatar|Doha|Kuwait|Bahrain|Oman|Egypt|Cairo|Turkey|Istanbul|Nigeria|Lagos|Kenya|Nairobi|South Africa|Cape Town|Johannesburg|Pakistan|Karachi|Lahore|Bangladesh|Dhaka|Sri Lanka|Thailand|Bangkok|Gurugram|Kolkata|Ahmedabad|Kochi|Jakarta|Manila|Kuala Lumpur|Ho Chi Minh|Hanoi|Taipei|Shenzhen|Osaka|Auckland|Brisbane|Czechia|Prague|Hungary|Budapest|Serbia|Belgrade|Croatia|Zagreb|Bulgaria|Sofia|Greece|Ukraine|Kyiv|Lithuania|Vilnius|Latvia|Riga|Estonia|Tallinn|Slovakia|Bratislava|Slovenia|Ljubljana|Bucharest|Krakow|Wroclaw|Luxembourg|Iceland|Cyprus|Malta|Scotland|Edinburgh|Hamburg|Frankfurt|Cologne|Stuttgart|Lyon|Milan|Valencia|Copenhagen|Oslo|Helsinki|Geneva|Vienna|Brussels|Rotterdam|Eindhoven|Utrecht|Ottawa|Calgary|Edmonton|Waterloo, ON|Quebec|Costa Rica|Peru|Uruguay|Montevideo|Buenos Aires|Bogota|Medellin|Guadalajara)\b/i;
const WORLDWIDE_RE = /\b(?:anywhere|worldwide|global|globally|any location|international)\b/i;

export function inferCountry(raw: string): Country {
  // "São Paulo" and "Bogotá" match their plain spellings.
  const locationText = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!locationText.trim()) return "unknown";
  const usName = US_NAME_RE.test(locationText);
  const usCode = US_CODE_RE.test(locationText);
  const other = OTHER_COUNTRIES_RE.test(locationText);
  if (usName) return "US";
  if (other) return "other"; // "Toronto, CA" is Canada, not California
  if (usCode) return "US";
  if (WORLDWIDE_RE.test(locationText)) return "US";
  return "unknown";
}

export function inferWorkplace(job: Pick<RawJob, "workplace" | "locationText" | "title">): {
  remote: boolean;
  workplace: Workplace | undefined;
} {
  if (job.workplace) return { remote: job.workplace === "remote", workplace: job.workplace };
  const hay = `${job.locationText} ${job.title}`;
  if (/\bhybrid\b/i.test(hay)) return { remote: false, workplace: "hybrid" };
  if (/\b(?:remote|anywhere|distributed|work from home|wfh)\b/i.test(hay)) return { remote: true, workplace: "remote" };
  if (/\b(?:on-?site|in[- ]office)\b/i.test(hay)) return { remote: false, workplace: "onsite" };
  return { remote: false, workplace: undefined };
}

function parseMoney(raw: string): number | undefined {
  const s = raw.replace(/[,\s$]/g, "").toLowerCase();
  const k = s.endsWith("k");
  const n = Number(k ? s.slice(0, -1) : s);
  if (!Number.isFinite(n)) return undefined;
  return k ? n * 1000 : n;
}

/** Parses the first USD range or single figure stated in the text. */
export function parseSalaryText(text: string): Salary | undefined {
  const money = String.raw`\$\s?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$\s?\d+(?:\.\d+)?\s?[kK]\b|\$\s?\d{2,3}(?:\.\d+)?`;
  const range = new RegExp(
    String.raw`(${money})\s*(?:/\s*(?:hour|hr|year|yr)\s*)?(?:USD\s*)?(?:-|–|—|to)\s*(${money}|\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s?[kK]\b)\s*(?:USD)?\s*(?:(?:per|/|an?)\s*(hour|hr|year|yr|annum|annually|month|mo))?`,
    "i",
  );
  const m = range.exec(text);
  if (!m || !m[1] || !m[2]) return undefined;
  const min = parseMoney(m[1]);
  let max = parseMoney(m[2].startsWith("$") ? m[2] : `$${m[2]}`);
  if (min === undefined || max === undefined) return undefined;
  if (/k$/i.test(m[1].trim()) && max < 1000) max *= 1000;
  const unit = (m[3] ?? "").toLowerCase();
  let interval: Salary["interval"] = unit.startsWith("h") ? "hour" : unit.startsWith("mo") ? "month" : "year";
  if (!unit) interval = max < 500 ? "hour" : max < 20000 ? "month" : "year";
  if (interval === "year" && (max < 20000 || min > max)) return undefined;
  return { min, max, currency: "USD", interval, origin: "text" };
}

/** Annualised midpoint in the salary's currency, or undefined when unknown. */
export function annualMid(salary: Salary | null | undefined): number | undefined {
  if (!salary) return undefined;
  const lo = salary.min ?? salary.max;
  const hi = salary.max ?? salary.min;
  if (lo === undefined || hi === undefined) return undefined;
  const mid = (lo + hi) / 2;
  if (salary.interval === "hour") return mid * 2080;
  if (salary.interval === "month") return mid * 12;
  return mid;
}

/** The most a posted USD salary pays in a year; undefined when unstated or in another currency. */
export function annualTop(salary: Salary | null | undefined): number | undefined {
  if (!salary || (salary.currency ?? "USD").toUpperCase() !== "USD") return undefined;
  const top = salary.max ?? salary.min;
  if (top === undefined) return undefined;
  if (salary.interval === "hour") return top * 2080;
  if (salary.interval === "month") return top * 12;
  return top;
}

/** Bump when enrichment rules change; stores re-derive every job's fields on next open. */
export const ENRICH_VERSION = 11;

export function enrich(job: RawJob): Enrichment {
  const text = `${job.title}\n${job.descriptionText}`;
  const { remote, workplace } = inferWorkplace(job);
  return {
    remote,
    workplace,
    seniority: inferSeniority(job.title),
    minYears: inferMinYears(job.descriptionText),
    country: inferCountry(job.locationText),
    visa: detectVisa(text),
    salary: job.salary ?? parseSalaryText(job.descriptionText),
  };
}
