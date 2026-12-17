// Weekly review: what happened in the last few calendar weeks (Monday start), side by side, with a
// plain reading of the pace. Deterministic; nothing is stored or sent.

import { IMPORT_UNDATED_NOTE } from "./applications.ts";
import { addDays, dayOf, localDay, mondayOf } from "./day.ts";
import { wasApplied, type AppHistory } from "./insights.ts";

export interface WeekRow {
  /** Monday, YYYY-MM-DD. */
  week: string;
  applied: number;
  /** Applications whose first employer answer (screen, interview, offer or rejection) came this week. */
  heardBack: number;
  /** Applications that first reached an interview this week. */
  interviews: number;
  offers: number;
  rejections: number;
}

export interface Review {
  /** This week so far first, then the weeks before it. */
  weeks: WeekRow[];
  /** Plain sentences about the last full week, empty when nothing happened in the weeks shown. */
  reading: string[];
}

const ANSWER = new Set(["screening", "interviewing", "offer", "accepted", "rejected"]);
const INTERVIEW = new Set(["interviewing", "offer", "accepted"]);

/** The local day a stage was first reached on or after `from`, ignoring imported records with no date. */
function firstDay(h: AppHistory, stages: Set<string>, from: string | null): string | null {
  let best: string | null = null;
  for (const e of h.events) {
    if (!stages.has(e.stage) || e.note === IMPORT_UNDATED_NOTE) continue;
    if (from && e.at < from) continue;
    if (best === null || e.at < best) best = e.at;
  }
  return best === null ? null : dayOf(best);
}

export function buildReview(all: AppHistory[], opts: { now?: number; weeks?: number; goal?: number } = {}): Review {
  const now = opts.now ?? Date.now();
  const count = Math.max(2, opts.weeks ?? 4);
  const thisMonday = mondayOf(localDay(new Date(now)));
  const rows: WeekRow[] = [];
  for (let i = 0; i < count; i++) rows.push({ week: addDays(thisMonday, -7 * i), applied: 0, heardBack: 0, interviews: 0, offers: 0, rejections: 0 });
  const slot = (day: string | null): WeekRow | undefined => (day ? rows.find((r) => mondayOf(day) === r.week) : undefined);

  for (const h of all) {
    if (!wasApplied(h)) continue;
    const appliedAt = h.appliedAt ?? h.events.find((e) => e.stage === "applied")?.at ?? null;
    const appliedDay = appliedAt ? dayOf(appliedAt) : null;
    const start = appliedAt;
    const at = (stages: Set<string>) => firstDay(h, stages, start);
    const bump = (day: string | null, key: Exclude<keyof WeekRow, "week">) => {
      const r = slot(day);
      if (r) r[key]++;
    };
    bump(appliedDay, "applied");
    bump(at(ANSWER), "heardBack");
    bump(at(INTERVIEW), "interviews");
    bump(at(new Set(["offer", "accepted"])), "offers");
    bump(at(new Set(["rejected"])), "rejections");
  }

  const last = rows[1]!;
  const before = rows[2];
  const reading: string[] = [];
  const any = rows.some((r) => r.applied + r.heardBack + r.interviews + r.offers + r.rejections > 0);
  if (any) {
    const goal = opts.goal ?? 0;
    const sent = `${last.applied} application${last.applied === 1 ? "" : "s"}`;
    reading.push(goal > 0 ? `Last week you sent ${sent} against a goal of ${goal}${last.applied >= goal ? ", which you met" : `, ${goal - last.applied} short`}.` : `Last week you sent ${sent}.`);
    if (before && (before.applied > 0 || last.applied > 0) && before.applied !== last.applied) {
      reading.push(`That is ${last.applied > before.applied ? "up" : "down"} from ${before.applied} the week before.`);
    }
    if (last.heardBack > 0) reading.push(`${last.heardBack} employer${last.heardBack === 1 ? "" : "s"} answered${last.interviews ? `, ${last.interviews} of them with an interview` : ""}.`);
    if (last.offers > 0) reading.push(`${last.offers} offer${last.offers === 1 ? "" : "s"} came in.`);
  }
  return { weeks: rows, reading };
}
