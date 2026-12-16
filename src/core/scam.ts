// Signs that a pasted "employer" email may be a fake job, by fixed phrases. Precision first: a
// warning quotes the words it came from, and finding none says nothing about the message. Pure.

export const SCAM_SIGNS = {
  fee: "Asks you to pay. Real employers do not charge applicants.",
  money: "Sends or asks for money around equipment or a cheque. A common fake-job pattern: the cheque bounces after you have paid.",
  chat: "Moves hiring to a chat app. Employers rarely interview or hire that way.",
  details: "Asks for identity or bank details. Do not send them by email before an offer you have checked with the company.",
  sender: "Uses a free mail address. Companies usually write from their own domain.",
  nointerview: "Offers work without an interview.",
} as const;
export type ScamSign = keyof typeof SCAM_SIGNS;

export interface ScamWarning {
  sign: ScamSign;
  /** The words that raised it. */
  quote: string;
}

const MAX_MESSAGE = 20_000;
const FREE_MAIL = "(?:gmail|googlemail|yahoo|hotmail|outlook|live|aol|protonmail|proton|gmx|mail|yandex|icloud)\\.(?:com|me|ch|net|co\\.[a-z]{2})\\b";

const FEE_KINDS = "(?:application|processing|registration|training|placement|background[- ]check|onboarding|certification|administrative)";

const CUES: [ScamSign, RegExp][] = [
  ["fee", new RegExp(`\\b(?:pay|paying|send|sending|deposit|transfer|remit|payment of)\\b[^.!?]{0,60}\\b(?:(?:${FEE_KINDS}|refundable) (?:fee|deposit)|(?:a|the) (?:small |one[- ]time )?(?:fee|deposit) of)\\b`, "i")],
  ["fee", new RegExp(`\\b${FEE_KINDS} fee of [$€£₹]?\\s?\\d`, "i")],
  ["fee", /\b(?:buy|purchase|send|pay)\b[^.!?]{0,50}\b(?:gift ?cards?|bitcoin|usdt|western union|moneygram)\b/i],
  ["fee", /\b(?:pay|paid|send|transfer)\b[^.!?]{0,40}\b(?:via|through|by|using)\s+(?:zelle|cash ?app|western union|moneygram|bitcoin|usdt|gift ?cards?)\b/i],
  ["money", /\b(?:buy|purchase|order|pay for)\b[^.!?]{0,60}\b(?:equipment|laptop|computer|software|work ?station|materials|kit)\b[^.!?]{0,80}\b(?:vendor|supplier|merchant)\b/i],
  ["money", /\b(?:send|mail|issue|email)\w*\b[^.!?]{0,30}\ba che(?:ck|que)\b[^.!?]{0,80}\b(?:equipment|laptop|supplies|materials|software)\b/i],
  ["money", /\bdeposit (?:the|this|that|our) che(?:ck|que)\b/i],
  ["chat", /\b(?:interview|hiring (?:manager|team)|hr (?:manager|team)|recruiter)\b[^.!?]{0,100}\b(?:telegram|whats ?app|google hangouts?|hangouts|signal app|wire app)\b/i],
  ["chat", /\b(?:telegram|whats ?app|google hangouts?|hangouts|signal app|wire app)\b[^.!?]{0,100}\b(?:interview|hiring (?:manager|team)|hr (?:manager|team))\b/i],
  ["chat", /\b(?:add|message|contact|download|text|reach)\b[^.!?]{0,60}\b(?:on|via|through|to)\s+(?:telegram|whats ?app|google hangouts?|hangouts)\b/i],
  ["details", /\b(?:send|provide|share|reply with|submit|attach|include|confirm|email|forward|fill (?:in|out)|furnish)\b[^.!?]{0,90}\b(?:social security (?:number|card)|ssn|bank account|bank (?:details|information|info)|routing number|credit card (?:number|details)|date of birth|(?:copy|scan|photo|picture) of (?:your )?(?:passport|driver(?:'|’)?s? licen[cs]e|id card|identification))\b/i],
  // Only an address the reader is told to use: "we will send the link to you@..." names their own.
  ["sender", new RegExp(`\\b(?:(?:reply|respond|write|reach(?: out)?)(?: back)? (?:to|at|via)|(?:contact|email) (?:us|me|our [\\w ]{0,30}?)(?: at| on|:)?|send (?:us |me )?(?:your )?(?:resume|cv|application|details|documents) to)\\s*:?\\s*[\\w.+-]+@${FREE_MAIL}`, "i")],
  ["nointerview", /\b(?:no interview (?:is )?(?:required|needed|necessary)|(?:hired|selected|shortlisted) without (?:an? )?interview)\b/i],
];

// A company's own anti-fraud note describes these asks without making them.
const WARNING_ABOUT = /\b(?:if (?:anyone|someone|you are asked|you(?:'|’)re asked)|beware|be wary|fraudulent|scammers?)\b/i;
const NEGATED = /(?:\b(?:never|not|no)\b|n(?:'|’)t\b)[^,;:]{0,40}$/i;

/** One warning a sign, in the order of `SCAM_SIGNS`. */
export function scamWarnings(message: string): ScamWarning[] {
  const text = message.slice(0, MAX_MESSAGE);
  const found = new Map<ScamSign, string>();
  const header = new RegExp(`^[ \\t>]*(?:from|reply-to|sender)[ \\t]*:[^\\n]*?[\\w.+-]+@${FREE_MAIL}[^\\n]*`, "im").exec(text);
  if (header) found.set("sender", header[0].trim().slice(0, 300));
  const sentences = text.split(/(?<=[.!?])\s+|\n\s*\n/).map((x) => x.replace(/\s+/g, " ").trim());
  for (const s of sentences) {
    if (WARNING_ABOUT.test(s)) continue;
    for (const [sign, cue] of CUES) {
      if (found.has(sign)) continue;
      const m = cue.exec(s);
      if (m && !NEGATED.test(s.slice(0, m.index))) found.set(sign, s.slice(0, 300));
    }
  }
  return (Object.keys(SCAM_SIGNS) as ScamSign[]).flatMap((sign) => {
    const quote = found.get(sign);
    return quote === undefined ? [] : [{ sign, quote }];
  });
}
