// Questions application forms asked that nothing stored could answer, so the answer bank can grow
// from real forms. Only the question's wording is kept, never anything typed into the form.

// The extension's classifier, so a question counts as answered exactly when the filler would fill it.
import "../../extension/classify.js";
import { jobRefFromUrl } from "./apply.ts";

const F = (globalThis as unknown as {
  JapFill: {
    norm(s: string): string;
    classifyField(label: string, hints?: string): string | null;
    matchAnswer(label: string, answers: { question: string; answer: string }[]): { answer: string } | undefined;
  };
}).JapFill;

/** Most questions taken from one report, kept in all, and shown at once. */
export const REPORT_LIMIT = 40;
export const STORED_LIMIT = 200;
export const SHOWN_LIMIT = 15;

export interface FormQuestion {
  key: string;
  question: string;
  /** The application pages that asked it, newest last. */
  pages: { page: string; company: string | null }[];
  lastSeen: string;
  dismissed: boolean;
}

// Answered afresh each time, or not something to keep on file.
const PERSONAL = /\b(salary|compensation|pay expectations?|criminal|convicted|conviction|felony|background check)\b/i;
/** About pay or a record, which is answered afresh each time. */
export const isPersonal = (question: string): boolean => PERSONAL.test(question);
const UPLOADS = /\b(resume|cv|cover letter)\b/i;

/** The reusable questions in a report: tidied, without repeats, profile facts or personal ones. */
export function cleanQuestions(input: unknown): { key: string; question: string }[] {
  if (!Array.isArray(input)) return [];
  const out = new Map<string, string>();
  for (const item of input.slice(0, REPORT_LIMIT)) {
    if (typeof item !== "string") continue;
    const question = item.replace(/\s+/g, " ").replace(/\s*(\*|\u2731|\(required\))\s*$/i, "").trim();
    if (question.length < 8 || question.length > 300) continue;
    if (F.classifyField(question, "") !== null || PERSONAL.test(question) || UPLOADS.test(question)) continue;
    const key = F.norm(question);
    if (key && !out.has(key)) out.set(key, question);
  }
  return [...out].map(([key, question]) => ({ key, question }));
}

/** The open questions that one of these postings' application forms asked. */
export function askedBy(open: FormQuestion[], postings: { source: string; externalId: string }[]): FormQuestion[] {
  const keys = new Set(postings.map((p) => `${p.source}:${p.externalId}`));
  return open.filter((q) => q.pages.some((p) => keys.has(p.page)));
}

/** What tells one application page from another; undefined for something that is not a web page. */
export function pageKey(url: string): string | undefined {
  const ref = jobRefFromUrl(url);
  if (ref) return `${ref.source}:${ref.externalId}`;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? `${u.hostname}${u.pathname}`.slice(0, 300) : undefined;
  } catch {
    return undefined;
  }
}

/** Stored questions still without an answer, the most often asked first. */
export function openQuestions(stored: FormQuestion[], bank: { question: string; answer: string }[]): FormQuestion[] {
  const answered = bank.filter((b) => b.answer.trim());
  return stored
    // A wording stored before the filler learnt it as a profile fact drops out too.
    .filter((q) => !q.dismissed && F.classifyField(q.question, "") === null && !F.matchAnswer(q.question, answered))
    .sort((a, b) => b.pages.length - a.pages.length || b.lastSeen.localeCompare(a.lastSeen) || a.question.localeCompare(b.question));
}
