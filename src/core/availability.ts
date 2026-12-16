// Times to offer an employer for the next round, and interviews that overlap. Pure functions over the
// recorded interviews, all in the computer's local wall-clock time; nothing is stored. An online
// assessment's time is when it is due, so it never counts as busy.
import { addDays } from "./day.ts";
import type { Interview, UpcomingInterview } from "./interviews.ts";
import { convertStamp, isZone, type Zone } from "./zones.ts";

/** Minutes kept free on each side of a booked interview. */
export const BUFFER_MINUTES = 15;

export interface AvailabilityOptions {
  /** Weekdays to list, starting tomorrow. */
  days: number;
  /** The working window, minutes after midnight. */
  from: number;
  to: number;
  /** The shortest gap worth offering. */
  minutes: number;
  /** The zone to write the times in; the computer's when absent. The window stays local. */
  zone?: Zone;
}

export const DEFAULT_AVAILABILITY: AvailabilityOptions = { days: 5, from: 9 * 60, to: 17 * 60, minutes: 60 };

export interface FreeDay {
  day: string;
  /** Free ranges in minutes after midnight, earliest first. */
  ranges: [number, number][];
}

const clockMinutes = (s: string | null): number | undefined => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};

export const clockValue = (n: number): string => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** Options from the job page's query; anything missing or unusable falls back to the default. */
export function availabilityOptions(q: { get(name: string): string | null }): AvailabilityOptions {
  const whole = (name: string, fallback: number, min: number, max: number) => {
    const n = Number(q.get(name) || fallback);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  let from = clockMinutes(q.get("from")) ?? DEFAULT_AVAILABILITY.from;
  let to = clockMinutes(q.get("to")) ?? DEFAULT_AVAILABILITY.to;
  if (to <= from) ({ from, to } = DEFAULT_AVAILABILITY);
  const zone = q.get("tz");
  return { ...(isZone(zone) ? { zone } : {}), days: whole("days", DEFAULT_AVAILABILITY.days, 1, 15), from, to, minutes: whole("minutes", DEFAULT_AVAILABILITY.minutes, 15, 480) };
}

type Timed = Pick<Interview, "at" | "minutes" | "kind" | "outcome">;

const occupies = (i: Timed) => i.kind !== "assessment" && i.outcome !== "cancelled";
/** Wall-clock minutes on one fixed scale, so ranges compare across midnight. */
const stamp = (at: string) => Date.parse(`${at}:00Z`) / 60_000;

/** The free ranges on each of the next weekdays after `today`; a full day has none. */
export function freeTimes(interviews: Timed[], today: string, o: AvailabilityOptions): FreeDay[] {
  const busy = interviews
    .filter(occupies)
    .map((i) => [stamp(i.at) - BUFFER_MINUTES, stamp(i.at) + i.minutes + BUFFER_MINUTES] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: FreeDay[] = [];
  for (let day = addDays(today, 1); out.length < o.days; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const midnight = stamp(`${day}T00:00`);
    const ranges: [number, number][] = [];
    let cursor = o.from;
    for (const [start, end] of busy) {
      const s = start - midnight;
      const e = end - midnight;
      if (e <= cursor || s >= o.to) continue;
      if (s - cursor >= o.minutes) ranges.push([cursor, s]);
      cursor = e;
    }
    if (o.to - cursor >= o.minutes) ranges.push([cursor, o.to]);
    out.push({ day, ranges });
  }
  return out;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const spoken = (n: number) => `${Math.floor(n / 60) % 12 || 12}:${String(n % 60).padStart(2, "0")} ${n % (24 * 60) < 12 * 60 ? "AM" : "PM"}`;

/**
 * The free times as another zone's clock shows them, grouped by the day each range starts there.
 * A range running past midnight ends above 24 hours.
 */
export function inZone(free: FreeDay[], zone: string, from?: string): FreeDay[] {
  const days = new Map<string, [number, number][]>();
  for (const d of free) {
    for (const range of d.ranges) {
      const [a, b] = range.map((n) => convertStamp(`${d.day}T${clockValue(n)}`, from, zone)) as [string, string];
      const day = a.slice(0, 10);
      const start = stamp(a) - stamp(`${day}T00:00`);
      days.set(day, [...(days.get(day) ?? []), [start, start + stamp(b) - stamp(a)]]);
    }
  }
  return [...days].map(([day, ranges]) => ({ day, ranges }));
}

/** A time zone (the computer's by default) as people write it ("Eastern Time"), for the day given. */
export function zoneName(day: string, zone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(new Date(`${day}T12:00:00`));
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** The text to paste into a reply; empty when no day has room. */
export function availabilityText(free: FreeDay[], zone: string): string {
  const lines = free
    .filter((d) => d.ranges.length)
    .map((d) => {
      const date = new Date(`${d.day}T00:00:00Z`);
      const times = d.ranges.map(([a, b]) => `${spoken(a)} to ${spoken(b)}${b > 24 * 60 ? " (next day)" : ""}`).join(", ");
      return `- ${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}: ${times}`;
    });
  return lines.length ? [`I am available at these times${zone ? ` (${zone})` : ""}:`, ...lines].join("\n") : "";
}

/**
 * For each interview still ahead with no outcome, the others booked over the same time (no buffer:
 * back-to-back is not a clash). `now` is a local stamp, YYYY-MM-DDTHH:MM.
 */
export function clashes(interviews: UpcomingInterview[], now: string): Map<number, UpcomingInterview[]> {
  const ahead = interviews.filter((i) => occupies(i) && !i.outcome && stamp(i.at) + i.minutes > stamp(now));
  const out = new Map<number, UpcomingInterview[]>();
  for (const a of ahead) {
    const over = ahead.filter((b) => b.id !== a.id && stamp(a.at) < stamp(b.at) + b.minutes && stamp(b.at) < stamp(a.at) + a.minutes);
    if (over.length) out.set(a.id, over);
  }
  return out;
}
