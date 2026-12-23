// Local exports: follow-up dates as an iCalendar file, applications as CSV, open jobs as exchange JSON.
import { countriesOf } from "./countries.ts";
import type { JobRecord } from "./types.ts";
import { dayOf } from "./day.ts";
import { INTERVIEW_KINDS, type UpcomingInterview } from "./interviews.ts";

export interface FollowUp {
  jobId: number;
  title: string;
  company: string;
  stage: string;
  /** YYYY-MM-DD */
  date: string;
  url: string;
}

/** A day something is due: a stated application deadline, or an offer's decision date. */
export interface ApplyBy {
  jobId: number;
  title: string;
  company: string;
  /** YYYY-MM-DD */
  date: string;
  url: string;
}

/** RFC 5545 text escaping. */
function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** RFC 5545 line folding at 75 octets. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch, "utf8");
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Local "YYYY-MM-DDTHH:MM" plus minutes, as an iCalendar floating time (no zone: the user's own clock). */
function floating(at: string, plusMinutes = 0): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(at);
  if (!m) return undefined;
  const t = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]! + plusMinutes));
  return t.toISOString().slice(0, 16).replace(/[-:]/g, "") + "00";
}

/**
 * All-day events, one per follow-up, and timed events for interviews; stable UIDs so re-importing
 * updates instead of duplicating. A cancelled interview stays as a cancelled event so calendars drop it.
 */
export function followUpsIcs(items: FollowUp[], now = Date.now(), interviews: UpcomingInterview[] = [], deadlines: ApplyBy[] = [], decisions: ApplyBy[] = []): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//job-autopilot//follow-ups//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Job follow-ups and interviews"];
  for (const i of interviews) {
    // An assessment's time is its due time, so its block ends there.
    const due = i.kind === "assessment";
    const start = floating(i.at, due ? -i.minutes : 0);
    const end = floating(i.at, due ? 0 : i.minutes);
    if (!start || !end) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:job-${i.jobId}-interview-${i.id}@job-autopilot.local`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      fold(`SUMMARY:${icsText(`${INTERVIEW_KINDS[i.kind]}${due ? " due" : " interview"}: ${i.title} — ${i.company}`)}`),
      fold(`DESCRIPTION:${icsText([i.withWhom && `With: ${i.withWhom}`, i.notes].filter(Boolean).join("\n"))}`),
      ...(i.location ? [fold(`LOCATION:${icsText(i.location)}`)] : []),
      ...(i.outcome === "cancelled" ? ["STATUS:CANCELLED"] : []),
      "END:VEVENT",
    );
  }
  for (const f of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) continue;
    const start = f.date.replace(/-/g, "");
    const end = new Date(Date.parse(`${f.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:job-${f.jobId}-follow-up@job-autopilot.local`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      fold(`SUMMARY:${icsText(`Follow up: ${f.title} — ${f.company}`)}`),
      fold(`DESCRIPTION:${icsText(`Stage: ${f.stage}`)}`),
      ...(/^https?:\/\//i.test(f.url) ? [fold(`URL:${f.url.replace(/[\r\n]/g, "")}`)] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  const dated = [...deadlines.map((d) => ({ ...d, uid: "deadline", label: "Apply by" })), ...decisions.map((d) => ({ ...d, uid: "offer", label: "Offer decision due" }))];
  for (const d of dated) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:job-${d.jobId}-${d.uid}@job-autopilot.local`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${d.date.replace(/-/g, "")}`,
      `DTEND;VALUE=DATE:${new Date(Date.parse(`${d.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "")}`,
      fold(`SUMMARY:${icsText(`${d.label}: ${d.title} — ${d.company}`)}`),
      ...(/^https?:\/\//i.test(d.url) ? [fold(`URL:${d.url.replace(/[\r\n]/g, "")}`)] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/**
 * One CSV cell. Values starting with = + - @ (or tab / CR) are prefixed with a quote so a
 * spreadsheet never runs posting text as a formula.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export const JOBS_FORMAT = "job-autopilot-jobs/1";

/**
 * Open jobs in the exchange format another local tool (for example a networking dashboard) reads
 * to show "open roles that fit" next to the people it knows. Only job facts; no profile data.
 * Fields are only ever added under this format name. `text` adds each posting's own words.
 */
export function jobsExchange(jobs: JobRecord[], baseUrl: string, keyOf: (company: string) => string, now = new Date(), o: { text?: boolean | undefined } = {}): string {
  return (
    JSON.stringify(
      {
        format: JOBS_FORMAT,
        generated: now.toISOString(),
        jobs: jobs.map((j) => ({
          company: j.company,
          companyKey: keyOf(j.company),
          title: j.title,
          url: j.url,
          score: j.score?.total ?? null,
          visa: j.visa.status,
          location: j.locationText,
          countries: countriesOf(j.locationText),
          remote: j.remote,
          firstSeen: dayOf(j.firstSeen),
          stage: j.stage,
          appUrl: new URL(`job/${j.id}`, baseUrl).toString(),
          ...(o.text ? { text: j.description } : {}),
        })),
      },
      null,
      1,
    ) + "\n"
  );
}
