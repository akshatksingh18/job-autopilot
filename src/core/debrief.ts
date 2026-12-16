// What interviewers asked, written down after each round, so it can be read before the next one:
// at the same employer, or in the same kind of round elsewhere. Pure functions, computed on view.
import type { InterviewKind, UpcomingInterview } from "./interviews.ts";

const MAX_QUESTIONS = 30;
const MAX_LENGTH = 300;

/** Compares questions ignoring case, punctuation and spacing. */
export function questionKey(question: string): string {
  return question.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}

/** One question a line, without list markers, blank lines or repeats. */
export function parseQuestions(text: string): string[] {
  const out = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const q = line.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").trim().slice(0, MAX_LENGTH);
    const key = questionKey(q);
    if (key && !out.has(key)) out.set(key, q);
    if (out.size >= MAX_QUESTIONS) break;
  }
  return [...out.values()];
}

export interface AskedQuestion {
  /** As worded the latest time it was asked. */
  question: string;
  /** Interviews it came up in. */
  times: number;
  kinds: InterviewKind[];
  companies: string[];
  /** The latest of those interviews. */
  last: { jobId: number; company: string; at: string };
}

/** Every recorded question, the most often asked first, then the most recent. */
export function questionBank(interviews: UpcomingInterview[]): AskedQuestion[] {
  const bank = new Map<string, AskedQuestion>();
  const oldestFirst = interviews.filter((i) => i.outcome !== "cancelled").sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id));
  for (const i of oldestFirst) {
    for (const question of i.asked) {
      const key = questionKey(question);
      const q = bank.get(key) ?? { question, times: 0, kinds: [], companies: [], last: { jobId: i.jobId, company: i.company, at: i.at } };
      q.question = question;
      q.times += 1;
      if (!q.kinds.includes(i.kind)) q.kinds.push(i.kind);
      if (!q.companies.includes(i.company)) q.companies.push(i.company);
      q.last = { jobId: i.jobId, company: i.company, at: i.at };
      bank.set(key, q);
    }
  }
  return [...bank.values()].sort((a, b) => b.times - a.times || (a.last.at < b.last.at ? 1 : a.last.at > b.last.at ? -1 : 0));
}

export interface AskedBefore {
  /** Asked in any round at this employer. */
  here: AskedQuestion[];
  /** Asked at other employers in the kind of round coming up, without those already in `here`. */
  sameKind: AskedQuestion[];
  kind: InterviewKind | undefined;
}

/** What is worth reading before a job's next round. */
export function askedBefore(interviews: UpcomingInterview[], sameEmployer: (company: string) => boolean, nextKind: InterviewKind | undefined, limit = 10): AskedBefore {
  const here = questionBank(interviews.filter((i) => sameEmployer(i.company)));
  const seen = new Set(here.map((q) => questionKey(q.question)));
  const sameKind = nextKind
    ? questionBank(interviews.filter((i) => i.kind === nextKind && !sameEmployer(i.company))).filter((q) => !seen.has(questionKey(q.question)))
    : [];
  return { here: here.slice(0, limit), sameKind: sameKind.slice(0, limit), kind: nextKind };
}
