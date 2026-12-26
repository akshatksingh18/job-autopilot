// People the user knows, imported from a CSV they export themselves (a LinkedIn "Connections.csv"
// or any sheet with name and company columns), matched to job companies for referral asks.
import { employerKey } from "../sources/h1b.ts";
import { atEnd } from "./text.ts";

export interface ContactRow {
  name: string;
  company: string;
  title: string | null;
  url: string | null;
  email: string | null;
  connectedOn: string | null;
  /** Relationship strength 0-100 from another tool (for example a networking dashboard); null when unknown. */
  strength: number | null;
  /** Last conversation, YYYY-MM-DD; null when unknown. */
  lastContact: string | null;
  /** The other tool's own label for the relationship, such as "Strong" or "Warm". */
  tier: string | null;
  /** Referral status the user tracks elsewhere, such as "Requested" or "Offered". */
  referral: string | null;
  /** True when the other tool marks a shared school as verified. */
  alumni: boolean;
}

export interface Connection extends ContactRow {
  id: number;
  companyKey: string;
  source: string;
  addedAt: string;
}

/** RFC 4180 CSV: quoted cells, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string, separator = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const COLUMNS: Record<keyof ContactRow | "first" | "last", RegExp> = {
  first: /^first ?name$/,
  last: /^(last ?name|surname|family name)$/,
  name: /^(full ?name|name|contact)$/,
  company: /^(company|organi[sz]ation|employer|current company)$/,
  title: /^(position|title|job title|role)$/,
  url: /^(url|profile url|linkedin|linkedin url|profile)$/,
  email: /^(email|email address|e-mail)$/,
  connectedOn: /^(connected on|connected|since)$/,
  strength: /^(strength|warmth|activity|relationship strength)$/,
  lastContact: /^(last contact|last contacted|last message)$/,
  tier: /^(tier|relationship)$/,
  referral: /^(referral|referral status)$/,
  alumni: /^(alumni)$/,
};

const MAX_ROWS = 20_000;

/**
 * Contacts from a CSV export. LinkedIn's file starts with a few "Notes" lines before the header,
 * so the header is the first row that names a company column and a name column.
 */
export function parseContacts(text: string): { rows: ContactRow[]; skipped: number } {
  const table = parseCsv(text);
  const key = (h: string) => h.trim().toLowerCase().replace(/[_]+/g, " ");
  const headerAt = table.findIndex((r) => {
    const hs = r.map(key);
    return hs.some((h) => COLUMNS.company.test(h)) && hs.some((h) => COLUMNS.name.test(h) || COLUMNS.first.test(h));
  });
  if (headerAt < 0) return { rows: [], skipped: table.length };
  const hs = (table[headerAt] ?? []).map(key);
  const col = (k: keyof typeof COLUMNS) => hs.findIndex((h) => COLUMNS[k].test(h));
  const at = {
    first: col("first"), last: col("last"), name: col("name"), company: col("company"), title: col("title"),
    url: col("url"), email: col("email"), connectedOn: col("connectedOn"), strength: col("strength"), lastContact: col("lastContact"),
    tier: col("tier"), referral: col("referral"), alumni: col("alumni"),
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim().slice(0, 300) : "");
  const rows: ContactRow[] = [];
  let skipped = 0;
  for (const r of table.slice(headerAt + 1, headerAt + 1 + MAX_ROWS)) {
    const row = contactRow({
      name: get(r, at.name) || [get(r, at.first), get(r, at.last)].filter(Boolean).join(" "),
      company: get(r, at.company),
      title: get(r, at.title),
      url: get(r, at.url),
      email: get(r, at.email),
      connectedOn: get(r, at.connectedOn),
      strength: get(r, at.strength),
      lastContact: get(r, at.lastContact),
      tier: get(r, at.tier),
      referral: get(r, at.referral),
      alumni: get(r, at.alumni),
    });
    if (row) rows.push(row);
    else skipped++;
  }
  return { rows, skipped };
}

/** The exchange format another local tool writes for this one (see docs/architecture.md). */
export const CONTACTS_FORMAT = "job-autopilot-contacts/1";

/** A validated contact from loosely typed input, or null when it has no usable name or company. */
function contactRow(o: Record<string, unknown>): ContactRow | null {
  const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, 300) : "");
  const name = str(o.name);
  const company = str(o.company);
  if (!name || !company || employerKey(company).length < 2) return null;
  const url = str(o.url);
  const rawStrength = str(o.strength) || str(o.activity);
  const strength = rawStrength === "" ? NaN : Number(rawStrength);
  const last = str(o.lastContact);
  return {
    name,
    company,
    title: str(o.title) || null,
    url: /^https?:\/\//i.test(url) ? url : null,
    email: str(o.email) || null,
    connectedOn: str(o.connectedOn) || str(o.connected) || null,
    strength: Number.isFinite(strength) ? Math.max(0, Math.min(100, Math.round(strength))) : null,
    lastContact: /^\d{4}-\d{2}-\d{2}/.test(last) ? last.slice(0, 10) : null,
    tier: str(o.tier).slice(0, 40) || null,
    referral: str(o.referral).slice(0, 60) || null,
    alumni: o.alumni === true || str(o.alumni).toLowerCase() === "verified",
  };
}

/**
 * Contacts from the JSON exchange format: {"format": "job-autopilot-contacts/1", "contacts": [...]},
 * each with name and company, and optionally url, title, activity (or strength) 0-100, tier,
 * lastContact, connected, referral and alumni. The file is the whole list: importing it replaces
 * every contact, so people the other tool leaves out (muted ones, say) disappear here too.
 */
export function parseContactsJson(text: string): { rows: ContactRow[]; skipped: number } {
  let doc: unknown;
  try {
    doc = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("not valid JSON");
  }
  return readContacts(doc);
}

/** The same, from an answer that is already parsed. */
export function readContacts(doc: unknown): { rows: ContactRow[]; skipped: number } {
  const d = doc as { format?: unknown; contacts?: unknown };
  if (d?.format !== CONTACTS_FORMAT || !Array.isArray(d.contacts)) throw new Error(`expected {"format": "${CONTACTS_FORMAT}", "contacts": [...]}`);
  const rows: ContactRow[] = [];
  let skipped = 0;
  for (const c of d.contacts.slice(0, MAX_ROWS)) {
    const row = c && typeof c === "object" ? contactRow(c as Record<string, unknown>) : null;
    if (row) rows.push(row);
    else skipped++;
  }
  return { rows, skipped };
}

/** CSV or exchange-format JSON, told apart by the first character. */
export function parseContactsAny(text: string): { rows: ContactRow[]; skipped: number; exchange: boolean } {
  return /^\uFEFF?\s*\{/.test(text) ? { ...parseContactsJson(text), exchange: true } : { ...parseContacts(text), exchange: false };
}

/** Someone who said in public that they would refer people, as the user noted it beside the job. */
export interface ReferralOffer {
  name: string;
  url: string | null;
  addedAt: string;
}

/** A first message to someone who offered referrals: the role, room for why it fits, and nothing to chase. */
export function offerReply(offer: Pick<ReferralOffer, "name">, job: { title: string; company: string; url: string }, senderName?: string): string {
  return [
    `Hi ${offer.name.split(/\s+/)[0] ?? offer.name},`,
    "",
    `I saw your post offering a referral at ${atEnd(job.company)}. I'd like to be considered for the ${job.title} role${job.url ? ` (${job.url})` : ""}.`,
    "Why I fit: [one or two lines, with one result].",
    "I can send my resume and anything else the form needs. Thanks for offering.",
    "",
    senderName?.trim() || "",
  ]
    .join("\n")
    .trimEnd();
}

/** The timeline note recorded when the user says they asked someone for a referral. */
export const referralAskNote = (name: string): string => `Asked ${name} for a referral.`;
export const isReferralAsk = (note: string | null | undefined): boolean => /^Asked .+ for a referral\.$/s.test(note ?? "");

/** Opens the longer draft for this person and job in the people pages, which find the person by profile address or name. */
export const peopleDraftLink = (contact: Pick<Connection, "name" | "url">, job: { id: number; title: string; company: string; url: string }): string =>
  `/people/#people&${new URLSearchParams({ ask: contact.url ?? contact.name, job: String(job.id), title: job.title, at: job.company, url: job.url }).toString()}`;

/** A short referral ask the user can copy, edit and send themselves. */
export function referralNote(contact: Pick<Connection, "name">, job: { title: string; company: string; url: string }, senderName?: string): string {
  const first = contact.name.split(/\s+/)[0] ?? contact.name;
  return [
    `Hi ${first},`,
    "",
    `I hope you're doing well. I'm applying for the ${job.title} role at ${job.company} (${job.url}) and it looks like a strong fit for my background.`,
    "Would you be open to referring me, or telling me a bit about the team? I'm happy to send my resume and a short summary to make it easy.",
    "",
    "Thanks either way,",
    senderName?.trim() || "",
  ]
    .join("\n")
    .trimEnd();
}
