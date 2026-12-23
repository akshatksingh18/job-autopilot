// What a posting says it gives on top of pay: a retirement match, equity, time off and the like, each
// with the words that say so. Precision first: "bonus points" is not a bonus and "equity research" is
// not equity. Computed from the stored text, never saved, and no effect on the score.

export interface Benefit {
  key: string;
  /** Short and specific where the posting is: "401(k) match up to 4%". */
  label: string;
  quote: string;
}

/** Words that show a sentence is about what you are paid, not about the work. */
const PAY = /\b(?:compensation|salary|base|benefits?|package|offers?|offering|eligible|cash|generous|perks?|OTE|total rewards|you share|ownership|bonus|equity|insurance|PTO|401)\b|[$£€]\s?\d/i;
const DENIED = /\b(?:not (?:eligible|offered|available|provided|include)|does not|do not|don['’]t|cannot|unable|no longer|without)\b|\bno (?:equity|bonus|benefits|visa|immigration)/i;

/** A duty or a requirement that mentions benefits, not something the job gives you. */
const DUTY =
  /^(?:own|lead|partner|use|manage|support|drive|build|design|develop|coordinate|work(?:ing)? with|administer|advise|oversee|execute|help|ensure|review|analy[sz]e|prepare|model|onboarding|benefits & health|provide|provides|map|familiarity|you will|you['’]ll (?:own|lead|partner|work|manage|be the))\b|\b(?:you have|you['’]ve|proven|years['’]? (?:of )?|prior|previous|professional)\s+(?:\w+\s+)?experience\b|\bexperience (?:with|in|partnering|managing|administering)\b|\bvendors?\b/i;

interface Rule {
  key: string;
  re: RegExp;
  /** The sentence must also read like pay and perks. */
  pay?: boolean;
  not?: RegExp;
  label: (near: string) => string;
}

/** "a 100% match up to 4%": the share of pay is the figure that follows "up to". */
const share = (near: string, max: number) => {
  const pct = Number((/up to (?:a )?(\d{1,2}(?:\.\d)?)\s?%/i.exec(near) ?? /(?<!\d)(\d{1,2}(?:\.\d)?)\s?%/.exec(near))?.[1]);
  return pct > 0 && pct <= max ? pct : undefined;
};
const DAYS = /\b(\d{2})\+?\s*(?:(?:paid|working|business|annual|vacation|holiday|full)\s+)*days?\b/i;
const money = (s: string) => /(?:up to\s+)?[$£€]\s?\d[\d,]*(?:\.\d+)?(?:\s?k\b)?/i.exec(s)?.[0].replace(/^up to\s+/i, "up to ").replace(/[,\s]+$/, "");
const withMoney = (name: string) => (near: string) => {
  const m = money(near);
  return m ? `${name} (${m})` : name;
};

const RULES: Rule[] = [
  {
    key: "retirement",
    re: /401\s?\(?k\)?/i,
    label: (near) => {
      if (!/\bmatch|\bcontribut/i.test(near)) return "401(k) plan";
      const pct = share(near, 15);
      return pct ? `401(k) match (${pct}%)` : "401(k) match";
    },
  },
  { key: "pension", re: /\bpension (?:contributions?|scheme|plan|match)\b|\b(?:company|employer|workplace|matched|matching) pension\b/i, label: (near) => { const pct = share(near, 25); return pct ? `Pension (${pct}%)` : "Pension"; } },
  {
    key: "equity",
    re: /\bequity\b|\bstock options?\b|\bRSUs?\b|\bshare options?\b/i,
    pay: true,
    not: /\b(?:private|pay|health|racial|gender|brand) equity\b|\b(?:internal|external) equity\b|\bcompensation (?:design|process(?:es)?|cycles?)\b|\bequity (?:research|investments?|capital|markets?|partners|traders?|trading|and inclusion|statement)\b|equity-related|(?:diversity|inclusion),? (?:and |& )?equity|equity,? (?:and |& )?(?:diversity|inclusion|belonging)/i,
    label: () => "Equity",
  },
  { key: "bonus", re: /\b(?:annual|yearly|performance|sign[- ]?on|signing|target|discretionary|cash|company|quarterly|variable)(?:[- ](?:based|performance|target|annual|cash|incentive))? bonus(?:es)?\b|\bbonus (?:plan|program|scheme|eligib|opportunit)\w*|\b\d{1,2}% (?:target )?bonus\b/i, label: (near) => (/sign[- ]?(?:on|ing)/i.test(near) ? "Signing bonus" : "Bonus") },
  { key: "health", re: /\b(?:health|medical|dental)\b[^.\n]{0,40}\b(?:insurance|coverage|cover|plans?|vision|benefits)\b|\bhealthcare (?:coverage|plan|benefits)\b/i, not: /\b(?:customers?|patients?|clients?|claims)\b/i, label: () => "Health cover" },
  {
    key: "timeoff",
    re: /\bPTO\b|\bpaid (?:time off|vacation|holidays)\b|\bannual leave\b|\bdays(?: of)? (?:paid )?(?:vacation|holidays?|leave|time off)\b|\b(?:unlimited|flexible|generous) (?:paid )?(?:vacation|holidays?|time off|leave)\b/i,
    label: (near) => {
      if (/\bunlimited\b/i.test(near)) return "Unlimited time off";
      const n = Number(DAYS.exec(near)?.[1]);
      return n >= 10 && n <= 45 ? `${n} days off a year` : "Paid time off";
    },
  },
  {
    key: "parental",
    re: /\b(?:parental|maternity|paternity|family) (?:& family )?leave\b/i,
    label: (near) => {
      const m = /\b(\d{1,2})[- ](weeks?|months?)\b/i.exec(near);
      return m ? `Parental leave (${m[1]} ${m[2]!.toLowerCase().replace(/s?$/, "s")})` : "Parental leave";
    },
  },
  { key: "learning", re: /\b(?:learning|education(?:al)?|professional development|training|conferences?|tuition|career development)\b[^.\n;]{0,30}\b(?:budget|stipend|allowance|reimbursement)\b/i, not: /\b(?:marketing|reinforcement|machine) (?:learning|development)\b/i, label: withMoney("Learning budget") },
  { key: "stipend", re: /\b(?:home[- ]office|wellness|well-?being|fitness|gym|commut\w+|transport\w*|lunch|meals?|remote[- ]work|internet|phone)\b[^.\n;]{0,25}\b(?:budget|stipend|allowance|reimbursements?|benefits)\b/i, not: /^.{0,120}\|.*\|/, label: withMoney("Stipends") },
  {
    key: "immigration",
    re: /\b(?:cover|pay|reimburse)\w*\b[^.\n]{0,40}\b(?:visa|immigration)\b|\bimmigration (?:support|assistance|lawyers?|attorneys?|counsel)\b|\bvisa (?:fees|costs|support|assistance)\b|\bgreen card (?:support|sponsorship|processing|assistance)\b/i,
    not: /\b(?:requir|need)\w*\s+(?:a\s+)?(?:visa|immigration)|\b(?:mastercard|card schemes?|payments?|processes|stakeholders|candidates?|team members|new hires?)\b/i,
    label: () => "Help with visa or immigration costs",
  },
  { key: "week", re: /\b(?:4|four)[- ]day (?:work ?)?week\b/i, label: () => "Four-day week" },
  { key: "sabbatical", re: /\bsabbaticals?\b/i, pay: true, label: () => "Sabbatical" },
];

/** Every benefit named, once each, in a fixed order. */
export function findBenefits(description: string): Benefit[] {
  const found = new Map<string, Benefit>();
  const sentences = description.split(/\n|(?<=[.!?])\s+(?=[A-Z])/).map((s) => s.replace(/\s+/g, " ").replace(/^[\s•*·–—-]+/, "").trim()).filter((s) => s.length > 2);
  for (const s of sentences) {
    for (const r of RULES) {
      const m = r.re.exec(s);
      if (!m || (r.not && r.not.test(s)) || (r.pay && !PAY.test(s.replace(m[0], ""))) || DENIED.test(s) || DUTY.test(s)) continue;
      // Whole words only, so "100%" is never read as "00%".
      const near = s.slice(Math.max(0, m.index - 45), m.index + m[0].length + 45).replace(/^\S*\s/, (w) => (m.index > 45 ? "" : w));
      const label = r.label(near);
      const kept = found.get(r.key);
      // A later sentence replaces the first only when it says more, such as how many days.
      if (kept && !(/\d|Unlimited|match/.test(label) && !/\d|Unlimited|match/.test(kept.label))) continue;
      const from = Math.max(0, m.index - 90);
      found.set(r.key, { key: r.key, label, quote: s.length <= 220 ? s : `${from ? "…" : ""}${s.slice(from, from + 210).trim()}…` });
    }
  }
  return RULES.flatMap((r) => found.get(r.key) ?? []);
}
