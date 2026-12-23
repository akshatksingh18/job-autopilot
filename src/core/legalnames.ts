// Companies whose job boards carry a brand but whose visa paperwork carries another legal name.
// Each pair was checked against the government files: same business, same home state. Names are
// normalised employer keys. The user's own alias always wins over this list.

import { employerKey } from "../sources/h1b.ts";

const LEGAL: Record<string, string[]> = {
  "6sense": ["6sense insights"],
  adyen: ["adyen", "adyen n v"],
  anduril: ["anduril industries"],
  centurylink: ["centurylink communications"],
  cohere: ["cohere us"],
  deepmind: ["google"],
  elevenlabs: ["eleven labs"],
  "general dynamics it": ["general dynamics information technology"],
  gdit: ["general dynamics information technology"],
  "ge healthcare": ["ge healthcare", "ge healthcare iits usa", "ge precision healthcare"],
  "google deepmind": ["google"],
  // The legal AI company; "Harvey & Company" in the files is a consultancy.
  harvey: ["counsel ai"],
  imc: ["imc americas"],
  "imc trading": ["imc americas"],
  lumen: ["lumen technologies service group"],
  "lumen technologies": ["lumen technologies service group"],
  motional: ["motional ad"],
  peloton: ["peloton interactive"],
  ramp: ["ramp business"],
  "together ai": ["together computer"],
  torc: ["torc robotics"],
  turing: ["turing enterprises"],
  upstart: ["upstart network"],
  writer: ["writer", "writer f k a qordoba"],
  xpeng: ["xmotors ai", "xmotors usa"],
};

/** The legal names a brand files under, or undefined when its own name is the one to look for. */
export function legalKeys(company: string): readonly string[] | undefined {
  const key = employerKey(company);
  return Object.hasOwn(LEGAL, key) ? LEGAL[key] : undefined;
}
