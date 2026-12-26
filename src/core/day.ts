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

/** US holidays with a fixed date; on a weekend they are kept on the Friday before or the Monday after. */
const FIXED_HOLIDAYS = new Set(["01-01", "06-19", "07-04", "12-25"]);

/** A weekday when US offices are open: not New Year, MLK, Memorial, Juneteenth, 4 July, Labor Day, Thanksgiving, the Friday after it, or Christmas. */
export function isWorkday(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const fixed = (n: number) => FIXED_HOLIDAYS.has(addDays(day, n).slice(5));
  if (fixed(0) || (weekday === 5 && fixed(1)) || (weekday === 1 && fixed(-1))) return false;
  const month = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  if (weekday === 1) return !((month === 1 && d > 14 && d < 22) || (month === 5 && d > 24) || (month === 9 && d < 8));
  return !(month === 11 && ((weekday === 4 && d > 21 && d < 29) || (weekday === 5 && d > 22 && d < 30)));
}

/** The day itself, or the next one when offices are open. */
export function nextWorkday(day: string): string {
  let d = day;
  while (!isWorkday(d)) d = addDays(d, 1);
  return d;
}

/** Monday of the week that `day` falls in. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}
