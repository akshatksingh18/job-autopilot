// Questions application forms often ask that the contact details do not cover, offered as a start for
// the answer bank. Each comes with a hint on what to say, never with an answer.

import "../../extension/classify.js";

const F = (globalThis as unknown as { JapFill: { matchAnswer(label: string, answers: { question: string; answer: string }[]): unknown } }).JapFill;

export interface CommonQuestion {
  question: string;
  hint: string;
}

export const COMMON_QUESTIONS: readonly CommonQuestion[] = [
  { question: "Are you willing to relocate?", hint: "Yes or no, and where to if it matters." },
  { question: "Are you willing to work from the office a few days a week?", hint: "Yes or no, and how many days." },
  { question: "Are you willing to travel for work?", hint: "Yes or no, and how often." },
  { question: "Why are you interested in this kind of work?", hint: "Two or three sentences that hold for any employer. Add the company's name on the form." },
  { question: "Tell us about a project you are proud of", hint: "What it was for, what you did yourself, and a result you can count." },
  { question: "Describe your experience with AI or machine learning in production", hint: "One system, its size, and what went wrong and was fixed." },
  { question: "Are you bound by an agreement that restricts who you can work for?", hint: "A non-compete or similar. Yes or no." },
  { question: "Is there anything else you would like us to know?", hint: "Leave it for later if nothing comes to mind." },
];

/** The common questions nothing in the answer bank covers yet. */
export function unanswered(bank: { question: string; answer: string }[]): CommonQuestion[] {
  const answered = bank.filter((b) => b.answer.trim());
  return COMMON_QUESTIONS.filter((q) => !F.matchAnswer(q.question, answered));
}
