// The fit score in plain words: a verdict and the few reasons that matter most.

import type { JobRecord, ScoreResult } from "./types.ts";
import { VISA_LABELS } from "./visa.ts";

export function fitWord(score: ScoreResult | null): string {
  if (!score) return "Not scored yet";
  if (score.blocked) return "Something rules this out";
  return `${score.total >= 85 ? "Strong" : score.total >= 70 ? "Good" : score.total >= 50 ? "Possible" : "Weak"} fit`;
}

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
    const ok = verdict(p.points, p.max);
    if (ok === undefined || !p.detail) continue;
    out.push({ ok, text: p.detail.toLowerCase().includes(p.label.toLowerCase()) ? p.detail : `${p.label}: ${p.detail}`, weight: p.max || 30 });
  }
  const said = new Set(out.map((r) => r.text));
  for (const f of sc?.flags ?? []) if (!said.has(f) && f !== E_VERIFY_FLAG && !(opts.needsSponsorship && f === VISA_LABELS[job.visa.status])) out.push({ ok: false, text: f, weight: 20 });
  const most = opts.most ?? 5;
  const against = out.filter((r) => !r.ok).sort((a, b) => b.weight - a.weight).slice(0, most - 1);
  const forIt = out.filter((r) => r.ok).sort((a, b) => b.weight - a.weight).slice(0, most - against.length);
  return [...forIt, ...against].map(({ ok, text }) => ({ ok, text }));
}
