// The questions on a job's own application form, where the job board publishes them.
//   Greenhouse: https://docs.greenhouse.io/job-board.html (Retrieve a job, questions=true)
// Read only when the user asks for one job; nothing is ever sent to a form.

import type { FormField, JobForm } from "../core/formread.ts";
import type { JobRecord } from "../core/types.ts";
import { fetchJson, type HttpOptions } from "./http.ts";

const MOST_FIELDS = 80;
const MOST_OPTIONS = 60;

/** The board and id to ask for; undefined where the job's board does not publish its form. */
function greenhouseRef(job: Pick<JobRecord, "source" | "listingKey" | "externalId">): { board: string; id: string } | undefined {
  const board = /^greenhouse:([A-Za-z0-9._-]{1,80})$/.exec(job.listingKey ?? "")?.[1];
  return job.source === "greenhouse" && board && /^\d+$/.test(job.externalId) ? { board, id: job.externalId } : undefined;
}

export const publishesForm = (job: Pick<JobRecord, "source" | "listingKey" | "externalId">): boolean => !!greenhouseRef(job);

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);
const words = (v: unknown): string => (typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500) : "");

export function parseGreenhouseForm(data: unknown): JobForm {
  const d = (data ?? {}) as Row;
  const fields: FormField[] = [];
  for (const q of [...rows(d.questions), ...rows(d.location_questions)]) {
    const inputs = rows(q.fields).filter((f) => f.type !== "input_hidden");
    const label = words(q.label);
    if (!label || !inputs.length || fields.length >= MOST_FIELDS) continue;
    const select = inputs.find((f) => String(f.type).startsWith("multi_value"));
    fields.push({
      label,
      required: q.required === true,
      kind: inputs.some((f) => f.type === "input_file") ? "file" : select ? "choice" : "text",
      options: select ? rows(select.values).map((v) => words(v.label)).filter(Boolean).slice(0, MOST_OPTIONS) : [],
    });
  }
  const about = (d.demographic_questions ?? {}) as Row;
  return { fields, voluntary: rows(about.questions).length + rows(d.compliance).reduce((n, c) => n + rows(c.questions).length, 0) };
}

export async function fetchJobForm(job: Pick<JobRecord, "source" | "listingKey" | "externalId">, http: HttpOptions = {}): Promise<JobForm> {
  const ref = greenhouseRef(job);
  if (!ref) throw new Error("This job's board does not publish its form");
  return parseGreenhouseForm(await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${ref.board}/jobs/${ref.id}?questions=true`, { timeoutMs: 15_000, totalMs: 25_000, retries: 1, ...http }));
}
