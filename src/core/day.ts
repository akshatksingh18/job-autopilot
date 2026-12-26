// Calendar days as the user sees them. Times are stored as ISO instants (UTC); anything shown or
// compared as a day is the local date, so an evening west of UTC is still today.

/** The local calendar date, YYYY-MM-DD. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The local day of a stored time. A date without a time is already a day and is kept. */
export function dayOf(value: string): string {
  if (value.length <= 10) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : localDay(d);
}

/** A day as pages show it: "Dec 25", with the year when it is not this one. */
export function dayText(value: string, now = new Date()): string {
  const day = dayOf(value);
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  const year = d.getUTCFullYear() === now.getFullYear() ? {} : { year: "numeric" as const };
  return d.toLocaleString("en-US", { ...year, month: "short", day: "numeric", timeZone: "UTC" });
}

/** A stored time on the user's clock: "Dec 25, 6:26 PM", with the year when it is not this one. */
export function clockText(at: string, now = new Date()): string {
  const d = new Date(at);
  const year = d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const };
  return d.toLocaleString("en-US", { ...year, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A day as it reads in a letter: "December 5, 2026". */
export function letterDay(value: string): string {
  return new Date(`${dayOf(value)}T00:00:00Z`).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** How long ago something was, in words: "yesterday", "12 days ago", "8 months ago", "over a year ago". */
export function agoText(days: number): string {
  const d = Math.floor(days);
  if (d < 1) return "today";
  if (d === 1) return "yesterday";
  if (d < 60) return `${d} days ago`;
  if (d < 365) return `${Math.min(11, Math.round(d / 30.4))} months ago`;
  return d < 730 ? "over a year ago" : `over ${Math.floor(d / 365)} years ago`;
}

/** The calendar date `n` days after `day` (negative for before). */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Monday of the week that `day` falls in. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}
