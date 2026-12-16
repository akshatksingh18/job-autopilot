// Whether a resume says the skills a posting names, in the posting's own words. Screening tools and
// readers often search for the exact term. Only skills the profile lists are considered, so nothing
// is suggested that the user has not claimed. Deterministic.

import { containsTerm } from "./text.ts";
import type { Profile } from "./types.ts";

export interface KeywordCheck {
  /** Profile skills the posting names. */
  named: number;
  /** Named by the posting, and the resume says none of the skill's names. */
  missing: string[];
  /** The resume has the skill only under another of its names. */
  reworded: { posting: string; resume: string }[];
}

export function keywordCheck(job: { title: string; description: string }, profile: Profile, resume: string): KeywordCheck {
  const posting = `${job.title}\n${job.description}`;
  const out: KeywordCheck = { named: 0, missing: [], reworded: [] };
  for (const skill of profile.skills) {
    // One-letter names match far too much ("R&D", "C-level") to say anything.
    const terms = [skill.name, ...(skill.aliases ?? [])].map((t) => t.trim()).filter((t) => t.length > 1);
    const asked = terms.filter((t) => containsTerm(posting, t));
    if (!asked.length) continue;
    out.named++;
    if (asked.some((t) => containsTerm(resume, t))) continue;
    const other = terms.find((t) => containsTerm(resume, t));
    if (other) out.reworded.push({ posting: asked[0]!, resume: other });
    else out.missing.push(skill.name);
  }
  return out;
}
