// The country a posting's location names, finer than the US / elsewhere split the score uses, and how
// working there usually goes.

import { inferCountry } from "./enrich.ts";

export const UNITED_STATES = "United States";

/** Names and large cities, enough to file a posting; anything unmatched stays unsorted. */
const PLACES: [string, string][] = [
  ["United Kingdom", "united kingdom|uk|great britain|england|scotland|wales|northern ireland|london|manchester|edinburgh|cambridge, uk|bristol|glasgow|leeds|belfast"],
  ["Ireland", "ireland|dublin|galway|limerick"],
  ["Germany", "germany|deutschland|berlin|munich|munchen|hamburg|frankfurt|cologne|stuttgart|dusseldorf|karlsruhe"],
  ["Netherlands", "netherlands|amsterdam|rotterdam|utrecht|eindhoven|the hague|delft"],
  ["France", "france|paris|lyon|toulouse|grenoble"],
  ["Switzerland", "switzerland|zurich|geneva|lausanne|basel"],
  ["Spain", "spain|madrid|barcelona|valencia"],
  ["Portugal", "portugal|lisbon|porto"],
  ["Italy", "italy|milan|rome|turin"],
  ["Sweden", "sweden|stockholm|gothenburg|malmo"],
  ["Denmark", "denmark|copenhagen"],
  ["Norway", "norway|oslo"],
  ["Finland", "finland|helsinki"],
  ["Poland", "poland|warsaw|krakow|wroclaw|gdansk"],
  ["Austria", "austria|vienna"],
  ["Belgium", "belgium|brussels|antwerp"],
  ["Czechia", "czechia|czech republic|prague|brno"],
  ["Romania", "romania|bucharest|cluj"],
  ["Canada", "canada|toronto|vancouver|montreal|ottawa|calgary|waterloo, on|edmonton|ontario|british columbia|quebec"],
  ["Mexico", "mexico city|guadalajara|monterrey|mexico"],
  ["Brazil", "brazil|sao paulo|rio de janeiro"],
  ["Argentina", "argentina|buenos aires"],
  ["Colombia", "colombia|bogota|medellin"],
  ["India", "india|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai"],
  ["Singapore", "singapore"],
  ["Japan", "japan|tokyo|osaka"],
  ["South Korea", "south korea|korea|seoul"],
  ["Australia", "australia|sydney|melbourne|brisbane|perth|canberra"],
  ["New Zealand", "new zealand|auckland|wellington"],
  ["Israel", "israel|tel aviv|haifa|jerusalem"],
  ["United Arab Emirates", "united arab emirates|uae|dubai|abu dhabi"],
];
export const COUNTRY_NAMES: readonly string[] = [UNITED_STATES, ...PLACES.map(([name]) => name)];
const MATCHERS = PLACES.map(([name, words]) => ({ name, re: new RegExp(String.raw`\b(?:${words})\b`, "i") }));

/** State codes that are no country's code too, so "Paris, TX" is certain while "Toronto, CA" is not. */
const STATE_CODE = /,\s*(?:AK|AZ|CT|DC|FL|HI|IA|KS|MA|MI|MN|MO|MS|NC|ND|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)\b/;

const seen = new Map<string, string[]>();

/** Every country a location names; empty when it names none that is known. */
export function countriesOf(locationText: string): string[] {
  const known = seen.get(locationText);
  if (known) return [...known];
  // Each place in a list is read by itself, so "London; New York" is in both countries.
  const all = new Set(locationText.split(/[;|]|\s+or\s+|\s\/\s/).flatMap(placeCountries));
  const found = COUNTRY_NAMES.filter((c) => all.has(c));
  if (seen.size > 20_000) seen.clear();
  seen.set(locationText, found);
  return [...found];
}

function placeCountries(place: string): string[] {
  const text = place.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // "New Mexico" and "Paris, TX" are in the United States.
  const us = STATE_CODE.test(text) || (inferCountry(text) === "US" && !/\b(?:anywhere|worldwide|global|globally|any location|international)\b/i.test(text));
  const named = MATCHERS.filter((m) => m.re.test(text.replace(/\bnew mexico\b/gi, ""))).map((m) => m.name);
  if (!us) return named;
  // Beside a US match, a bare city name is not enough; the country itself has to be named.
  return [UNITED_STATES, ...named.filter((n) => new RegExp(String.raw`\b${n}\b`, "i").test(text.replace(/\bnew mexico\b/gi, "")))];
}

export function countryCounts(jobs: { locationText: string }[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const j of jobs) for (const c of countriesOf(j.locationText)) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface VisaRoute {
  country: string;
  text: string;
  source: string;
  url: string;
}

/** A common route for a skilled worker with a job offer. General facts only, each with its official page. */
const ROUTES: Record<string, Omit<VisaRoute, "country">> = {
  "United Kingdom": { text: "A common route is the Skilled Worker visa. The employer must be approved to sponsor you, and the job must be an eligible occupation above a pay level.", source: "GOV.UK: Skilled Worker visa", url: "https://www.gov.uk/skilled-worker-visa" },
  Germany: { text: "A common route is the EU Blue Card. It needs a job offer above a yearly pay level and a degree Germany recognises, or years of experience for some IT roles.", source: "Make it in Germany: EU Blue Card", url: "https://www.make-it-in-germany.com/en/visa-recognition/visa-types/eu-blue-card" },
  Netherlands: { text: "A common route is the highly skilled migrant permit. The employer must be a recognised sponsor, and the salary must meet an income requirement.", source: "IND: Highly skilled migrant", url: "https://ind.nl/en/residence-permits/work/highly-skilled-migrant" },
  Canada: { text: "Most employers need a labour market impact assessment before they can hire you, though there are exemptions.", source: "Government of Canada: Work in Canada", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada.html" },
  Ireland: { text: "A common route is the Critical Skills Employment Permit, for highly skilled occupations on an official list that includes ICT professionals and engineers.", source: "Department of Enterprise: Employment permits", url: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/" },
  Australia: { text: "A common route is the Skills in Demand visa. The employer must be an approved sponsor and nominate you for the role.", source: "Home Affairs: Skills in Demand visa", url: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/skills-in-demand-visa-subclass-482" },
  Singapore: { text: "A common route is the Employment Pass. You need to earn above a pay level and pass a points check.", source: "Ministry of Manpower: Employment Pass", url: "https://www.mom.gov.sg/passes-and-permits/employment-pass" },
};

export function visaRoute(country: string): VisaRoute | undefined {
  if (!country || country === UNITED_STATES) return undefined;
  const r = ROUTES[country];
  return r ? { country, ...r } : undefined;
}
