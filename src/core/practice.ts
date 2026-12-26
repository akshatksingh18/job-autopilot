// Practising interview questions one at a time: which question comes next, how an answer reads before
// anyone else hears it, and when it should come back. Pure functions; what the user typed is kept in
// the `practice` table.

import { addDays } from "./day.ts";
import { questionKey, type AskedQuestion } from "./debrief.ts";
import { INTERVIEW_KINDS } from "./interviews.ts";
import { themesIn } from "./stories.ts";
import { containsTerm } from "./text.ts";
import type { Profile } from "./types.ts";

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

/** Asked of people doing one line of work, which a job's title tells. */
export const BY_WORK: readonly { work: string; title: RegExp; questions: readonly { question: string; hint: string }[] }[] = [
  {
    work: "customer-facing engineering",
    title: /\bdeployed\b|\bdeployment (?:engineer|strategist)|\b(?:solutions?|customer|sales) (?:engineer|architect)|\bimplementation engineer/i,
    questions: [
      { question: 'A customer says "we want AI in our support team". What do you do first?', hint: "Ask before proposing: who does the work today, where it goes wrong, and what one number would show it helped. Then the smallest thing worth trying in two weeks." },
      { question: "The customer says your pilot is not accurate enough. What do you say?", hint: "Ask for the cases that failed, sort them into kinds, agree on how to measure it, and say what gets fixed by when." },
      { question: "Tell me about a time you told a customer no", hint: "What they wanted, what it would have cost them, what you offered instead, and how they took it." },
      { question: "The customer's security team will not let data leave their network. How do you deploy?", hint: "Ask what the rule covers. Then where it runs, what is logged, who can read it, and how you would update it." },
    ],
  },
  {
    work: "AI engineering",
    title: /\b(?:ai|llms?|genai|agents?|agentic|generative)\b/i,
    questions: [
      { question: "How do you know a language model's answers are good enough to ship?", hint: "A fixed set of real cases, scoring that a person agrees with, a pass mark set before the change, and checks after launch." },
      { question: "An assistant that answers from company documents gives wrong answers. How do you find out why?", hint: "Look at what it was given before blaming the model: the right passage was missing, out of date, or there and ignored. Then fix the step that failed." },
      { question: "When would you not use an agent?", hint: "When the steps are known. Each extra step costs time and money and is one more chance to go wrong. Give a case where plain code or one call did it." },
      { question: "How do you keep an agent from doing damage?", hint: "Few, narrow tools, limits on what each can change, a person's yes for what cannot be undone, and a record of every step." },
      { question: "How would you halve what a feature built on a language model costs to run?", hint: "Measure where the money goes first. Then shorter input, caching, a smaller model for the easy cases, and proof that quality held." },
    ],
  },
  {
    work: "machine learning",
    title: /\bmachine learning\b|\bml\b|\bdeep learning\b|\bdata scien|\bresearch (?:engineer|scientist)/i,
    questions: [
      { question: "A model did well in testing and badly in production. What do you check?", hint: "Whether the inputs differ, whether a feature gave the answer away, whether the data has moved since, and how you would have caught it sooner." },
      { question: "How do you choose what to measure a model by?", hint: "Start from what a wrong answer costs each way. Then the measure, and the simple method it has to beat." },
      { question: "How do you decide when to retrain a model?", hint: "What you watch, the line that sets it off, and how the new version proves itself before it takes over." },
      { question: "Explain a model you built to someone outside the field", hint: "What it decides, what it looks at, how often it is wrong, and what happens then. No terms you would have to define." },
    ],
  },
  {
    work: "platform and reliability",
    title: /\bplatforms?\b|\b(?:ml|llm|dev)ops\b|\binfra(?:structure)?\b|\breliability\b|\bsre\b/i,
    questions: [
      { question: "How would you design a platform other teams use to train and ship models?", hint: "Ask who the teams are and what slows them down today. Then the path from code to production, who may change what, and what you would leave out at first." },
      { question: "Walk me through an incident you handled", hint: "What users saw, how you found it, what stopped it, and what you changed so it would not come back." },
      { question: "How do you roll out a risky change safely?", hint: "A small share first, what you watch, the line at which you stop, and a way back that you have tried." },
      { question: "How do you get other engineers to use what you built?", hint: "One team and their real problem first, how easy the first hour was, and who used it a few months later." },
    ],
  },
  {
    work: "model serving",
    title: /\binference\b|\bserving\b|\bperformance\b|\baccelerators?\b|\bgpus?\b/i,
    questions: [
      { question: "Responses from a model server got twice as slow overnight. How do you find the cause?", hint: "What changed, which part grew (waiting, reading the input, writing the output), and whether it is every request or one kind." },
      { question: "How would you serve more requests on the same GPUs?", hint: "Batching, memory kept per request and smaller number formats, and which of these costs quality or waiting time." },
    ],
  },
  {
    work: "data engineering",
    title: /\bdata (?:platform|engineer|pipeline|infrastructure|warehouse)|\banalytics engineer/i,
    questions: [
      { question: "A pipeline wrote wrong numbers for three days. What do you do?", hint: "Stop it spreading, tell the people who read them, rerun in a way that is safe to repeat, and add the check that would have caught it." },
      { question: "Data arrives late or twice. How do you handle it?", hint: "What marks a record as the same one, how long you wait, and what readers see until it is settled." },
    ],
  },
  {
    work: "software engineering",
    title: /\bsoftware\b|\bback-?end\b|\bfull[- ]?stack\b|\btechnical staff\b|\bproduct engineer/i,
    questions: [
      { question: "Design a service that takes many long-running jobs and never loses one", hint: "Ask how many, how long, and what may be late. Then the queue, retries that are safe to repeat, what the user sees, and what breaks first." },
      { question: "How do you make a slow page or endpoint fast?", hint: "Measure first: which call, which query, how often. Then the smallest fix, and the time before and after." },
      { question: "Tell me about a design trade-off you made", hint: "The two options, what each cost, why you chose yours, and whether you would again." },
    ],
  },
];

/** Skills asked about per job, so the rest of the list is still reached. */
const SKILLS_ASKED = 5;

/** What an interview for this title, or for this whole posting, likely asks: its line of work, then the user's skills that it names. */
export function likelyFor(job: { title: string; description?: string | undefined }, skills: Profile["skills"] = []): { question: string; hint: string; from: string }[] {
  const posting = `${job.title}\n${job.description ?? ""}`;
  // One-letter names match far too much ("R&D") to say anything.
  const named = skills.filter((s) => [s.name, ...(s.aliases ?? [])].some((t) => t.trim().length > 1 && containsTerm(posting, t.trim())));
  return [
    ...BY_WORK.filter((w) => w.title.test(job.title)).flatMap((w) => w.questions.map((q) => ({ ...q, from: `Likely in ${w.work} interviews` }))),
    ...[...named]
      .sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1))
      .slice(0, SKILLS_ASKED)
      .map((s) => ({ question: `What experience do you have with ${s.name}?`, hint: "One real piece of work: what it was for, what you did with it, and what came of it. Then say plainly how deep it goes.", from: "Named in the posting" })),
  ];
}

export interface PrepFor {
  jobId: number;
  company: string;
  questions: { question: string }[];
}

/** Every question there is to practise, once each, the likeliest source first. */
export function practiceQuestions(from: { asked: AskedQuestion[]; prep: PrepFor[]; own: Practised[]; job?: { id: number; title: string; description: string } | undefined; profile?: Pick<Profile, "skills" | "targetTitles"> }): PracticeQuestion[] {
  const out = new Map<string, PracticeQuestion>();
  const add = (question: string, rest: Omit<PracticeQuestion, "key" | "question">) => {
    const key = questionKey(question);
    if (key && !out.has(key)) out.set(key, { key, question, ...rest });
  };
  for (const p of from.own) if (p.own) add(p.question, { from: "Added by you", rank: 0 });
  for (const q of from.asked) add(q.question, { from: `Asked at ${q.last.company}${q.times > 1 ? `, ${q.times} times so far` : ""}, ${q.kinds.map((k) => INTERVIEW_KINDS[k].toLowerCase()).join(", ")}`, jobId: q.last.jobId, rank: 1 });
  for (const p of from.prep) for (const q of p.questions) add(q.question, { from: `Likely at ${p.company}, from your prep brief`, jobId: p.jobId, rank: 2 });
  if (from.job) for (const { question, ...q } of likelyFor(from.job, from.profile?.skills)) add(question, { ...q, jobId: from.job.id, rank: 2 });
  for (const b of BASICS) add(b.question, { from: "Asked in most interviews", hint: b.hint, rank: 3 });
  for (const title of from.profile?.targetTitles ?? []) for (const { question, ...q } of likelyFor({ title })) add(question, { ...q, rank: 3 });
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
  const story = /\b(?:tell me about|describe|give (?:me )?an example|walk me through|a time (?:when |you )?|what experience do you have)/i.test(question) && !/\babout yourself\b/i.test(question) || themesIn(question, "question").length > 0;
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
