// Places as people type them in the Jobs filter box: "nyc", "bay area", "texas", "boston or london".

import { countriesOf, TOWNS, UNITED_STATES } from "./places.ts";
import { cityState } from "./residency.ts";
import { STATES, statesIn } from "../sources/lca.ts";

export interface PlaceWords {
  /** As shown back to the user. */
  name: string;
  /** Outside the United States. */
  abroad: boolean;
  /** Whether a posting's location holds it. */
  at: (location: string) => boolean;
}

const words = (list: string) => new RegExp(String.raw`(?<![\w'])(?:${list})(?!\w)`, "i");
/** What is typed, the name shown, and what a location may call it. */
const KNOWN: [typed: string, name: string, at: string][] = [
  [
    "(?:san francisco |sf )?bay area|silicon valley",
    "the San Francisco Bay Area",
    "san francisco|sf|bay area|silicon valley|oakland|berkeley|emeryville|san bruno|foster city|burlingame|san mateo|redwood city|menlo park|palo alto|mountain view|los altos|sunnyvale|santa clara|cupertino|san jose(?!,? costa)|los gatos|fremont|milpitas|pleasanton|san carlos|san ramon",
  ],
  ["san francisco|sf", "San Francisco", "san francisco|sf"],
  ["new york(?: city)?|nyc|ny", "New York", "new york|nyc|manhattan|brooklyn|ny"],
  [String.raw`(?:washington,? )?d\.?c`, "Washington, DC", String.raw`d\.?c|district of columbia`],
  ["los angeles|la", "Los Angeles", "los angeles|la(?=,? ca)"],
  ["cambridge", "Cambridge", "cambridge"],
];
const STATE_NAMES = Object.keys(STATES).filter((s) => !["new york", "washington", "district of columbia"].includes(s));
/** Codes that are ordinary words, a country's or a city's too are left out. */
const CODES = Object.values(STATES).filter((c) => !["AL", "CO", "DC", "DE", "HI", "ID", "IN", "LA", "MA", "ME", "MS", "NY", "OH", "OK", "OR", "PA", "PR"].includes(c));
const longestFirst = (list: readonly string[]) => [...list].sort((a, b) => b.length - a.length).join("|");
const TOWN_NAMES = longestFirst(TOWNS.filter((t) => /^[a-z. ]+$/.test(t)));
const TOWN = `${KNOWN.map(([typed]) => typed).join("|")}|${TOWN_NAMES}`;
const STATE = String.raw`(?:${longestFirst(STATE_NAMES)}|washington state)(?! city\b)|${CODES.join("|")}`;
/** After a town, in either case; a code that is also a word only before a comma or the end, "or" and "in" only at the very end, as in "portland, or". */
const AFTER_TOWN = String.raw`(?:${longestFirst(STATE_NAMES)}|${[...CODES.filter((c) => c !== "AR"), "CO", "MA", "NY", "OH", "PA"].join("|")})(?!\w)|(?:${longestFirst(STATE_NAMES)}|${Object.values(STATES).filter((c) => c !== "OR" && c !== "IN").join("|")})(?=\s*(?:,|$)|\s+or\b)|(?:or|in)(?=\s*$)`;
/** One place, for a pattern that ignores capitals; a town with its state is the town. */
export const PLACE = String.raw`(?:(?:${TOWN})(?!\w)(?:,?\s+(?:${AFTER_TOWN}))?|(?:${STATE}))(?![\w-])`;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const capitals = (s: string) => s.replace(/(?<![a-z])[a-z]/g, (c) => c.toUpperCase());

/** Reads one match of PLACE; undefined for LA and most states' codes in small letters, which are other words. */
export function readPlace(typed: string): PlaceWords | undefined {
  const text = typed.trim().replace(/\s+/g, " ");
  const name = text.toLowerCase();
  const upper = text.toUpperCase();
  if (text === "la" || (CODES.includes(upper) && text !== upper && !["TX", "NJ", "NC", "FL"].includes(upper))) return undefined;
  const code = CODES.includes(upper) ? upper : name === "washington state" ? "WA" : STATE_NAMES.includes(name) ? STATES[name] : undefined;
  if (code) {
    const inState = (part: string) => (statesIn(part).size ? statesIn(part).has(code) : cityState(part) === code) && countriesOf(part).includes(UNITED_STATES);
    return { name: code === "WA" ? "Washington state" : capitals(Object.keys(STATES).find((s) => STATES[s] === code)!), abroad: false, at: (l) => plain(l).split(/[;|]|\s+or\s+|\s\/\s/).some(inState) };
  }
  const hit = KNOWN.find(([k]) => new RegExp(String.raw`^(?:${k})(?!\w)`).test(name));
  const town = hit ? hit[1] : new RegExp(String.raw`^(?:${TOWN_NAMES})(?!\w)`).exec(name)![0];
  const at = words(hit ? hit[2] : town.replace(".", String.raw`\.?`));
  const countries = countriesOf(town);
  return { name: hit ? town : capitals(town), abroad: countries.length > 0 && !countries.includes(UNITED_STATES), at: (l) => at.test(plain(l)) };
}
