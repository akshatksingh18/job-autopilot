// Time zones for interview times. Interviews are kept in the computer's local wall-clock time; these
// pure functions convert to and from another zone and find the zone an employer's email uses.
// An undefined zone means the computer's own.

export const ZONES = {
  "America/New_York": "Eastern",
  "America/Chicago": "Central",
  "America/Denver": "Mountain",
  "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
  UTC: "UTC",
  "Europe/London": "UK",
  "Europe/Berlin": "Central European",
  "Asia/Kolkata": "India",
  "Asia/Singapore": "Singapore",
  "Australia/Sydney": "Sydney",
} as const;
export type Zone = keyof typeof ZONES;

export const isZone = (v: string | null | undefined): v is Zone => Object.hasOwn(ZONES, v ?? "");

/** The computer's zone id. */
export const localZone = (): string => new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone;

const formats = new Map<string, Intl.DateTimeFormat>();

/** The wall clock in a zone at an instant, as if it were UTC, in milliseconds. */
function wallAt(instant: number, zone: string | undefined): number {
  const key = zone ?? "";
  let f = formats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    formats.set(key, f);
  }
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!);
}

/**
 * The same instant as another zone's wall clock: "YYYY-MM-DDTHH:MM" in `from`, written for `to`.
 * A time the clocks skip in spring comes out an hour later.
 */
export function convertStamp(at: string, from: string | undefined, to: string | undefined): string {
  const wall = Date.parse(`${at}:00Z`);
  // The offset depends on the instant, so guess with the offset at `wall` and correct once.
  const first = wall - (wallAt(wall, from) - wall);
  let instant = wall - (wallAt(first, from) - first);
  if (wallAt(instant, from) !== wall) instant = Math.max(first, instant);
  return new Date(wallAt(instant, to)).toISOString().slice(0, 16);
}

// An abbreviation counts only right after a clock time or in brackets, so "CT scan" is not a zone.
const ABBREVIATION = /(?:\d(?::[0-5]\d)?\s*(?:[AaPp]\.?[Mm]\.?)?\s*\(?|\()(ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|UTC|GMT|BST|CET|CEST)(?![\w+-])/;
const NAMED = /\b(Central European|Eastern|Central|Mountain|Pacific)(?:\s+(?:Standard|Daylight|Summer))?\s+Time\b/i;

const BY_WORD: Record<string, Zone> = {
  et: "America/New_York", est: "America/New_York", edt: "America/New_York", eastern: "America/New_York",
  ct: "America/Chicago", cst: "America/Chicago", cdt: "America/Chicago", central: "America/Chicago",
  mt: "America/Denver", mst: "America/Denver", mdt: "America/Denver", mountain: "America/Denver",
  pt: "America/Los_Angeles", pst: "America/Los_Angeles", pdt: "America/Los_Angeles", pacific: "America/Los_Angeles",
  utc: "UTC", gmt: "UTC", bst: "Europe/London", cet: "Europe/Berlin", cest: "Europe/Berlin", "central european": "Europe/Berlin",
};

/** The first time zone the text states; IST is left alone, as it means three different zones. */
export function findZone(text: string): Zone | undefined {
  const found = [ABBREVIATION.exec(text), NAMED.exec(text)].filter((m) => m !== null).sort((a, b) => a.index - b.index)[0];
  return found ? BY_WORD[found[1]!.toLowerCase().replace(/\s+/g, " ")] : undefined;
}
