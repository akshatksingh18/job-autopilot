// Local exports: follow-up dates as an iCalendar file, applications as CSV, open jobs as exchange JSON.
import type { JobRecord } from "./types.ts";

export interface FollowUp {
  jobId: number;
  title: string;
  company: string;
  stage: string;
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

/** All-day events, one per follow-up; stable UIDs so re-importing updates instead of duplicating. */
export function followUpsIcs(items: FollowUp[], now = Date.now()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//job-autopilot//follow-ups//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Job follow-ups"];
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
 */
export function jobsExchange(jobs: JobRecord[], baseUrl: string, keyOf: (company: string) => string, now = new Date()): string {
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
          remote: j.remote,
          firstSeen: j.firstSeen.slice(0, 10),
          stage: j.stage,
          appUrl: new URL(`job/${j.id}`, baseUrl).toString(),
        })),
      },
      null,
      1,
    ) + "\n"
  );
}
