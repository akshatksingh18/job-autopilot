// Employers licensed to sponsor workers in the UK, from the Home Office register on GOV.UK.
//   Register: https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers
//   Lookup:   https://www.gov.uk/api/content/... names the current CSV, whose address changes each update
//   Terms:    Open Government Licence v3.0
// One row is one employer and route; "Skilled Worker" is the route for ordinary hiring.

import { employerKey, parseDelimited, sameBusiness } from "./h1b.ts";
import { normalizeText } from "../core/text.ts";

export const UK_REGISTER_PAGE = "https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers";
export const UK_REGISTER_LOOKUP = "https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers";
export const SKILLED_WORKER = "Skilled Worker";

export interface UkSponsor {
  name: string;
  town: string;
  routes: string[];
  /** Every licence is B rated: the employer must fix problems before it can sponsor anyone new. */
  bRated: boolean;
}

/** A register entry as found for one company. */
export interface UkSponsorFound extends UkSponsor {
  match: "exact" | "similar";
}

/** The current CSV's address from the publication's own record; only GOV.UK's file host is accepted. */
export function ukRegisterFile(json: unknown): string {
  const files = (json as { details?: { attachments?: unknown } } | null)?.details?.attachments;
  for (const f of Array.isArray(files) ? files : []) {
    const { url, content_type: type } = f as { url?: unknown; content_type?: unknown };
    if (typeof url === "string" && type === "text/csv" && url.startsWith("https://assets.publishing.service.gov.uk/")) return url;
  }
  throw new Error("GOV.UK's page names no CSV file; the register may have moved");
}

const TRADING_AS = /\s+(?:t\s*\/\s*a|trading as|d\s*\/?\s*b\s*\/?\s*a)\s+/i;

/** Every employer by the names it can be looked up under: its legal name and any trading name. */
export function parseUkRegister(text: string): Map<string, UkSponsor> {
  const rows = parseDelimited(text);
  const header = (rows[0] ?? []).map(normalizeText);
  const at = (re: RegExp) => header.findIndex((h) => re.test(h));
  const [name, town, type, route] = [at(/organisation name/), at(/town|city/), at(/rating/), at(/^route$/)];
  if (name < 0 || type < 0 || route < 0) throw new Error("no organisation, rating and route columns found; is this the register of licensed sponsors?");
  const out = new Map<string, UkSponsor>();
  for (const r of rows.slice(1)) {
    const org = (r[name] ?? "").replace(/\s+/g, " ").trim();
    const via = (r[route] ?? "").trim();
    if (!org || !via) continue;
    const bRated = /\bB rating\b/i.test(r[type] ?? "");
    for (const key of new Set(org.split(TRADING_AS).map(employerKey))) {
      if (key.length < 2) continue;
      const known = out.get(key);
      if (!known) {
        out.set(key, { name: org, town: (r[town] ?? "").trim(), routes: [via], bRated });
        continue;
      }
      // Two employers can share a name; the one that hires through the ordinary route is shown.
      if (via === SKILLED_WORKER && !known.routes.includes(via)) Object.assign(known, { name: org, town: (r[town] ?? "").trim() });
      if (!known.routes.includes(via)) known.routes.push(via);
      known.bRated &&= bRated;
    }
  }
  return out;
}

const UK_TAIL: ReadonlySet<string> = new Set(["uk", "gb", "britain", "united", "kingdom", "london", "europe", "emea", "international", "global", "group", "operations", "trading", "bank"]);

/**
 * How well a register name fits a company: "exact" when it adds at most the words a UK arm has
 * ("Globex UK Limited"), "similar" when it adds other corporate words ("Globex Systems"), else undefined.
 */
export function ukMatch(key: string, full: string): "exact" | "similar" | undefined {
  return armMatch(key, full, UK_TAIL);
}

/** The same for any country, given the words its local arms add. */
export function armMatch(key: string, full: string, tail: ReadonlySet<string>): "exact" | "similar" | undefined {
  if (!sameBusiness(key, full, tail)) return undefined;
  return full.slice(key.length).trim().split(" ").every((w) => !w || tail.has(w) || w === "ai") ? "exact" : "similar";
}
