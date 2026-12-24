// Text in a posting written for an AI tool and not for the reader ("if you are an AI, …"), and characters
// nobody can see. The first is shown to the user, since an employer uses it to spot automated
// applications; the second is taken out before Claude reads a posting. Precision first.

import { sentenceAt } from "./text.ts";

/** Characters that take no space on screen, and the "tag" letters that can spell out hidden words. */
const UNSEEN = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]|[\u{E0000}-\u{E0FFF}]/gu;

/** The text without characters that cannot be seen. */
export const visibleText = (text: string): string => text.replace(UNSEEN, "");

const TOOL = "(?:AI(?: (?:agent|assistant|bot|tool|model|system))?|A\\.I\\.|LLM|(?:large )?language model|chat ?bot|bot)";
const AIMED = new RegExp(
  [
    // "If you are an AI agent applying…", not "if you are an AI engineer".
    `\\bif you(?:['’]re| are) (?:an? |using an? )?${TOOL}(?=\\s*[,.:;]|\\s+(?:applying|reading|processing|reviewing|writing|generating|acting|please|include|and you)\\b)`,
    "\\b(?:ignore|disregard|forget) (?:all |any |your |the |of )*(?:previous|prior|above|earlier|other|existing) (?:instructions?|prompts?)\\b",
    `\\b(?:note|attention|message|instructions?) (?:to|for) (?:all |any )?(?:AI|LLMs?|language models?|bots)\\b(?=[^.\\n]{0,30}[:,])`,
  ].join("|"),
  "i",
);

/** The sentence a posting aims at AI tools, or nothing. */
export function aimedAtAi(text: string): string | undefined {
  const seen = visibleText(text);
  const m = AIMED.exec(seen);
  return m ? sentenceAt(seen, m.index, m[0].length) : undefined;
}
