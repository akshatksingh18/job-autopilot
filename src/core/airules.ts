// What a posting says about AI in its own hiring: whether applicants may use it, and whether the
// employer uses it to read applications. Precision first, with the sentence that says so; a duty or
// a product that involves AI is not a rule. Computed from the stored text, never saved.

export type AiUse = "no" | "limits" | "yes" | "guide";

export interface AiRules {
  /** What applicants are told: not allowed, allowed for some things, welcome, or a guide to read. */
  use?: { kind: AiUse; quote: string };
  /** The employer reads or sorts applications with AI. */
  screening?: { quote: string; optOut?: string };
}

export const AI_USE_NAMES: Record<AiUse, string> = {
  no: "Not allowed in applications or interviews",
  limits: "Allowed for some things only",
  yes: "Allowed",
  guide: "They publish rules to read first",
};

const AI = "(?:AI|A\\.I\\.|artificial intelligence|ChatGPT|LLMs?|generative AI|GenAI)";
const HAS_AI = new RegExp(`\\b${AI}\\b`);
/** The sentence is about applying, not about the work. */
const APPLYING = /\b(?:applications?|applying|interview\w*|assessments?|take[- ]home|resume|résumé|CVs?|cover letters?|candidates?|recruit(?:ment|ing)|hiring|screening)\b/i;

const DENIED = new RegExp(
  [
    `\\b(?:do not|don['’]t|cannot|can['’]t|must not|may not|not) (?:permit|allow|accept|use|rely on|submit)\\b[^.]{0,60}\\b${AI}\\b`,
    `\\b(?:refrain from|avoid|without|prohibit\\w*|no) (?:the )?(?:us(?:e|ing)(?: of)?|help (?:of|from)|assistance (?:of|from))?\\s*(?:any )?${AI}\\b`,
    `\\b${AI}\\b[^.]{0,60}\\b(?:is|are) (?:not (?:permitted|allowed|accepted)|prohibited|forbidden)\\b`,
    `\\bdon['’]t use (?:it|them) (?:to|for|during|in)\\b`,
  ].join("|"),
  "i",
);
const ALLOWED = new RegExp(
  `\\b(?:happy for you to use|welcome to use|free to use|encourage\\w* (?:you|candidates|applicants) to use|(?:you|candidates|applicants) (?:may|can) use|okay to use|fine to use)\\b[^.]{0,60}\\b(?:${AI}|it)\\b`,
  "i",
);
const GUIDE = new RegExp(
  `\\b(?:guidance|guidelines?|policy|guide)\\b[^.]{0,40}\\b${AI}\\b|\\b${AI}\\b[^.]{0,25}\\b(?:usage|guidance|guidelines?|policy)\\b|\\bhow you can use ${AI}\\b[^.]{0,40}\\b(?:process|application|interview)`,
  "i",
);
/** The guide has to be meant for the applicant. */
const FOR_YOU = /\b(?:candidates?|applicants?|your (?:application|interview)|our (?:application|interview|hiring|recruitment|process)|an application|application process|interview process)\b/i;

const SCREENS = new RegExp(
  `\\b(?:use|uses|using|utili[sz]es?|rely on|relies on|employs?|leverages?|assisted by|supported by)\\b[^.]{0,60}\\b(?:${AI}|automated employment decision tools?)\\b|\\b${AI}(?:[- ](?:assisted|powered|based))?[^.]{0,20}\\btools?\\b[^.]{0,60}\\b(?:recruit|hiring|applications?)|\\b(?:automated employment decision tools?)\\b`,
  "i",
);
const EMPLOYER = /\b(?:we|our|us|the company|may utilize|may use)\b|^[A-Z][\w&.]*(?:\s[A-Z][\w&.]*){0,3} (?:may )?(?:uses?|utili[sz]es?)\b/i;
const ON_YOU = /\b(?:recruit(?:ment|ing) (?:process\w*|team\w*)|hiring (?:process|decisions?)|(?:screen|review|assess|organi[sz]e|match|analy[sz]e|evaluat|prioriti[sz])\w*[^.]{0,60}\b(?:applications?|candidates?|resumes?|résumés?|CVs?|qualifications)|information (?:from|in|provided in) (?:your )?(?:resumes?|CVs?))\b/i;
const OPT_OUT = /\bopt(?:ing)?[- ]?out\b/i;
/** A duty, a skill asked for, or what the product does. */
const WORK = /^(?:you (?:build|use|work|own|lead)\b|build|design|develop|lead|own|evaluate|coach|use our|partner|manage|drive|experience|familiarity|proven|ability|help|work|create|implement|support|you will|you['’]ll)\b|\b(?:our customers|for customers|clients?|expertise|successful candidate will|ideal candidate)\b/i;

const MOST = 260;
const short = (s: string) => (s.length > MOST ? `${s.slice(0, s.lastIndexOf(" ", MOST - 1)).trimEnd()}…` : s);

export function findAiRules(description: string): AiRules | undefined {
  if (!HAS_AI.test(description) && !/automated employment decision/i.test(description)) return undefined;
  const sentences = description
    .split(/\n|(?<=[.!?])\s+(?=[A-Z“"])/)
    .map((s) => s.replace(/\s+/g, " ").replace(/^[\s•*·–—-]+/, "").trim())
    .filter((s) => s.length > 15 && s.length < 700);
  let use: AiRules["use"];
  let screening: AiRules["screening"];
  let optOut: string | undefined;
  const set = (kind: AiUse, s: string) => {
    // A plain rule says more than a link to a guide.
    if (!use || (use.kind === "guide" && kind !== "guide")) use = { kind, quote: short(s) };
  };
  for (const s of sentences) {
    if (OPT_OUT.test(s) && /\b(?:AI|automated|application|review)\b/.test(s)) optOut ??= short(s);
    if (WORK.test(s) || !(HAS_AI.test(s) || /automated employment decision/i.test(s))) continue;
    if (APPLYING.test(s)) {
      const no = DENIED.test(s);
      const yes = ALLOWED.test(s);
      // "We do not rely on AI to make decisions" is about the employer.
      const employer = /\b(?:we|our team|humans?)\b[^.]{0,30}\b(?:do not|don['’]t|never) (?:rely|use)\b|\bdecisions?\b/i.test(s);
      if (no && yes) set("limits", s);
      else if (no && !employer) set("no", s);
      else if (yes) set("yes", s);
      else if (GUIDE.test(s) && FOR_YOU.test(s)) set("guide", s);
    }
    if (!screening && SCREENS.test(s) && EMPLOYER.test(s) && ON_YOU.test(s) && !DENIED.test(s)) screening = { quote: short(s) };
  }
  if (screening && optOut) screening.optOut = optOut;
  return use || screening ? { ...(use ? { use } : {}), ...(screening ? { screening } : {}) } : undefined;
}
