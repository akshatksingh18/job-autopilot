// The changes Claude may make or suggest: few, small, and each kept so it can be taken back.

import { atEnd } from "../core/text.ts";
import { STAGES, type Stage } from "../core/types.ts";
import type { Config } from "../config.ts";
import type { Store } from "../db/store.ts";
import { STAGE_LABELS } from "../web/views.ts";

export const CHANGE_TOOLS = ["save_job", "set_stage", "add_note"] as const;
export type ChangeTool = (typeof CHANGE_TOOLS)[number];

/** A change checked against what is stored now, ready to make. */
export interface Change {
  jobId: number;
  /** The change as a question to the user. */
  ask: string;
  /** What is said once it is made. */
  done: string;
  stage?: Stage | undefined;
  note?: string | undefined;
}

/** A change that was made, with the job as it was before and after. */
export interface MadeChange {
  id: number;
  at: string;
  jobId: number;
  done: string;
  /** Whether it was made from Claude Code rather than by the user pressing Do it. */
  outside: boolean;
  before: string;
  after: string;
}

const KEY = "claude_changes";
/** Changes kept for taking back. */
const KEPT = 10;
const NOTE_LIMIT = 500;
export const NO_JOB = "There is no job with that number. Use find_jobs or list_applications to get it.";

export const isChangeTool = (name: string): name is ChangeTool => (CHANGE_TOOLS as readonly string[]).includes(name);

export function jobIdOf(input: Record<string, unknown>): number | undefined {
  const id = typeof input.job === "string" && /^\d{1,12}$/.test(input.job) ? Number(input.job) : input.job;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/** Reads what Claude asked for; a string says why it can't be done. */
export function planChange(store: Store, tool: ChangeTool, input: Record<string, unknown>): Change | string {
  const jobId = jobIdOf(input);
  const job = jobId === undefined ? undefined : store.getJob(jobId);
  if (!job) return NO_JOB;
  const name = `${job.title} at ${job.company}`;
  const now = store.application(job.id)?.stage;
  const note = (typeof input.note === "string" ? input.note : "").replace(/\s+/g, " ").trim();
  if (note.length > NOTE_LIMIT) return `Keep the note under ${NOTE_LIMIT} characters.`;
  if (tool === "save_job") return now && now !== "dismissed" ? `${name} is already in Applications, at ${STAGE_LABELS[now]}.` : { jobId: job.id, stage: "saved", ask: `Save ${name}?`, done: `Saved ${atEnd(name)}.` };
  if (tool === "add_note") {
    if (!note) return "Say what the note is.";
    if (!now) return `${name} is not in Applications yet. Save it first.`;
    return { jobId: job.id, note, ask: `Add this note to ${name}? “${note}”`, done: `Noted on ${name}: “${note}”` };
  }
  const stage = STAGES.find((s) => s === input.stage);
  if (!stage) return `The stage must be one of: ${STAGES.join(", ")}.`;
  if (stage === now) return `${name} is already at ${STAGE_LABELS[stage]}.`;
  const why = note ? `, with the note “${note}”` : "";
  return { jobId: job.id, stage, ...(note ? { note } : {}), ask: `Move ${name} to ${STAGE_LABELS[stage]}${why}?`, done: `Moved ${name} to ${STAGE_LABELS[stage]}${why}.` };
}

export function madeChanges(store: Store): MadeChange[] {
  try {
    const v: unknown = JSON.parse(store.meta(KEY) ?? "[]");
    return Array.isArray(v) ? (v as MadeChange[]) : [];
  } catch {
    return [];
  }
}

/** Makes a change and keeps what it takes to undo it, newest first. */
export function makeChange(store: Store, config: Pick<Config, "followUpDays">, c: Change, outside: boolean, now = new Date().toISOString()): MadeChange {
  const before = store.moveCheckpoint(c.jobId);
  if (c.stage) store.setStage(c.jobId, c.stage, c.note, now, { followUpDays: config.followUpDays });
  else store.addNote(c.jobId, c.note!, now);
  const list = madeChanges(store);
  const made: MadeChange = { id: Math.max(0, ...list.map((m) => m.id)) + 1, at: now, jobId: c.jobId, done: c.done, outside, before, after: store.moveCheckpoint(c.jobId) };
  store.setMeta(KEY, JSON.stringify([made, ...list].slice(0, KEPT)));
  return made;
}

/** Takes a change back, the latest one unless named; false when the job has changed since. */
export function undoChange(store: Store, id?: number): { change: MadeChange; undone: boolean } | undefined {
  const list = madeChanges(store);
  const change = id === undefined ? list[0] : list.find((m) => m.id === id);
  if (!change) return undefined;
  const undone = store.restoreCheckpoint(change.jobId, change.before, change.after);
  if (undone) store.setMeta(KEY, JSON.stringify(list.filter((m) => m !== change)));
  return { change, undone };
}
