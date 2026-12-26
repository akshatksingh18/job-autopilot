// The fit score in plain words: a verdict and the few reasons that matter most.

import { NO_RECORD_FLAG } from "./score.ts";
import type { JobRecord, ScoreResult } from "./types.ts";
import { VISA_LABELS } from "./visa.ts";

export function fitWord(score: ScoreResult | null): string {
  if (!score) return "Not scored yet";
  if (score.blocked) return "Something rules this out";
  return `${score.total >= 85 ? "Strong" : score.total >= 70 ? "Good" : score.total >= LIKELY_FIT ? "Possible" : "Weak"} fit`;
}

/** The same steps for colouring. */
export const fitLevel = (score: Pick<ScoreResult, "total" | "blocked">): "blocked" | "strong" | "good" | "possible" | "weak" =>
  score.blocked ? "blocked" : score.total >= 85 ? "strong" : score.total >= 70 ? "good" : score.total >= LIKELY_FIT ? "possible" : "weak";

/** Where a fit stops being weak. */
export const LIKELY_FIT = 50;

/**
 * Worth showing first: nothing rules it out, the fit is not weak, and it is in the user's countries
 * unless they asked for `anywhere`. A job without a score yet is not held back.
 */
export const likelyFit = (job: Pick<JobRecord, "score">, anywhere = false): boolean =>
  !job.score || (!job.score.blocked && job.score.total >= LIKELY_FIT && (anywhere || !job.score.abroad));

/** Reaches a score at home: what alerts, Today and the counts go by. */
export const reaches = (job: Pick<JobRecord, "score">, least: number): boolean => !job.score?.blocked && !job.score?.abroad && (job.score?.total ?? 0) >= least;

/** What keeps these jobs out of the likely fits, the most common first: "12 well above your level, 3 asking for many more years than you have". */
export function heldBack(jobs: readonly Pick<JobRecord, "score">[]): string {
  const counts = new Map<string, number>();
  for (const { score } of jobs) {
    const cap = score?.mismatch ?? "";
    const why = score?.blocked
      ? "ruled out by visa, citizenship or clearance rules"
      : cap === "Well above your level" || cap === "Well below your level"
        ? cap[0]!.toLowerCase() + cap.slice(1)
        : /^Asks \d/.test(cap)
          ? "asking for many more years than you have"
          : cap
            ? "held back by something else in the posting"
            : "matching your titles and skills only in part";
    counts.set(why, (counts.get(why) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([why, n]) => `${n.toLocaleString("en-US")} ${why}`).join(", ");
}

/** Said about a good match that only asks for a few more years. */
export const stretchNote = (score: ScoreResult | null): string | undefined =>
  score?.stretch === undefined ? undefined : `Worth a stretch: it would score ${score.stretch} without the years it asks for`;

/** The score's flag that helps rather than warns; the badge beside the job shows it. */
const E_VERIFY_FLAG = "Mentions E-Verify";

export interface Reason {
  ok: boolean;
  text: string;
}

/** Whether a part speaks for the job, against it, or says too little to mention. */
function verdict(points: number, max: number): boolean | undefined {
  if (max <= 0) return points < 0 ? false : undefined;
  const share = points / max;
  return share >= 0.7 ? true : share <= 0.4 ? false : undefined;
}

/** Up to `most` reasons, what counts most first, with anything against it always shown. */
export function fitReasons(job: Pick<JobRecord, "score" | "visa">, opts: { needsSponsorship: boolean; knows?: number; most?: number }): Reason[] {
  const sc = job.score;
  const out: (Reason & { weight: number })[] = [];
  if (opts.knows) out.push({ ok: true, text: `You know ${opts.knows === 1 ? "someone" : `${opts.knows} people`} there`, weight: 12 });
  if (opts.needsSponsorship && job.visa.status !== "unknown") out.push({ ok: job.visa.status === "sponsors", text: VISA_LABELS[job.visa.status], weight: 40 });
  for (const p of sc?.parts ?? []) {
    if (p.key === "visa" && opts.needsSponsorship && job.visa.status !== "unknown") continue;
    // Skills count most, so they are said even when they fall in between.
    // A posting a few weeks old is ordinary, so its age is said only when new or over a month old.
    const ok = p.key === "freshness" && p.points > 0 && p.points < 6 ? undefined : verdict(p.points, p.max) ?? (p.key === "skills" ? p.points / p.max >= 0.5 : undefined);
    if (ok === undefined || !p.detail) continue;
    out.push({ ok, text: p.key === "freshness" || p.detail.toLowerCase().includes(p.label.toLowerCase()) ? p.detail : `${p.label}: ${p.detail}`, weight: p.max || 30 });
  }
  // A flag repeating what a part already says ("...; asks 5+ years") is left out.
  const said = out.map((r) => r.text.toLowerCase());
  // The work-authorisation part already says when no record was found.
  for (const f of sc?.flags ?? []) if (!said.some((t) => t.includes(f.toLowerCase())) && f !== E_VERIFY_FLAG && f !== NO_RECORD_FLAG && !(opts.needsSponsorship && f === VISA_LABELS[job.visa.status])) out.push({ ok: false, text: f, weight: 20 });
  const most = opts.most ?? 5;
  const against = out.filter((r) => !r.ok).sort((a, b) => b.weight - a.weight).slice(0, most - 1);
  const forIt = out.filter((r) => r.ok).sort((a, b) => b.weight - a.weight).slice(0, most - against.length);
  return [...forIt, ...against].map(({ ok, text }) => ({ ok, text }));
}
