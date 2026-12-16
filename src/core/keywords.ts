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

export const WORDING_JOBS = 2;
export const WORDING_LIMIT = 12;

export interface PostingJob {
  id: number;
  title: string;
  company: string;
  description: string;
  /** The same role from two sources counts once. */
  dedupeKey: string;
}

export interface WordingGap {
  /** The term to put in the resume: the posting's where it differs from what the resume says. */
  term: string;
  /** What the resume says instead, or null when it has none of the skill's names. */
  resume: string | null;
  jobs: number;
  examples: { jobId: number; title: string; company: string }[];
}

export interface Wording {
  /** Roles checked. */
  checked: number;
  gaps: WordingGap[];
}

/** Profile skills that several of the roles being gone for name and the resume leaves unsaid. */
export function wordingGaps(jobs: PostingJob[], profile: Profile, resume: string): Wording {
  const seen = new Set<string>();
  const found = new Map<string, WordingGap>();
  let checked = 0;
  if (!resume.trim()) return { checked, gaps: [] };
  for (const job of jobs) {
    if (!job.description.trim() || seen.has(job.dedupeKey)) continue;
    seen.add(job.dedupeKey);
    checked++;
    const k = keywordCheck(job, profile, resume);
    const unsaid = [...k.missing.map((term) => ({ term, resume: null as string | null })), ...k.reworded.map((r) => ({ term: r.posting, resume: r.resume as string | null }))];
    for (const u of unsaid) {
      const key = u.term.toLowerCase();
      let gap = found.get(key);
      if (!gap) found.set(key, (gap = { ...u, jobs: 0, examples: [] }));
      gap.jobs++;
      if (gap.examples.length < 3) gap.examples.push({ jobId: job.id, title: job.title, company: job.company });
    }
  }
  const gaps = [...found.values()]
    .filter((g) => g.jobs >= WORDING_JOBS)
    // Skills the resume never states first, then by how many roles name them.
    .sort((a, b) => Number(a.resume !== null) - Number(b.resume !== null) || b.jobs - a.jobs || a.term.localeCompare(b.term))
    .slice(0, WORDING_LIMIT);
  return { checked, gaps };
}
