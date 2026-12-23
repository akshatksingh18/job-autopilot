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
const MATCHERS = PLACES.map(([name, words]) => ({ name, re: new RegExp(String.raw`\b(?:${words})\b`, "i") }));

/** State codes that are no country's code too, so "Paris, TX" is certain while "Toronto, CA" is not. */
const STATE_CODE = /,\s*(?:AK|AZ|CT|DC|FL|HI|IA|KS|MA|MI|MN|MO|MS|NC|ND|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)\b/;

/** Every country a location names; empty when it names none that is known. */
export function countriesOf(locationText: string): string[] {
  const text = locationText.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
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

/** The usual route for a skilled worker with a job offer. General facts only, each with its official page. */
const ROUTES: Record<string, Omit<VisaRoute, "country">> = {
  "United Kingdom": { text: "The usual route is the Skilled Worker visa. The employer must hold a sponsor licence, and the job must meet a skill and pay level.", source: "GOV.UK: Skilled Worker visa", url: "https://www.gov.uk/skilled-worker-visa" },
  Germany: { text: "The usual route is the EU Blue Card. It needs a job offer above a yearly pay level, and usually a degree Germany recognises. The employer needs no licence.", source: "Make it in Germany: EU Blue Card", url: "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card" },
  Netherlands: { text: "The usual route is the highly skilled migrant permit. The employer must be a recognised sponsor and pay above a set level.", source: "IND: Highly skilled migrant", url: "https://ind.nl/en/residence-permits/work/highly-skilled-migrant" },
  Canada: { text: "Most job offers need the employer to get a labour market assessment first, though some roles are exempt. Permanent residence can also start without an offer.", source: "Government of Canada: Work in Canada", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada.html" },
  Ireland: { text: "The usual route for technical roles is the Critical Skills Employment Permit. It needs a job offer above a pay level in an eligible occupation.", source: "Department of Enterprise: Employment permits", url: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/" },
  Australia: { text: "The usual employer route is the Skills in Demand visa. The employer must be an approved sponsor and nominate you for the role.", source: "Home Affairs: Skills in Demand visa", url: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/skills-in-demand-visa-subclass-482" },
  Singapore: { text: "The usual route is the Employment Pass. The employer applies for you, and the job must meet a pay level and a points check.", source: "Ministry of Manpower: Employment Pass", url: "https://www.mom.gov.sg/passes-and-permits/employment-pass" },
};

export function visaRoute(country: string): VisaRoute | undefined {
  if (!country || country === UNITED_STATES) return undefined;
  const r = ROUTES[country];
  return r ? { country, ...r } : undefined;
}
