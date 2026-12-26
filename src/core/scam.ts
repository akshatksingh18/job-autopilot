// Signs that a pasted "employer" email may be a fake job. Each looks for the thing asked for (a chat
// app, a cheque, a fee, an ID, a code) rather than for whole phrases, which scams reword endlessly. A
// needless "check this" costs little here, so a sign may fire on an honest email; it quotes the words
// it came from, and finding none says nothing about the message. Pure.

export const SCAM_SIGNS = {
  fee: "Asks you to pay. Real employers do not charge applicants.",
  money: "Sends or asks for money around equipment or a cheque. A common fake-job pattern: the cheque bounces after you have paid.",
  tasks: "Sounds like a paid-task scheme: small online tasks, then a deposit to unlock more or to withdraw. The earnings shown are not real.",
  forward: "Has you pass on parcels or money for someone else. These often come from fraud, and your name is on them.",
  chat: "Moves hiring to a chat app. Employers rarely interview or hire that way.",
  details: "Asks for identity, bank or login details. Do not send them before an offer you have checked with the company, and never pass on a code sent to your phone.",
  remote: "Asks for control of your computer. Someone connected to it can read your accounts.",
  sender: "Uses a free mail address. Companies usually write from their own domain.",
  nointerview: "Offers work without an interview or a call.",
  toogood: "Promises a lot of money for very little work.",
} as const;
export type ScamSign = keyof typeof SCAM_SIGNS;

export interface ScamWarning {
  sign: ScamSign;
  /** The words that raised it. */
  quote: string;
}

const MAX_MESSAGE = 20_000;
const FREE_MAIL = "(?:gmail|googlemail|yahoo|hotmail|outlook|live|aol|protonmail|proton|gmx|mail|yandex|icloud)\\.(?:com|me|ch|net|co\\.[a-z]{2})\\b";

const CHARGE = "(?:fees?|deposits?|charges?|costs?|payments?)";
const FEE_KINDS = "(?:application|processing|registration|training|placement|background[- ]check|screening|onboarding|certification|certificate|administrative|visa|permit|enrol?lment|membership|insurance|shipping|commitment|equipment|(?:starter |employment |work )?kit|materials?|course)";
const AMOUNT = "(?:[$€£₹] ?\\d[\\d,.]*|\\d[\\d,.]* ?(?:dollars|usd|euros?|eur|pounds|gbp|rupees|inr)\\b)";
const WALLETS = "(?:zelle|cash ?app|venmo|western union|moneygram|bitcoin|btc|usdt|crypto(?:currency)?)";
const CHAT_APPS = "(?:telegram|whats ?app|google (?:chat|hangouts?)|hangouts|signal (?:app|messenger)|wire app|wechat|skype)";
const ASK = "(?:send|provide|share|reply|submit|attach|include|confirm|e-?mail|forward|fill|furnish|upload|enter|text|tell|give|need|take|get|pull)";
const ID = "(?:passport|(?:driver(?:'|’)?s?|driving) licen[cs]e|id cards?|id|identification)";
const GEAR = "(?:equipment|laptop|computer|software|scanner|printer|headset|work ?station|office (?:items|supplies)|supplies|furniture|materials|kit)";

interface Cue {
  sign: ScamSign;
  cue: RegExp;
  /** Words that make the same sentence ordinary. */
  unless?: RegExp;
}

// "We cover the visa fee" is the opposite of asking for it.
const EMPLOYER_PAYS = /\b(?:we|us|company|team|employer)\b(?:(?:'|’)(?:d|ll))?.{0,20}\b(?:pay|cover|reimburse)s?\b|\b(?:is|are) (?:ours|on us|covered|paid by)\b|\bour (?:cost|expense)\b/i;
const LATER_OR_IN_PERSON = /\b(?:portal|workday|hr system|secure (?:form|link)|first day|day one|in person|bring|redact)\b/i;

// Tried on one sentence at a time.
const CUES: Cue[] = [
  { sign: "fee", cue: new RegExp(`\\b${FEE_KINDS}(?: processing)? ${CHARGE}\\b`, "i"), unless: EMPLOYER_PAYS },
  { sign: "fee", cue: new RegExp(`\\b${CHARGE}\\b.{0,20}${AMOUNT}|${AMOUNT}.{0,20}\\b(?:fee|deposit|charge)\\b`, "i"), unless: EMPLOYER_PAYS },
  { sign: "fee", cue: new RegExp(`\\brefundable\\b|\\b(?:pay|paid)\\b.{0,30}\\b(?:up ?front|in advance)\\b|\\b(?:certifica\\w+|training|course|report|check)\\b.{0,30}\\bcosts?\\b.{0,15}${AMOUNT}`, "i"), unless: EMPLOYER_PAYS },
  { sign: "fee", cue: new RegExp(`\\b(?:pay|paid|send|submit|transfer|payment|buy|collect|convert)\\w*\\b.{0,60}\\b${WALLETS}\\b`, "i") },
  { sign: "fee", cue: /\b(?:buy|purchase|send|pay|get|grab|pick up)\b.{0,50}\b(?:gift ?(?:cards?|items)|(?:apple|itunes|google play|steam|amazon) (?:cards?|vouchers?))\b/i },
  { sign: "money", cue: /\b(?:certified|cashier(?:'|’)?s|electronic|e-?) ?che(?:ck|que)\b|\b(?:deposit|print|bank|cash)\b.{0,30}\b(?:a|the|this|that|our) che(?:ck|que)\b(?!-)/i },
  { sign: "money", cue: new RegExp(`\\b(?:an? (?:\\w+ )?che(?:ck|que)|the che(?:ck|que)|funds|money)\\b(?!-).{0,80}\\b${GEAR}\\b`, "i"), unless: /\breimburse|\bexpens|\bstipend/i },
  { sign: "money", cue: new RegExp(`\\b(?:buy|purchase|order|pay for)\\b.{0,60}\\b${GEAR}\\b.{0,80}\\b(?:vendors?|suppliers?|merchants?|partner|store|link)\\b|\\b(?:must|have to|has to|need to|required to)\\b.{0,10}\\b(?:buy|purchase|order|pay for)\\b.{0,60}\\b${GEAR}\\b`, "i") },
  { sign: "money", cue: /\b(?:pay|payments? to)\b.{0,20}\b(?:the|our) (?:\w+ )?(?:vendor|supplier|merchant|furniture company|dealer)\b/i },
  { sign: "money", cue: /\b(?:funds|money)\b.{0,20}\b(?:i|we)(?:'ll|’ll)? (?:will )?(?:send|provide)\b|\b(?:wire|transfer|forward|return|send)\b.{0,15}\bthe (?:rest|remainder|remaining|balance)\b/i },
  { sign: "tasks", cue: /\b(?:optimi[sz]\w*|boost\w*|rate|rating|review(?:ing)?|like|liking|subscrib\w+)\b.{0,60}\b(?:apps?|restaurants?|hotels?|products?|posts?|videos?|movies?|channels?|ratings?)\b.{0,80}\b(?:commissions?|clicking|earn\w*|(?:get|be) paid)\b/i },
  { sign: "tasks", cue: /\b(?:recharge|top[- ]up|deposit|add)\b.{0,80}\b(?:unlock|withdraw|release|wallet|account balance)|\b(?:unlock|withdraw|cash out)\w*\b.{0,60}\b(?:recharge|top[- ]up|deposit|first add)\b|\bbalance is negative\b/i },
  { sign: "tasks", cue: /\b(?:simple|easy|daily|online|small|premium) tasks?\b.{0,120}\b(?:earn\w*|commissions?|payouts?|recharge)\b|\bsets? of \d+ (?:\w+ )?tasks\b|\bproduct visibility\b.{0,60}\b(?:minutes|pay|earn\w*)\b|\bpa(?:y|ys|id) (?:you )?(?:for|to) (?:liking|like|rating|rate|watching|watch|subscribing)\b|\bapp optimi[sz]\w+/i },
  { sign: "forward", cue: /\b(?:parcels?|packages)\b.{0,60}\b(?:your|at) (?:own )?(?:home|house|address|apartment|residence)\b|\bre-?(?:pack(?:age|ing|aging)?|ship(?:ping)?|label\w*)\b.{0,60}\b(?:parcels?|packages?|electronics|items?|goods|them)\b/i, unless: /\b(?:relocat\w+|movers?|benefits?)\b/i },
  { sign: "forward", cue: /\b(?:transfers?|funds?|payments?|money)\b.{0,60}\b(?:(?:your|own) (?:own |personal )?(?:bank )?account|personal (?:bank )?accounts?)\b|\bpayroll\b.{0,30}\bpersonal (?:bank )?accounts?\b/i, unless: LATER_OR_IN_PERSON },
  { sign: "forward", cue: /\b(?:keep|take|retain|deduct)(?:ing)?\b.{0,20}\b\d{1,2} ?(?:%|percent)(?! of (?:your|their) (?:time|equity))/i, unless: /\b(?:tax|taxes|401|equity|time)\b/i },
  { sign: "chat", cue: new RegExp(`\\b${CHAT_APPS}\\b`, "i"), unless: /\b(?:uses|scale|api|integrat\w+|community|bots?|engineers?)\b/i },
  // By its name alone the app needs the capital: a "strong signal" is ordinary interview talk.
  { sign: "chat", cue: /\b(?:on|via|over|through|using) Signal\b/ },
  { sign: "chat", cue: /\binterviews?\b.{0,60}\b(?:text[- ](?:only|based)|(?:by|via|over|through) (?:a |an )?(?:online )?(?:text|chat|messenger|e-?mail|instant messag\w+))\b(?! (?:link|invit|confirm|address))|\btext[- ]?(?:only|based)? interview\b/i },
  { sign: "details", cue: new RegExp(`\\b${ASK}\\b.{0,90}(?:\\b(?:social security|ssn|bank (?:account|details|info\\w*|name|log-?in)|name of (?:your |the )bank|account type|routing number|credit card(?! compan| product| team)|credit (?:score|report)|date of birth|seed phrase|void(?:ed)? che(?:ck|que))\\b|\\bss ?#)`, "i"), unless: LATER_OR_IN_PERSON },
  { sign: "details", cue: new RegExp(`\\b(?:cop(?:y|ies)|scans?|photos?|pictures?|selfie|front and back)\\b.{0,20}\\b(?:of|with|holding)\\b.{0,20}\\b${ID}\\b|\\b(?:passport|licen[cs]e|id) (?:picture|photo|copy|scan)\\b`, "i"), unless: /\bportal\b|\bid of\b|\bshown on\b/i },
  { sign: "details", cue: /\b(?:tell|give|read|text|send|forward)\b.{0,15}\b(?:me|us)\b.{0,15}\bcode\b(?! (?:sample|link|review|repo))|\bgoogle voice code\b|\bpull your (?:credit )?(?:score|report)\b/i },
  { sign: "remote", cue: /\b(?:any ?desk|team ?viewer|ultraviewer|rust ?desk|remote access to your)\b/i },
  // Only an address the reader is told to use: "we will send the link to you@..." names their own.
  { sign: "sender", cue: new RegExp(`\\b(?:(?:reply|respond|write|reach(?:ed)?(?: out)?)(?: back)? (?:to|at|via)|(?:contact|e-?mail|add|message) (?:us|me|our [\\w ]{0,30}?)?(?: at| on|:)?|send (?:us |me )?(?:(?:your|a) )?(?:resume|cv|application|details|documents|chat|message|text) to)\\s*:?\\s*[\\w.+-]+@${FREE_MAIL}`, "i") },
  { sign: "nointerview", cue: /\bno interview\b|\b(?:hired|selected|shortlisted) without (?:an? )?interview\b|\bno need (?:for a|to schedule a) (?:\w+ )?(?:call|interview)\b|\b(?:no|without|don(?:'|’)t need) (?:any )?references\b/i, unless: /\breferences? (?:yet|until)\b/i },
  { sign: "toogood", cue: new RegExp(`${AMOUNT}.{0,60}\\b(?:\\d{1,2} ?min\\w*|(?:[1-9]|10|one|two|three|four|five|six|seven|a few) hours?(?! interview| call))\\b.{0,20}(?:\\b(?:a|per|each) (?:day|week)\\b|[.!]?$)|\\bguaranteed (?:\\w+ )?(?:income|earnings|placement)\\b|\\bguarantees? (?:you )?(?:a )?(?:job|placement|income)\\b`, "i"), unless: /\binterview\b/i },
  { sign: "toogood", cue: /\b(?:only|just|work\w*|takes?|spend\w*)\b.{0,20}\b\d{1,2}(?: ?(?:-|–|to) ?\d{1,2})? min(?:ute)?s? (?:a|per|each|every) day\b/i },
];

// A company's own anti-fraud note describes these asks without making them.
const WARNING_ABOUT = /\b(?:if (?:anyone|someone|you are asked|you(?:'|’)re asked)|beware|be wary|fake jobs?|fraudulent|scammers?)\b/i;
const NEGATED = /(?:\b(?:never|not|no)\b|n(?:'|’)t\b)[^,;:]{0,40}$|\bnever\b/i;

/** One warning a sign, in the order of `SCAM_SIGNS`. */
export function scamWarnings(message: string): ScamWarning[] {
  const text = message.slice(0, MAX_MESSAGE);
  const found = new Map<ScamSign, string>();
  const header = new RegExp(`^[ \\t>]*(?:from|reply-to|sender)[ \\t]*:[^\\n]*?[\\w.+-]+@${FREE_MAIL}[^\\n]*`, "im").exec(text);
  if (header) found.set("sender", header[0].trim().slice(0, 300));
  // "Mr. Brown" is not the end of a sentence.
  const sentences = text.replace(/\b(Mr|Mrs|Ms|Dr)\./g, "$1").split(/(?<=[.!?])\s+|\n\s*\n/).map((x) => x.replace(/\s+/g, " ").trim());
  for (const s of sentences) {
    if (WARNING_ABOUT.test(s)) continue;
    for (const { sign, cue, unless } of CUES) {
      if (found.has(sign) || unless?.test(s)) continue;
      const m = cue.exec(s);
      if (m && (sign === "nointerview" || !NEGATED.test(s.slice(0, m.index)))) found.set(sign, s.slice(0, 300));
    }
  }
  return (Object.keys(SCAM_SIGNS) as ScamSign[]).flatMap((sign) => {
    const quote = found.get(sign);
    return quote === undefined ? [] : [{ sign, quote }];
  });
}
