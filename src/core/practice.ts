// Practising interview questions one at a time: which question comes next, how an answer reads before
// anyone else hears it, and when it should come back. Pure functions; what the user typed is kept in
// the `practice` table.

import { addDays } from "./day.ts";
import { questionKey, type AskedQuestion } from "./debrief.ts";
import { INTERVIEW_KINDS } from "./interviews.ts";
import { themesIn } from "./stories.ts";

export const RATINGS = { shaky: "Shaky", okay: "Okay", solid: "Solid" } as const;
export type Rating = keyof typeof RATINGS;
export const isRating = (v: unknown): v is Rating => typeof v === "string" && Object.hasOwn(RATINGS, v);

export const ANSWER_LIMIT = 6000;
export const QUESTION_LIMIT = 300;
/** Days until a solid answer is asked for again, for each time in a row it was solid. */
const SOLID_DAYS = [7, 14, 30, 60];
/** Words said aloud in a minute, unhurried. */
const SPOKEN_WORDS = 140;

export interface Practised {
  key: string;
  question: string;
  answer: string;
  rating: Rating | null;
  /** Times in a row it was solid. */
  streak: number;
  times: number;
  practisedAt: string | null;
  due: string | null;
  hidden: boolean;
  /** Typed in by the user, so it stays in the list on its own. */
  own: boolean;
  /** What Claude said about the answer kept here. */
  feedback: unknown;
}

export interface PracticeQuestion {
  key: string;
  question: string;
  /** Where it comes from, in words. */
  from: string;
  jobId?: number | undefined;
  hint?: string | undefined;
  /** Lower comes first among questions never practised. */
  rank: number;
}

/** Asked in most interviews, whatever the job. */
export const BASICS: readonly { question: string; hint: string }[] = [
  { question: "Tell me about yourself", hint: "Now, before, next: what you do, what led there, and why this job. A minute and a half." },
  { question: "Why do you want to work here?", hint: "One thing about their work that you looked up, and how it meets what you want to do." },
  { question: "Tell me about a project you are proud of", hint: "What it was for, what you did yourself, and what came of it." },
  { question: "Tell me about a time something you built failed", hint: "What broke, what you did that day, and what you changed so it would not happen again." },
  { question: "Tell me about a disagreement with a colleague", hint: "Their side fairly put, how it was settled, and how you work together since." },
  { question: "How do you decide what to do first when everything is urgent?", hint: "One real week: what you put first, what you let wait, and who you told." },
  { question: "Tell me about a time the requirements were unclear", hint: "What you asked, what you assumed, and how you checked it early." },
  { question: "Tell me about a time you had to learn a new tool quickly", hint: "How long you had, how you went about it, and what you shipped with it." },
  { question: "Tell me about working with another team", hint: "What they needed, what you needed, and how you kept both moving." },
  { question: "Tell me about critical feedback you were given", hint: "What was said, what you did about it, and how anyone could tell." },
  { question: "What is your biggest weakness?", hint: "A real one that does not rule you out, and what you do about it." },
  { question: "Why are you leaving your current job?", hint: "What you want more of, in two sentences, with nothing bad about anyone." },
  { question: "What are your salary expectations?", hint: "Ask for their range first. If pressed, give one you looked up." },
  { question: "Do you have any questions for us?", hint: "Two about the work and one about how they judge the first six months." },
];

export interface PrepFor {
  jobId: number;
  company: string;
  questions: { question: string }[];
}

/** Every question there is to practise, once each, the likeliest source first. */
export function practiceQuestions(from: { asked: AskedQuestion[]; prep: PrepFor[]; own: Practised[]; basics?: readonly { question: string; hint: string }[] }): PracticeQuestion[] {
  const out = new Map<string, PracticeQuestion>();
  const add = (question: string, rest: Omit<PracticeQuestion, "key" | "question">) => {
    const key = questionKey(question);
    if (key && !out.has(key)) out.set(key, { key, question, ...rest });
  };
  for (const p of from.own) if (p.own) add(p.question, { from: "Added by you", rank: 0 });
  for (const q of from.asked) add(q.question, { from: `Asked at ${q.last.company}${q.times > 1 ? `, ${q.times} times so far` : ""}, ${q.kinds.map((k) => INTERVIEW_KINDS[k].toLowerCase()).join(", ")}`, jobId: q.last.jobId, rank: 1 });
  for (const p of from.prep) for (const q of p.questions) add(q.question, { from: `Likely at ${p.company}, from your prep brief`, jobId: p.jobId, rank: 2 });
  for (const b of from.basics ?? BASICS) add(b.question, { from: "Asked in most interviews", hint: b.hint, rank: 3 });
  // A question practised before stays, even when its interview or brief is gone.
  for (const p of from.own) if (p.times) add(p.question, { from: "Practised before", rank: 4 });
  return [...out.values()];
}

/** Due ones first, shakiest first; then the new ones; then those not due yet, soonest first. A job's own questions come before the rest until they are done. */
export function practiceOrder(questions: readonly PracticeQuestion[], done: ReadonlyMap<string, Practised>, today: string, jobId?: number): PracticeQuestion[] {
  const weight = { shaky: 0, okay: 1, solid: 2 };
  const place = (q: PracticeQuestion): [number, number, string] => {
    const p = done.get(q.key);
    const forJob = jobId !== undefined && q.jobId === jobId && (!p?.rating || (p.due ?? "") <= today);
    if (forJob) return [-1, p?.rating ? weight[p.rating] : 3, ""];
    if (!p?.rating) return [1, q.rank, ""];
    return (p.due ?? "") <= today ? [0, weight[p.rating], p.due ?? ""] : [2, 0, p.due ?? ""];
  };
  return questions
    .filter((q) => !done.get(q.key)?.hidden)
    .map((q, at) => ({ q, at, p: place(q) }))
    .sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1] || (a.p[2] < b.p[2] ? -1 : a.p[2] > b.p[2] ? 1 : 0) || a.at - b.at)
    .map((x) => x.q);
}

/** The questions of a stored prep brief, whatever shape it has. */
export function briefQuestions(output: unknown): PrepFor["questions"] {
  const list = output && typeof output === "object" ? (output as { questions?: unknown }).questions : undefined;
  return Array.isArray(list) ? list.flatMap((q) => (q && typeof q.question === "string" && q.question.trim() ? [{ question: q.question.trim().slice(0, QUESTION_LIMIT) }] : [])) : [];
}

export const newPractised = (key: string, question: string): Practised => ({ key, question, answer: "", rating: null, streak: 0, times: 0, practisedAt: null, due: null, hidden: false, own: false, feedback: null });

/** When a question comes back: tomorrow when shaky, in three days when okay, later and later when solid. */
export function comesBack(rating: Rating, streak: number, today: string): { streak: number; due: string } {
  if (rating === "shaky") return { streak: 0, due: addDays(today, 1) };
  if (rating === "okay") return { streak: 0, due: addDays(today, 3) };
  return { streak: streak + 1, due: addDays(today, SOLID_DAYS[Math.min(streak, SOLID_DAYS.length - 1)]!) };
}

export interface AnswerNote {
  ok: boolean;
  text: string;
}

const RESULT = /\b(?:result(?:ed|ing)?|as a result|so that|which (?:meant|cut|took|saved|let|made|raised)|led to|ended up|in the end|since then|since(?=[.,;]|$)|no longer|caught|prevented|reduced|raised|increased|saved|improved|grew|learn(?:ed|t))\b/i;
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;

/** How long the answer takes to say, in words. */
export function spokenTime(words: number): string {
  const seconds = Math.round(((words / SPOKEN_WORDS) * 60) / 5) * 5;
  const m = Math.floor(seconds / 60);
  return m ? `${m} min${seconds % 60 ? ` ${seconds % 60} s` : ""}` : `${Math.max(5, seconds)} s`;
}

/** What can be told about a written answer without understanding it: length, a figure, an outcome, and who did the work. */
export function readAnswer(question: string, answer: string): AnswerNote[] {
  const words = count(answer, /[\p{L}\p{N}][\p{L}\p{N}'’.,%$-]*/gu);
  if (!words) return [];
  const story = /\b(?:tell me about|describe|give (?:me )?an example|walk me through|a time (?:when |you )?)/i.test(question) && !/\babout yourself\b/i.test(question) || themesIn(question, "question").length > 0;
  const time = spokenTime(words);
  const out: AnswerNote[] = [
    words > SPOKEN_WORDS * 2.5
      ? { ok: false, text: `About ${time} to say. Aim for under two and a half minutes: cut the background first.` }
      : story && words < 70
        ? { ok: false, text: `About ${time} to say. Short for a story: say what you did, step by step.` }
        : { ok: true, text: `About ${time} to say.` },
  ];
  if (story) {
    out.push(/\d/.test(answer) ? { ok: true, text: "It has a figure in it." } : { ok: false, text: "No figure in it. A number you can stand behind is easy to remember." });
    out.push(RESULT.test(answer) ? { ok: true, text: "It says what came of it." } : { ok: false, text: "It does not say what came of it. End on the result, or on what you learned." });
    const we = count(answer, /\b(?:we|our|us)\b/gi);
    const i = count(answer, /\bI(?:['’]\w+)?\b|\bmy\b/g);
    if (we > i && we > 1) out.push({ ok: false, text: `"We" comes up more than "I" (${we} to ${i}). They are hiring you: say which part was yours.` });
  }
  return out;
}
