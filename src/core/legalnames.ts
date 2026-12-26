// Companies whose job boards carry a brand but whose visa paperwork carries another legal name.
// Each pair was checked against the government files: same business, same home state, and work that
// fits it. A brand whose name on file could be another business stays off the list. Names are
// normalised employer keys. The user's own alias always wins over this list.

import { employerKey } from "../sources/h1b.ts";

const LEGAL: Record<string, string[]> = {
  "1x": ["1x technologies"],
  "6sense": ["6sense insights"],
  adyen: ["adyen", "adyen n v"],
  "ae studio": ["agency enterprise"],
  aecom: ["aecom technical services", "aecom"],
  ancestry: ["ancestry com operations"],
  anduril: ["anduril industries"],
  "artos ai": ["artos"],
  "bae systems": ["bae systems technology solutions services"],
  // Renamed from AmerisourceBergen, whose name most of its filings still carry.
  cencora: ["amerisourcebergen services", "amerisourcebergen", "cencora global consulting services us", "cencora patient services"],
  centurylink: ["centurylink communications"],
  "chainlink labs": ["smartcontract"],
  "clear street": ["clear street management"],
  cohere: ["cohere us"],
  cresta: ["cresta intelligence"],
  deepmind: ["google"],
  elevenlabs: ["eleven labs"],
  "general dynamics it": ["general dynamics information technology"],
  extrahop: ["extrahop networks"],
  fal: ["fal features labels"],
  fanatics: ["fanatics retail group fulfillment", "fanatics retail gr fulfillment", "fanatics", "fanatics holdings", "fanatics loyalty", "fanatics spv"],
  gdit: ["general dynamics information technology"],
  "ge healthcare": ["ge healthcare", "ge healthcare iits usa", "ge precision healthcare"],
  "google deepmind": ["google"],
  // The legal AI company; "Harvey & Company" in the files is a consultancy.
  harvey: ["harvey ai", "counsel ai"],
  "hims hers": ["hims"],
  imc: ["imc americas"],
  "imc trading": ["imc americas"],
  imeg: ["imeg consultants", "imeg"],
  // The university's lab in Sunnyvale.
  "institute of foundation models": ["mbzuai labs usa"],
  "jane street": ["jane street group"],
  liftoff: ["liftoff mobile"],
  "lucid motors": ["lucid usa", "lucid group usa"],
  lumen: ["lumen technologies service group"],
  "lumen technologies": ["lumen technologies service group"],
  // Its US business is John Hancock.
  manulife: ["john hancock life insurance usa"],
  // The banking app; the plain "Mercury" and "Motive" in the files are other businesses.
  mercury: ["mercury technologies"],
  modivcare: ["modivcare solutions"],
  "motion recruitment": ["motion recruitment partners"],
  motional: ["motional ad"],
  motive: ["motive technologies"],
  nascar: ["nascar enterprises", "nascar event management", "nascar digital media"],
  nooks: ["nooks communications"],
  "orion innovation": ["orion systems integrators"],
  optum: ["optum services"],
  "oscilar com": ["oscilar"],
  oura: ["ouraring"],
  peloton: ["peloton interactive"],
  // The AI video app; other businesses use the name too.
  pika: ["mellis"],
  point72: ["point72 l p", "point72", "point72 asset management l p", "point72 asset management"],
  // The stablecoin payments company.
  rain: ["signify holdings"],
  ramp: ["ramp business"],
  sigmoid: ["streamvector"],
  terracon: ["terracon consultants"],
  tilt: ["tilt finance", "empower finance"],
  "together ai": ["together computer"],
  torc: ["torc robotics"],
  turing: ["turing enterprises"],
  upstart: ["upstart network"],
  valtech: ["valtech solutions"],
  // The security analytics company.
  vega: ["vega security"],
  via: ["via transportation"],
  "vsp vision": ["vision service plan"],
  writer: ["writer", "writer f k a qordoba"],
  xpeng: ["xmotors ai", "xmotors usa"],
  zoom: ["zoom communications", "zoom video communications"],
};

/** The legal names a brand files under, or undefined when its own name is the one to look for. */
export function legalKeys(company: string): readonly string[] | undefined {
  const key = employerKey(company);
  return Object.hasOwn(LEGAL, key) ? LEGAL[key] : undefined;
}
