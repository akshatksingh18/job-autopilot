// Work-authorisation signals read from posting text. Rules favour precision: the bare word
// "sponsorship" is ignored because it also matches event sponsors and card BIN sponsorship.

import type { Country, VisaSignal, VisaStatus } from "./types.ts";
import { PREFERRED_HEADING } from "./requirements.ts";
import { sentenceAt } from "./text.ts";

const VISA_WORDS = String.raw`(?:visa|immigration|employment|work authori[sz]ation|h-?1-?b|sponsorship|work permit)`;

const NO_SPONSORSHIP: RegExp[] = [
  // "will not sponsor", "unable to offer visa sponsorship", "do not provide H-1B sponsorship"
  new RegExp(
    String.raw`(?:not|unable to|cannot|can't|won't|will not|do not|don't|does not|doesn't|are not able to|is not able to)\s+(?:currently\s+|presently\s+)?(?:be\s+able\s+to\s+)?(?:offer|provide|support|sponsor)(?:ing|s)?\b[^.]{0,40}?${VISA_WORDS}(?!s?[^.,;\n]{0,20}\bfor\s+every\b)`,
    "i",
  ),
  /\b(?:will|do|does|can|are)\s+not\s+(?:be\s+)?sponsor(?:ing|ed)?\b/i,
  // "not currently able to sponsor visas for fellows", "do not have the ability to sponsor"; not "for every role".
  /\b(?:not|n't)\s+(?:(?:currently|presently)\s+)?(?:(?:able|in\s+a\s+position)\s+to|have\s+the\s+(?:ability|capacity)\s+to)\s+(?:sponsor|(?:offer|provide)\s+(?:\w+\s+)?sponsorship)\b(?![^.,;\n]{0,20}\bfor\s+every\b)/i,
  // "Applicants requiring sponsorship will not be considered".
  /\brequir(?:e|es|ing)\s+(?:\w+\s+){0,2}sponsorship\b[^.\n]{0,40}?(?:\bnot|n't)\s+(?:be\s+)?(?:considered|accepted|eligible)\b/i,
  // "authorization that does not now or in the future require sponsorship", "candidates who do not need sponsorship".
  /(?<!\b(?:if|whether|unless)\b[^.\n]{0,40})\b(?:do|does|will|would)(?:\s+not|n't)\b(?!\s+(?:hesitate|worry|matter|discriminate|ask))[^.\n]{0,40}?\b(?:need|require)\s+(?:\w+\s+){0,2}?sponsorship\b/i,
  // A form-like line: "Visa sponsorship: No", "Sponsorship available? No".
  /\bsponsorship\s*(?:available|offered|provided)?\s*[:?]\s*(?:no\b(?!\s+(?:problem|issue|limit))|none\b|n\/a\b|not\s+(?:available|offered|provided|possible|eligible|supported)\b|unavailable\b)/i,
  /\bh-?1-?b\s+transfers?\s+(?:only\b|but\s+not\b)/i,
  // Not "without sponsorship for an export license", which is about export rules.
  /without\s+(?:(?:the\s+)?(?:need|requirement|necessity)\s+(?:for|of)\s+)?(?:current\s+or\s+future\s+|future\s+|any\s+)?(?:employer\s+|company\s+)?(?:visa\s+|immigration\s+)?sponsorship(?!\s+(?:for|of)\s+(?:an?\s+)?export)/i,
  /\b(?:does\s+not|doesn't)\s+require\s+(?:\w+\s+)?sponsorship/i,
  // "without requiring sponsorship", "without restriction or employer sponsorship".
  /\bwithout\s+(?:requiring\s+|the\s+need\s+for\s+(?:a\s+)?new\s+|restrictions?\s+(?:or|and)\s+(?:any\s+)?)(?:current\s+or\s+future\s+|future\s+|any\s+)?(?:employer\s+|company\s+)?(?:visa\s+|immigration\s+)?sponsorship/i,
  /\bno\s+(?:\w+\s+)?sponsorship\s+(?:is\s+)?(?:currently\s+|presently\s+)?(?:available|offered|provided)/i,
  /\b(?:role|position|job)\s+does\s+not\s+include\s+(?:\w+\s+)?sponsorship/i,
  /(?:visa|immigration|h-?1-?b)\s+sponsorship\s+(?:is\s+)?(?:not|un)\s?(?:available|offered|provided|possible)/i,
  /\bno\s+(?:visa|immigration|h-?1-?b)\s+sponsorship/i,
  // "Remote roles are not eligible" speaks of some jobs only.
  /(?<!\bremote\s+roles\s+are\s+)\b(?:not|unable)\s+(?:currently\s+)?(?:eligible|open)\s+(?:for|to)\s+(?:a\s+|us\s+)?(?:visa\s+|immigration\s+)?sponsorship/i,
  /\bsponsorship\s+(?:is|are|will|can)\s*(?:not|n't)\s+(?:be\s+)?(?:currently\s+)?(?:available|offered|provided|possible)(?!\s+(?:for|in)\s+(?:all|every)\b)/i,
  /\b(?:visa|immigration)\s+(?:support|assistance)\s+(?:is|will|can)\s*(?:not|n't)\s+(?:be\s+)?(?:available|offered|provided|possible)/i,
  // "not able to consider candidates who now or in the future will require visa sponsorship".
  /\b(?:not|unable\s+to)\b[^.\n]{0,15}\bconsider(?:ing)?\b[^.\n]{0,80}?\brequir(?:e|es|ing)\s+(?:\w+\s+)?sponsorship/i,
  // A line or sentence that opens with it: "- No sponsorship or transfer of visa".
  /(?:^|\n|[.!?]\s)[^\w\n]*no\s+(?:visa\s+)?sponsorship\b(?!\s+(?:is\s+)?(?:required|needed|necessary))/i,
  /\bpermanently\s+authori[sz]ed\s+to\s+work\b/i,
  // "you already have the right to work in the US", "with an existing right to work in Sweden"; not "if you already have".
  /(?<!(?:\bnot|n't|\bif|\bwhether|\bunless)\b[^.\n]{0,20})\b(?:already\s+have\s+(?:the|a)|existing)\s+right\s+to\s+work\s+in\b/i,
  /(?:opt|cpt|stem opt|f-?1)[^.]{0,30}?(?:not\s+(?:accepted|eligible|considered)|ineligible)/i,
  /(?:not|cannot|unable to)\s+(?:accept|consider)[^.]{0,30}?\b(?:opt|cpt|f-?1|h-?1-?b)\b/i,
];

const CITIZENSHIP: RegExp[] = [
  /\bmust\s+hold\s+citizenship\s+in\b/i,
  /\b(?:u\.?s\.?|united states)\s+citizen(?:s|ship)?\b[^.]{0,30}?\b(?:required|only|is a requirement|must)/i,
  /\bmust\s+(?:be|hold)\s+(?:a\s+)?(?:u\.?s\.?|united states)\s+citizen/i,
  /\b(?:u\.?s\.?|united states)\s+persons?\b[^.]{0,30}?\b(?:only|required)/i,
  /\b(?:only|requires?)\s+(?:u\.?s\.?|united states)\s+citizens/i,
  /\brequires?\s+(?:u\.?s\.?|united states)\s+(?:person|citizen)/i,
  /\b(?:must|need\s+to|have\s+to|required\s+to|is\s+to)\s+be\s+(?:an?\s+)?(?:us|united\s+states)\s+(?:persons?|citizens?)\b/i,
  /\bmust\s+be\s+(?:an?\s+)?us\s+or\s+\w+\s+citizens?\b/i,
  /\b(?:only|exclusively)\s+(?:hire|consider|employ|accept)\s+(?:us|united\s+states)\s+(?:persons?|citizens?)\b/i,
  /\bcitizenship\s+is\s+(?:a\s+requirement|required)\b/i,
  // A bullet that opens with it: "- Be a US citizen", "- US citizen/GC holder".
  /(?:^|\n)[^\w\n]*(?:be\s+an?\s+)?(?:us|united\s+states)\s+citizens?\b/i,
  // On a line of its own: "- U.S. citizenship and an active ...", "| U.S. Citizens".
  /(?:^|[\n|])[^\w\n|]*(?:u\.?s\.?|united states)\s+(?:citizenship\b|citizens?\s*(?:only\s*)?(?=$|[\n|]))/i,
  /\bitar\b[^.]{0,80}?\b(?:u\.?s\.?|united states)\s+person/i,
  /\b(?:green card|permanent resident)s?\s+(?:holders?\s+)?(?:only|required)/i,
];

const CLEARANCE: RegExp[] = [
  /\b(?:active|current)\s+(?:u\.?s\.?\s+)?(?:government\s+)?(?:secret|top secret|ts\/sci|ts|public trust|security)\b[^.\n]{0,70}?clearance/i,
  /\b(?:ability|able|eligib\w+|willing\w*)\b[^.\n]{0,40}?\bobtain\b[^.\n]{0,90}?\bclearance/i,
  // "requires active UK Security Check (SC) clearance", "Eligibility for SC clearance", "SC clearance eligibility required".
  /\brequires?\s+(?:an?\s+)?active\b[^.\n]{0,40}?\bclearance\b/i,
  /\beligibility\s+for\b[^.\n]{0,50}?\bclearance\b/i,
  /\bclearance\b(?:\s+eligibility\s+(?:is\s+)?required|\s+\(mandatory\))/i,
  /\bmust\s+(?:possess|hold|have)\s+(?:an?\s+)?(?:active\s+)?clearance/i,
  // "Active or prior security clearance", "An active US Government TS/SCI clearance", "Active TS/SCI required".
  /(?<!\b(?:without|no)\s+(?:an?\s+)?)\bactive\s+(?:or\s+\w+\s+|final\s+|high-level\s+|us\s+|government\s+)*(?:(?:secret|top secret|ts\/sci|ts|public trust|security)\s+){0,2}clearance\b/i,
  /\bclearance:\s+(?:active|current)\s+(?:secret|top secret|ts)\b/i,
  /\b(?:must|required\s+to)\s+(?:be\s+able\s+to\s+)?obtain\s+(?:and\s+\w+\s+)?(?:an?\s+)?(?:security\s+)?clearance/i,
  /\b(?:secret|top secret|ts\/sci|security|public trust)\s+clearance\b[^.]{0,30}?\b(?:required|must|is a requirement)/i,
  /\bmust\s+(?:be\s+able\s+to\s+)?(?:obtain|hold|possess|have)\s+(?:and\s+maintain\s+)?(?:an?\s+)?(?:active\s+)?(?:secret|top secret|ts\/sci|security|dod)\s+(?:security\s+)?clearance/i,
  // "Must be able to OBTAIN and MAINTAIN a Federal or DoD "PUBLIC TRUST"", "Ability to complete a federal Position of Public Trust Level 5 background investigation".
  /\b(?:ability|able|eligib\w+|willing\w*|must|required)\b[^.\n]{0,60}?\b(?:obtain|undergo|pass|complete)\b[^.\n]{0,140}?\bpublic\s+trust\b/i,
  /\bclearance(?:\s+required)?:\s+public\s+trust\b/i,
  // "you must have active Top Secret eligibility", "An active Q or Top Secret security clearance".
  /\bmust\s+have\s+(?:an?\s+)?(?:active|current)\s+(?:top\s+)?secret\s+eligibility\b/i,
  /\bactive\s+q\s+or\s+(?:top\s+)?secret\s+(?:security\s+)?clearance\b/i,
  /(?<!\bmay\s+)\bneed\s+to\s+be\s+eligible\s+for\b[^.\n]{0,50}?\bclearance\b/i,
];

const SPONSORS: RegExp[] = [
  /(?:visa|h-?1-?b|immigration)\s+sponsorship\s+(?:is\s+)?(?:available|offered|provided|possible)/i,
  /\b(?:will|can|do|does|are able to|happy to|willing to)\s+(?:offer|provide|sponsor|support)(?:s|ing)?\b[^.]{0,30}?(?:visas?|h-?1-?b|immigration|sponsorship)/i,
  /\bsponsor(?:ship)?\s+(?:for\s+)?(?:h-?1-?b|work\s+visas?|visas?)\s+(?:is\s+)?available/i,
  /\bwe\s+sponsor\s+(?:visas|h-?1-?b)/i,
  /\bopen\s+to\s+sponsoring\s+(?:\w+\s+)?visas?\b/i,
  /\bvisa\s+sponsorship\s*(?:available|offered|provided)?\s*[:?]\s*(?:yes|available|offered|provided)\b/i,
  // "Legally authorized to work in Japan, or eligible for sponsorship".
  /\b(?:authori[sz]ed|right)\s+to\s+work\b[^.\n]{0,40}?\bor\s+(?:be\s+)?eligible\s+for\s+(?:visa\s+)?sponsorship\b/i,
  /\b(?:position|role|job)\s+is\s+eligible\s+for\s+(?:visa|immigration|h-?1-?b)\s+sponsorship/i,
  /\bwe\s+(?:offer|provide)\s+support\s+for\s+(?:relocation\s+and\s+)?visas\b/i,
  // Hacker News headers: "| Full-time | Visa sponsorship |".
  /\|\s*visa\s+sponsorship\s*(?=\||$|\n)/i,
  /\bwe\s+(?:also\s+)?(?:offer|provide|support)\b[^.\n]{0,40}?\b(?:visa|h-?1-?b|immigration)\s+(?:sponsorship|support|transfers?)/i,
  /\b(?:can|will|do)\s+(?:consider|accept|support)\s+h-?1-?b\s+transfers?/i,
  // A benefit on a line of its own: "- Visa sponsorship", "Relocation support and visa sponsorship where applicable".
  /(?:^|\n)[^\w\n]*(?:relocation\s+(?:support|assistance|package)?\s*(?:and|&|\+)\s*)?visa\s+sponsorship(?:\s*(?:and|&|\+)\s*relocation[^\n.]{0,60})?(?:\s+(?:where applicable|available|support|assistance))?[^\w\n:]*(?=\n|$)/i,
];
/** "We can sponsor visas to Germany; for any other country, ...": nothing for a job in the United States. */
const SPONSORS_ELSEWHERE = /^[^.\n]{0,40}?(?:\bfor\s+\w+\s+only\b|\bany\s+other\s+country\b)/i;
/** The same sentence, for a job in the United States, when it asks for the right to work everywhere else. */
const RIGHT_TO_WORK_HERE = /\bsponsor\s+visas\s+(?:to|for|in)\s+(?!the\s+(?:us|united\s+states)\b)[^.\n]{0,30}?\bany\s+other\s+country\b[^.\n]{0,40}?\bright\s+to\s+work\b/i;
/** A sponsor line that the next words take back. */
const TAKEN_BACK = /^\W*(?:is\s+)?(?:not|no|un)\w*\b/i;
/** A refusal for other lines of work only: "unable to sponsor a visa for roles outside of engineering and product". */
const REFUSED_ELSEWHERE = /^[^.\n]{0,60}?\bfor\s+(?:any\s+)?(?:(?:roles?|positions?|jobs?)\s+outside\s+(?:of\s+)?|non[- ])(?:engineering|product|tech)/i;
/** Sponsorship left open: nothing promised, nothing refused, so the words are quoted and the job stays "Not stated". */
const LEFT_OPEN: RegExp[] = [
  /\bsponsorship\b[^.\n]{0,60}?(?:\bnot\s+guaranteed\b|\bcase[- ]by[- ]case\b)/i,
  /\bsponsorship\s+may\s+be\s+(?:available|considered|offered|possible)\b/i,
  /\bremote\s+roles\s+are\s+not\s+eligible\s+for\b[^.\n]{0,20}?\bsponsorship\b/i,
];
/** Said to be welcome or not needed, as against required. */
const OPTIONAL = /\bprefer(?:red|ably|ence)\b|\ba (?:strong |big |huge )?plus\b|\bbonus\b|\bnice[- ]to[- ]have\b|\bencouraged\b|\bdesir(?:ed|able)\b|\bnot (?:be )?(?:required|necessary|needed)\b|\bno (?:\w+ )?(?:security )?clearance\b/i;
const NEEDED = /(?<!\bnot (?:be )?)\brequired\b|\brequires\b|\bmust\b|\bminimum\b/i;
/** A higher level said to be welcome on top of the one asked for: "Active Secret clearance (Top Secret preferred)". */
const HIGHER_LEVEL = /\([^()]*\b(?:secret|ts\/sci|sci|polygraph)\b[^()]*\)|,\s*with\s+an?\s+(?:strong\s+)?preference\s+for\b.*/gi;

const NEGATION_BEFORE = /\b(?:not|no|unable|cannot|can't|won't|don't|doesn't|never|without)\b[^.]{0,25}$/i;

const EVERIFY = /\be-?verify\b/i;

const RANK: Record<VisaStatus, number> = {
  clearance_required: 4,
  citizenship_required: 3,
  no_sponsorship: 2,
  sponsors: 1,
  unknown: 0,
};

/** Whether the bullets around a match sit under a heading such as "Preferred:" or "Nice to have". */
function underPreferred(text: string, index: number): boolean {
  const lines = text.slice(Math.max(0, index - 3000), index).split("\n").slice(0, -1);
  for (const line of lines.reverse()) {
    const heading = line.trim();
    if (!heading || /^[-•*–—]/.test(heading)) continue;
    return heading.length <= 60 && !/[.!?]$/.test(heading) && PREFERRED_HEADING.test(heading);
  }
  return false;
}

/** A clearance or citizenship line that is only welcome, or says none is needed. */
function optional(text: string, m: RegExpExecArray): boolean {
  const said = sentenceAt(text, m.index, m[0].length);
  if (/\bno (?:\w+ )?(?:security )?clearance\b/i.test(said)) return true;
  if (NEEDED.test(said)) return false;
  // "Ability to obtain a Public Trust; an active Secret is a plus": only the part with the match counts.
  const part = said.split(";").find((p) => p.includes(m[0].replace(/\s+/g, " ").trim())) ?? said;
  return OPTIONAL.test(part.replace(HIGHER_LEVEL, "")) || underPreferred(text, m.index);
}

function negated(text: string, m: RegExpExecArray): boolean {
  return NEGATION_BEFORE.test(text.slice(Math.max(0, m.index - 30), m.index)) || TAKEN_BACK.test(text.slice(m.index + m[0].length, m.index + m[0].length + 30));
}

const elsewhere = (text: string, m: RegExpExecArray): boolean => SPONSORS_ELSEWHERE.test(text.slice(m.index + m[0].length, m.index + m[0].length + 90));

function quoteAt(text: string, m: RegExpExecArray, radius = 60): string {
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

/**
 * The text the rules read: straight apostrophes, and "U.S." without the dots that would end a sentence.
 * Every character keeps its place, so quotes come from the posting's own text.
 */
const readable = (text: string): string => text.replace(/[’‘]/g, "'").replace(/\bU\.S\.(?:A\.)?/gi, (m) => "US".padEnd(m.length));

/** The first match of any pattern that `skip` does not rule out, quoted. */
function firstHit(original: string, text: string, patterns: RegExp[], skip?: (text: string, m: RegExpExecArray) => boolean): string | undefined {
  for (const re of patterns) {
    for (const m of text.matchAll(new RegExp(re.source, `${re.flags}g`))) if (!skip?.(text, m)) return quoteAt(original, m);
  }
  return undefined;
}

/** Words the rules of each kind need; a posting without them skips those rules, which makes reading thousands quicker. */
const CLEARANCE_WORDS = /clearance|ts\/sci|\bactive\s+ts\b|public\s+trust|secret\s+eligibility/i;
const SPONSOR_WORDS = /sponsor|visa|immigration|h-?1-?b|authori[sz]|\bright\s+to\s+work\b|\bwork\s+permit|\b(?:opt|cpt)\b|\bf-?1\b/i;
const CITIZENSHIP_WORDS = /citizen|\b(?:u\.?s\.?|states)\s+person|green card|permanent resident/i;

/** `country` is where the job is, when known: an offer to sponsor for one country abroad counts only there. */
export function detectVisa(text: string, country: Country = "unknown"): VisaSignal {
  const evidence: string[] = [];
  const read = readable(text);
  let status: VisaStatus = "unknown";
  const consider = (s: VisaStatus, hit: string | undefined) => {
    if (!hit) return;
    evidence.push(hit);
    if (RANK[s] > RANK[status]) status = s;
  };
  if (CLEARANCE_WORDS.test(read)) consider("clearance_required", firstHit(text, read, CLEARANCE, optional));
  if (CITIZENSHIP_WORDS.test(read)) consider("citizenship_required", firstHit(text, read, CITIZENSHIP, optional));
  const everify = EVERIFY.test(text);
  if (!SPONSOR_WORDS.test(read)) return { status, evidence, everify };
  consider("no_sponsorship", firstHit(text, read, country === "US" ? [...NO_SPONSORSHIP, RIGHT_TO_WORK_HERE] : NO_SPONSORSHIP, (t, m) => REFUSED_ELSEWHERE.test(t.slice(m.index + m[0].length))));
  // Read before the offers, since a heading "Visa sponsorship" above such a sentence reads like one.
  const open = status === "unknown" ? firstHit(text, read, LEFT_OPEN) : undefined;
  consider("unknown", open);
  if (status === "unknown" && !open) consider("sponsors", firstHit(text, read, SPONSORS, (t, m) => negated(t, m) || (country !== "other" && elsewhere(t, m))));
  return { status, evidence, everify };
}

/** "Applicant must be a (i) U.S. citizen or national, (ii) ..., or be eligible to obtain the required authorizations". */
const EXPORT_LIST = /\bapplicants?\s+must\s+(?:either\s+)?be\s+(?:an?\s+)?\(\w+\)\s+(?:an?\s+)?(?:us|united\s+states)\s+(?:citizen|person)[^\n]*/i;

/** Whole sentences that make the job or the offer depend on export rules, without listing who may do the work. */
const EXPORT_MAYBE = new RegExp(
  String.raw`[^.\n]*(?:${[
    String.raw`\brequires\s+access\s+to\b[^.\n]{0,60}\bsubject\s+to\s+us\s+export\b`,
    String.raw`\bwhether\s+to\s+apply\s+for\s+an?\s+(?:us\s+government|export)\s+licen[sc]e\b`,
    String.raw`\bwithout\s+sponsorship\s+for\s+an\s+export\s+licen[sc]e\b`,
    String.raw`\beligible\s+for\s+any\s+required\s+authorizations\s+from\s+the\s+us\s+government\b`,
    String.raw`\bauthorized\s+to\s+receive\b[^.\n]{0,80}\bunder\s+us\s+export\b`,
    String.raw`\bexport\s+control\s+laws\b[^.\n]{0,80}\blegal\s+status\s+requirements\b`,
    String.raw`\beligible\s+to\s+access\s+us\s+export-controlled\b`,
  ].join("|")})[^.\n]*\.?`,
  "i",
);

export interface ExportRule {
  /** The posting's own words. */
  quote: string;
  /** Whether it lists who may do the work, which leaves out anyone on a visa. */
  lists: boolean;
}

/** The export-control sentence that can leave a visa holder needing a government licence. */
export function exportRule(text: string): ExportRule | undefined {
  if (!/export|authorizations/i.test(text)) return undefined;
  const read = readable(text);
  const list = EXPORT_LIST.exec(read);
  const m = list ?? EXPORT_MAYBE.exec(read);
  if (!m) return undefined;
  const said = text.slice(m.index, m.index + m[0].length).replace(/^[\s•*–—-]+/, "").trim();
  const most = list ? 150 : 280;
  return { quote: said.length > most ? `${said.slice(0, most).replace(/\s+\S*$/, "")}…` : said, lists: !!list };
}

export const VISA_LABELS: Record<VisaStatus, string> = {
  clearance_required: "Clearance required",
  citizenship_required: "Citizenship required",
  no_sponsorship: "No sponsorship",
  sponsors: "Sponsors visas",
  unknown: "Not stated",
};
