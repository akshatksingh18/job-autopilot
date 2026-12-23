// Who the person would report to and how big the team is, in the posting's words. Computed from the
// stored text, never saved, and no effect on the score.

import { sentenceAt } from "./text.ts";

export interface ReportsTo {
  who: string;
  quote: string;
}

export interface TeamSize {
  size: string;
  /** The person would run this team, not join it. */
  lead: boolean;
  quote: string;
}

const REPORTS = /\breport(?:s|ing)?\s+(?:directly\s+)?(?:in)?to\s+(?:the|our|a|an)\s+/gi;
/** The words that end the name of a role. */
const ENDS = /\s*(?:[,;:.!?()\n–—]|\s-\s|\b(?:and|while|who|which|that|with|you|this|as|on|in the|based|until|within|where|to|at|under|is|will|for the|in an?|located|if)\b)/i;
const ROLE = /\b(?:manager|director|head|lead|leader|vp|vice president|svp|evp|chief|c[etfopmris]o|president|founders?|co-?founders?|partner|controller|principal|engineer|supervisor|officer|counsel|architect|scientist)\b/i;
/** Others report to the person, or reports are a thing they write. */
const NOT_YOU = /\b(?:direct reports?|teams? (?:that )?report|who report|will be responsible for)\b/i;

export function findReportsTo(description: string): ReportsTo | undefined {
  for (const m of description.matchAll(REPORTS)) {
    const from = m.index + m[0].length;
    const rest = description.slice(from, from + 110).replace(/&amp;/g, "&").replace(/ /g, " ");
    // "VP, People" and "Director of Engineering, Data & ML Platform" carry a comma of their own.
    const title = /^(?:s?e?vp|vice president|head|director|manager|senior manager|senior director|regional director), [A-Z][\w& /-]*/i.exec(rest)?.[0];
    const stop = ENDS.exec(rest);
    const who = (title?.replace(/ based\b.*/, "") ?? rest.slice(0, stop?.index ?? 60)).replace(/\s+/g, " ").trim();
    const quote = sentenceAt(description, m.index, m[0].length + who.length);
    if (who.length < 3 || who.length > 70 || !ROLE.test(who) || NOT_YOU.test(quote)) continue;
    return { who: who[0]!.toUpperCase() + who.slice(1), quote };
  }
  return undefined;
}

const NUM = "(?:\\d{1,3}(?:\\s?(?:[–-]|to)\\s?\\d{1,3})?\\+?|two|three|four|five|six|seven|eight|nine|ten|twelve)";
const TEAM = new RegExp(`\\b(?:(?:team|group) of (?:about |around |roughly |~\\s?)?(${NUM})(?![\\d,.]*\\d|[+]?\\s?(?:years|countries|%))|(?<![\\d,.])(${NUM})[- ](?:person|people|engineer|strong) (?:[\\w-]+ ){0,2}(?:team|group)\\b)`, "gi");
const LEADS = /\b(?:lead|leads|leading|manage|manages|managing|grow|hire|build|oversee|inherit|coach|develop|run|running|stand up|scale|mentor)\b/i;
/** What they ask of your past, or a count of a customer's team. */
const PAST = /\b(?:experience|experienced|proven|track record|background|you have|you['’]ve|previously|customers?|clients?|years?|minimum|equivalent|what was possible)\b/i;
/** More people than this is the company, not the team. */
const MOST_IN_TEAM = 45;

export function findTeamSize(description: string): TeamSize | undefined {
  for (const m of description.matchAll(TEAM)) {
    const quote = sentenceAt(description, m.index, m[0].length);
    if (PAST.test(quote) || Number.parseInt(m[1] ?? m[2]!) > MOST_IN_TEAM) continue;
    const before = description.slice(Math.max(0, m.index - 60), m.index).split(/[.\n]/).at(-1)!;
    return { size: (m[1] ?? m[2]!).replace(/\s?(?:-|to)\s?/, "–"), lead: LEADS.test(before), quote };
  }
  return undefined;
}
