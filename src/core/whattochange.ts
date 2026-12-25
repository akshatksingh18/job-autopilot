// What the user's own results suggest doing differently, in plain sentences. Says nothing on thin evidence.

import type { Insights, Segment } from "./insights.ts";
import type { Wording } from "./keywords.ts";
import type { SkillGaps } from "./skillgaps.ts";

export interface Suggestion {
  text: string;
  link?: { label: string; href: string } | undefined;
}

/** Fewer applications than this in a group say little about it. */
const ENOUGH = 8;
/** How much better the best group must do than the rest together. */
const CLEARLY = 1.5;

/** The group answered clearly more often than the others together. */
function standout(segments: Segment[]): Segment | undefined {
  const known = segments.filter((s) => s.applied >= ENOUGH && s.label !== "date unknown");
  const best = [...known].sort((a, b) => b.responded / b.applied - a.responded / a.applied)[0];
  if (!best || best.responded < 2) return undefined;
  const rest = known.filter((s) => s !== best);
  const applied = rest.reduce((n, s) => n + s.applied, 0);
  if (!applied) return undefined;
  const others = rest.reduce((n, s) => n + s.responded, 0) / applied;
  return best.responded / best.applied >= CLEARLY * others ? best : undefined;
}

/** `endings`: what the rejections have in common, already in sentences. */
export function whatToChange(d: Insights, gaps: SkillGaps, endings: string[] = [], wording?: Wording): Suggestion[] {
  const out: Suggestion[] = endings.map((text) => ({ text }));
  const timing = standout(d.byTiming);
  if (timing) out.push({ text: `${timing.label === "within 2 days" ? "Apply sooner. " : ""}Applications sent ${timing.label.replace("over 30 days", "more than 30 days")} after posting were answered most: ${timing.responded} of ${timing.applied}.` });
  const fit = standout(d.byScore);
  if (fit) out.push({ text: `Jobs with a fit of ${fit.label} answered most: ${fit.responded} of ${fit.applied}.` });
  const version = standout(d.byResumeVersion.filter((s) => s.label !== "not recorded"));
  if (version) out.push({ text: `Your resume version "${version.label}" was answered most: ${version.responded} of ${version.applied}.` });
  const gap = gaps.gaps[0];
  if (gap && gap.jobs >= 3) out.push({ text: `${gap.skill} is asked for by ${gap.jobs} of the ${gaps.read} jobs read, and neither your profile nor your resume names it.`, link: { label: "Show them", href: "#gaps" } });
  const unsaid = (wording?.gaps ?? []).filter((g) => g.resume === null && g.jobs >= 3).slice(0, 3);
  if (unsaid.length)
    out.push({
      text: `Your resume never says ${unsaid.map((g) => `${g.term} (asked for by ${g.jobs})`).join(", ")}, going by the ${wording!.checked} open jobs that suit you best. Add ${unsaid.length === 1 ? "it if it is" : "the ones that are"} true of you.`,
      link: { label: "Show them", href: "#wording" },
    });
  return out;
}

/** "About 1 in 3 applications gets an answer", once there are enough to say so. */
export function answerRate(d: Insights): string {
  const applied = d.funnel[0]?.count ?? 0;
  const answered = d.funnel[1]?.count ?? 0;
  if (applied < ENOUGH) return applied ? `${applied} application${applied === 1 ? "" : "s"} sent, too few to say what works` : "What employers ask for now, and what works once you have applied";
  if (!answered) return `No answers yet from ${applied} applications`;
  const one = Math.round(applied / answered);
  return one <= 1 ? "Most applications get an answer" : `About 1 in ${one} applications gets an answer`;
}
