// Where a posting says you must live: named US states, cities or time zones. A remote job with such
// a limit can rule someone out however well it fits. Precision first: the limit is judged only when
// every place it lists is recognised. Computed from the stored text, so nothing is saved.

import type { JobRecord, Profile } from "./types.ts";
import { CITIES, STATES, usState } from "../sources/lca.ts";

export type Zone = "Eastern" | "Central" | "Mountain" | "Pacific";

/** States with any part in each zone, so a split state is never ruled out. */
const ZONE_STATES: Record<Zone, string> = {
  Eastern: "CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC TN VT VA WV",
  Central: "AL AR FL IL IN IA KS KY LA MI MN MS MO NE ND OK SD TN TX WI",
  Mountain: "AZ CO ID KS MT NE NV NM ND OR SD TX UT WY",
  Pacific: "CA ID NV OR WA",
};

export interface Residency {
  /** State codes named, directly or through a city. */
  states: string[];
  zones: Zone[];
  /** Every listed place was recognised, so being outside the list means something. */
  complete: boolean;
  /** The posting also takes people who will move there. */
  relocatable: boolean;
  quote: string;
}

/** Cities postings name that the state reader does not need to know. */
const MORE_CITIES: Record<string, string> = {
  dallas: "TX", houston: "TX", "san antonio": "TX", chicago: "IL", indianapolis: "IN", minneapolis: "MN", columbus: "OH",
  cincinnati: "OH", cleveland: "OH", "jersey city": "NJ", "san diego": "CA", sacramento: "CA", oakland: "CA", "santa clara": "CA",
  "redwood city": "CA", "san mateo": "CA", portland: "OR", phoenix: "AZ", miami: "FL", tampa: "FL", orlando: "FL",
  philadelphia: "PA", raleigh: "NC", durham: "NC", charlotte: "NC", nashville: "TN", "salt lake city": "UT", detroit: "MI",
  "st louis": "MO", "kansas city": "MO", baltimore: "MD", "new york city": "NY",
};

/** The state of a known city that a location names without one, as in "Dallas, United States". */
export function cityState(location: string): string | undefined {
  const text = location.toLowerCase();
  return Object.entries(MORE_CITIES).find(([city]) => new RegExp(`\\b${city}\\b`).test(text))?.[1];
}

const METRO_NEIGHBOURS: Record<string, string[]> = { DC: ["MD", "VA"], NY: ["NJ", "CT"] };

const CUE = new RegExp(
  "(?:\\b(?:must|need(?:s)? to|required to)\\s+(?:currently\\s+|also\\s+)?(?:reside|live|be\\s+(?:located|based))\\s+(?:in|within)" +
    "|(?:^|\\n)[ \\t•*–-]*reside\\s+in" +
    "|\\bremotely\\s+within)" +
    "(?<move>,?\\s+or\\s+(?:be\\s+)?(?:willing|able|open|prepared)\\s+to\\s+relocate(?:\\s+to)?,?)?\\s+",
  "gi",
);
/** "Data must reside in..." is about machines, not people. */
const ABOUT_SYSTEMS = /\b(?:data|servers?|systems?|infrastructure|workloads?|applications?|customers?|records)\s+(?:\w+\s+)?$/i;
const NATIONWIDE = /^(?:us|usa|united states(?: of america)?)$/i;
const MOVING = /\brelocat/i;

/** One listed place: its states, a time zone, nationwide, or unknown. */
function place(item: string, zonesAsked: boolean): { states: string[] } | { zone: Zone } | "nationwide" | "unknown" {
  const metro = /\b(?:metropolitan|metro)(?:\s+area)?$|\barea$/i.test(item);
  const core = item
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^(?:(?:the|either|one of|greater|in)\s+)+/i, "")
    .replace(/(?:\s+(?:metropolitan|metro|area|only|office|hub))+$/i, "")
    .trim();
  const zone = /^(eastern|central|mountain|pacific)(?:\s+us)?(\s+(?:standard\s+)?time)?(\s*zones?)?$/i.exec(core);
  // "Central" alone is a zone only beside "time zone".
  if (zone && (zone[2] || zone[3] || zonesAsked)) return { zone: (zone[1]![0]!.toUpperCase() + zone[1]!.slice(1).toLowerCase()) as Zone };
  if (NATIONWIDE.test(core)) return "nationwide";
  if (/^(?:san francisco )?bay area$/i.test(item.replace(/^the\s+/i, ""))) return { states: ["CA"] };
  const name = core.toLowerCase();
  const code = /^[A-Z]{2}$/.test(core) ? usState(core) : (STATES[name] ?? CITIES[name] ?? MORE_CITIES[name]);
  if (!code) return "unknown";
  return { states: [code, ...(metro ? (METRO_NEIGHBOURS[code] ?? []) : [])] };
}

function read(segment: string): Omit<Residency, "relocatable" | "quote"> | undefined {
  const zonesAsked = /\btime ?zones?\b/i.test(segment);
  const states = new Set<string>();
  const zones = new Set<Zone>();
  let complete = true;
  let nationwide = false;
  // Lower-case "or" and "and" only, so the code for Oregon survives.
  for (const item of segment.split(/\s*(?:,|;|\/|&|\s(?:or|and)\s)\s*(?:(?:or|and)\s+)?/)) {
    if (!item.trim()) continue;
    const p = place(item.trim(), zonesAsked);
    if (p === "nationwide") nationwide = true;
    else if (p === "unknown") complete = false;
    else if ("zone" in p) zones.add(p.zone);
    else for (const s of p.states) states.add(s);
  }
  if (!states.size && !zones.size) return undefined;
  // "Austin, TX, United States" still names Texas, but "the US or Ohio" limits nothing.
  return { states: [...states], zones: [...zones], complete: complete && !nationwide };
}

/** The first limit on where to live that names a US place; undefined when the posting states none. */
export function findResidency(text: string): Residency | undefined {
  const plain = text.replace(/\bD\.C\./g, "DC").replace(/\bU\.S\.(?:A\.)?/g, "US").replace(/\bSt\. /g, "St ").replace(/\bWashington,?\s+DC\b/gi, "DC");
  for (const m of plain.matchAll(CUE)) {
    const before = plain.slice(Math.max(0, m.index - 40), m.index);
    if (ABOUT_SYSTEMS.test(before)) continue;
    const start = m.index + m[0].length;
    const sentence = plain.slice(start, start + 200).split(/\n|•|[.!?](?=\s|$)|\s[-–—]\s/)[0]!;
    // What follows the places: who else, what for, or a preference within them.
    const segment = sentence.split(/\s+(?:with|to|for|where|as|in order)\s|\s+and\s+(?=(?:be|have|work|able|willing|can|travel|commute)\b)|,\s*(?:with|and (?:be|have|able|willing)|or (?:be )?(?:willing|able|open))\b|:/i)[0]!;
    if (/\bprefer|\bideally\b/i.test(segment)) continue;
    const found = read(segment);
    if (!found) continue;
    const quote = plain.slice(m.index, start + sentence.length).replace(/\s+/g, " ").replace(/^[\s•*–—-]+/, "").trim().slice(0, 220);
    return { ...found, relocatable: m.groups?.move !== undefined || MOVING.test(sentence), quote };
  }
  return undefined;
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}` : (xs[0] ?? ""));

/** "CA or NY", "Pacific time states". */
export function residencyPlaces(r: Pick<Residency, "states" | "zones">): string {
  return [r.states.length ? list(r.states) : "", r.zones.length ? `${list(r.zones)} time states` : ""].filter(Boolean).join(" or ");
}

/** "We are unable to hire in ...", "not open to residents of ...", up to where the list starts. */
const NOT_HIRED = new RegExp(
  "(?:\\b(?:not|unable to|cannot|can['’]t)|n['’]t)\\s+(?:(?:currently|presently|yet|be)\\s+)*(?:(?:able|in a position)\\s+to\\s+)?" +
    "(?:hir(?:e|ing)|employ(?:ing)?|consider(?:ing)?|accept(?:ing)?|open|available)\\b" +
    "(?:\\s+(?:remote|new|to|applications?|applicants?|candidates?|employees?|residents?|individuals?|people|those|anyone|from|who|are|currently|resid(?:e|es|ing)|liv(?:e|es|ing)|located|based))*" +
    "\\s+(?:in|of|from)\\b\\s*(?:the\\s+(?:following\\s+)?(?:US\\s+)?(?:states?|locations)(?:\\s+of)?\\b)?\\s*:?\\s*",
  "gi",
);

/**
 * States a posting says it will not hire in. Only states by name or code count (a city would rule
 * out too much), and the list ends at the first thing that is not one.
 */
export function findExcludedStates(text: string): { states: string[]; quote: string } | undefined {
  const plain = text.replace(/\bD\.C\./g, "DC").replace(/\bU\.S\.(?:A\.)?/g, "US");
  for (const m of plain.matchAll(NOT_HIRED)) {
    const start = m.index + m[0].length;
    const sentence = plain.slice(start, start + 200).split(/\n|•|[.!?](?=\s|$)|:/)[0]!;
    const states: string[] = [];
    for (const item of sentence.split(/\s*(?:,|;|\/|&|\s(?:or|and)\s)\s*(?:(?:or|and)\s+)?/)) {
      const core = item.trim().replace(/^(?:the\s+)?(?:state of\s+)?/i, "").replace(/\s+(?:at this time|at the moment|currently|yet|for this (?:role|position))$/i, "");
      const code = /^[A-Z]{2}$/.test(core) ? usState(core) : STATES[core.toLowerCase()];
      if (!code) break;
      states.push(code);
    }
    if (!states.length) continue;
    const quote = plain.slice(Math.max(0, m.index - 60), start + sentence.length).replace(/^[^.\n•]*[.\n•]\s*/, "").replace(/\s+/g, " ").trim().slice(0, 220);
    return { states: [...new Set(states)], quote };
  }
  return undefined;
}

/**
 * Set when a remote posting limits where you may live, your home state is outside the limit (or in
 * one it will not hire in) and you have named nowhere it allows as a preferred location. Unknown
 * home states are never judged.
 */
export function residencyShortfall(job: Pick<JobRecord, "remote" | "description">, profile: Pick<Profile, "contact" | "locations">): string | undefined {
  if (!job.remote) return undefined;
  const home = usState(profile.contact?.location ?? "");
  if (!home) return undefined;
  const mine = [home, ...profile.locations.map(usState)].filter((s): s is string => !!s);
  const excluded = findExcludedStates(job.description);
  if (excluded && mine.every((s) => excluded.states.includes(s))) return `Remote not open to ${residencyPlaces({ states: [home], zones: [] })}`;
  const limit = findResidency(job.description);
  if (!limit?.complete || limit.relocatable) return undefined;
  const allowed = (s: string) => limit.states.includes(s) || limit.zones.some((z) => ZONE_STATES[z].split(" ").includes(s));
  return mine.some(allowed) ? undefined : `Remote only from ${residencyPlaces(limit)}`;
}
