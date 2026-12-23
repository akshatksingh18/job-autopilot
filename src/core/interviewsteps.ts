// The interview steps a posting lists under its own heading ("Our interview process"). Precision
// first: the list has to read like interview stages. Computed from the stored text, never saved.

export interface InterviewSteps {
  /** The stages in the posting's words; empty when it describes them in a sentence instead. */
  steps: string[];
  /** The sentence, when there is no list. */
  text: string;
  /** Unpaid or paid work done outside an interview: a take-home, a case study, a test task. */
  homework: boolean;
}

const HEADING =
  /^(?:[^\w\n]*)(?:(?:our|the|typical|application|full)\s+){0,2}(?:interview(?:ing)?|hiring|recruitment|recruiting|selection|application) (?:process|steps|stages|journey)\b[^\n?]{0,60}$|^[^\w\n]*(?:how we hire|how we interview|what the (?:interview )?process looks like)\b[^\n?]{0,40}$/i;
const STAGE =
  /\b(?:interviews?|screen(?:ing)?|call|chat|conversations?|assessment|take[- ]home|onsite|on-site|panel|references?|discussion|exercise|presentation|case study|live case|test|task|coding|system design|deep[- ]dive|meet(?:ing)?|value talk|final|offer|hiring manager|round|stage)\b/i;
const HOMEWORK = /\btake[- ]home|\bhome prep|\bcase study\b(?! interview)|\btest task|\bpaid (?:trial|task)|\bcoding challenge|\bhomework/i;
const ITEM = /^(?:[-•*·–]|\d{1,2}[.)])\s+(.{3,})$/;
const LONE_MARK = /^(?:[-•*·–]|\d{1,2}[.)])$/;

const tidy = (s: string) => {
  const one = s.replace(/\s+/g, " ").replace(/[\s;,.]+$/, "").trim();
  return one.length > 160 ? `${one.slice(0, 157).trimEnd()}…` : one;
};

function stepsUnder(lines: string[], from: number): string[] {
  const out: string[] = [];
  let intro = 0;
  for (let i = from; i < lines.length && out.length < 10; i++) {
    let item = ITEM.exec(lines[i]!)?.[1];
    // Some feeds put the bullet on a line of its own.
    if (!item && LONE_MARK.test(lines[i]!) && lines[i + 1] && !LONE_MARK.test(lines[i + 1]!)) item = lines[++i];
    if (item) out.push(tidy(item));
    else if (out.length || ++intro > 2 || lines[i]!.length > 200) break;
  }
  return out;
}

export function findInterviewSteps(description: string): InterviewSteps | undefined {
  const lines = description.split("\n").map((l) => l.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.length > 110 || /^[-•*]/.test(lines[i]!) || !HEADING.test(lines[i]!)) continue;
    const next = lines[i + 1] ?? "";
    const arrows = next.split(/\s*(?:→|➔|->|>)\s*/).filter(Boolean);
    const steps = arrows.length > 2 ? arrows.slice(0, 10).map(tidy) : stepsUnder(lines, i + 1);
    if (steps.length > 1 && steps.filter((s) => STAGE.test(s)).length * 2 >= steps.length) {
      return { steps, text: "", homework: steps.some((s) => HOMEWORK.test(s)) };
    }
    // "The process may include a recruiter screen, a coding assessment and a reference check."
    if (next.length < 400 && !ITEM.test(next) && (next.match(new RegExp(STAGE.source, "gi")) ?? []).length > 2) {
      return { steps: [], text: next.replace(/\s+/g, " "), homework: HOMEWORK.test(next) };
    }
  }
  return undefined;
}
