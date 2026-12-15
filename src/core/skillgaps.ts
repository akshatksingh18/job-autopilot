// Which skills the postings the user has had read keep asking for that neither the profile nor the
// resume shows. Deterministic over stored requirement reads.

import { coverage, type Requirements } from "../ai/kit.ts";
import type { Profile } from "./types.ts";

export const GAP_JOBS = 2;
export const GAP_LIMIT = 12;

export interface ReadJob {
  jobId: number;
  title: string;
  company: string;
  /** The same role from two sources counts once. */
  dedupeKey: string;
  requirements: Requirements;
}

export interface SkillGap {
  skill: string;
  /** Roles asking for it, and how many of those list it as a must-have. */
  jobs: number;
  must: number;
  examples: { jobId: number; title: string; company: string }[];
}

export interface SkillGaps {
  /** Roles with a skill list that were counted. */
  read: number;
  gaps: SkillGap[];
}

export function skillGaps(reads: ReadJob[], profile: Profile, resume: string): SkillGaps {
  const seen = new Set<string>();
  const found = new Map<string, SkillGap>();
  let read = 0;
  for (const r of reads) {
    const req = r.requirements;
    if (req.mustSkills.length + req.niceSkills.length === 0 || seen.has(r.dedupeKey)) continue;
    seen.add(r.dedupeKey);
    read++;
    const counted = new Set<string>();
    // Must-haves come first, so a skill listed both ways counts as a must.
    for (const c of coverage(req, profile, resume)) {
      const skill = c.item.trim();
      const key = skill.toLowerCase();
      if (c.covered || !key || counted.has(key)) continue;
      counted.add(key);
      let gap = found.get(key);
      if (!gap) found.set(key, (gap = { skill, jobs: 0, must: 0, examples: [] }));
      gap.jobs++;
      if (c.must) gap.must++;
      if (gap.examples.length < 3) gap.examples.push({ jobId: r.jobId, title: r.title, company: r.company });
    }
  }
  const gaps = [...found.values()]
    .filter((g) => g.jobs >= GAP_JOBS)
    .sort((a, b) => b.must - a.must || b.jobs - a.jobs || a.skill.localeCompare(b.skill))
    .slice(0, GAP_LIMIT);
  return { read, gaps };
}
