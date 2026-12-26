// An application form's questions, read before opening it: which the extension can fill from what is
// saved, which still need something, and which only the person applying should answer.

import "../../extension/classify.js";
import type { FillPack } from "./apply.ts";
import { cleanQuestions, isPersonal } from "./formquestions.ts";

export interface FormField {
  label: string;
  required: boolean;
  kind: "text" | "choice" | "file";
  options: string[];
}

export interface JobForm {
  fields: FormField[];
  /** Voluntary questions about the person (gender, veteran status and the like), counted and not listed. */
  voluntary: number;
}

/**
 * "ready": filled from the profile. "saved": filled from a saved answer. "detail": a profile detail that
 * is still empty. "answer": worth saving an answer to. "form": to be done on the form itself.
 */
export type FieldState = "ready" | "saved" | "detail" | "answer" | "form";

export interface ReadField extends FormField {
  state: FieldState;
  value?: string | undefined;
}

type Answered = { skip?: boolean; value?: string };
const F = (globalThis as unknown as {
  JapFill: { classifyField(label: string, hints?: string): string | null; answerFor(label: string, hints: string, pack: Pick<FillPack, "contact" | "workAuth" | "answers" | "yearsExperience" | "heard">, type?: string): Answered };
}).JapFill;

/** Makes sense only after another answer, so there is nothing to save. */
const FOLLOWS = /^\(?(if (you|yes|no|so|not|other|any|applicable|selected|“|"|')|please (explain|elaborate|provide (further|more|additional))\b)/i;

export function readForm(form: JobForm, pack: Parameters<typeof F.answerFor>[2]): ReadField[] {
  return form.fields.map((f): ReadField => {
    const onForm: ReadField = { ...f, state: "form" };
    // One choice only is a box to accept something, which is the applicant's own to tick.
    if (f.kind === "file" || (f.kind === "choice" && f.options.length < 2)) return onForm;
    const known = F.classifyField(f.label, "");
    const { skip, value } = F.answerFor(f.label, "", pack, "text");
    if (skip || isPersonal(f.label)) return onForm;
    if (value) return { ...f, value, state: known && !pack.answers.some((a) => a.answer === value) ? "ready" : "saved" };
    // Left open on purpose in the profile, about another country, or depending on how this job was found.
    if (known === "authorized" || known === "sponsorship" || known === "unsponsored" || known === "howHeard") return onForm;
    if (known) return { ...f, state: "detail" };
    return !FOLLOWS.test(f.label) && cleanQuestions([f.label]).length ? { ...f, state: "answer" } : onForm;
  });
}
