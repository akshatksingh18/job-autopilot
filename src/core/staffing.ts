// Whether a posting is a staffing agency filling a job at another company, read from its own words,
// precision first: a normal employer that merely has clients or works with recruiters never counts.

import type { JobRecord } from "./types.ts";
import { sentenceAt } from "./text.ts";

const OUR_CLIENT = "(?:one of )?(?:our|my) (?:[\\w&-]+,? ){0,3}?client";
const PATTERNS = [
  // "Our client, a Series B startup, is looking for ..."
  new RegExp(`\\b${OUR_CLIENT}(?:,[^.\\n]{1,80},| in [^.\\n]{1,40}?| \\([^)\\n]{1,60}\\))? (?:is|are|has|have|seeks|needs|requires)\\b[^.\\n]{0,40}?\\b(?:looking (?:for|to)|seeking|hiring|searching|seeks|in need of|(?:an? )?(?:immediate |urgent |new )?(?:opening|need|vacancy|requirement) for)\\b`, "i"),
  new RegExp(`\\b${OUR_CLIENT} (?:seeks|needs) (?:an?|to)\\b`, "i"),
  // "We are hiring a data engineer for our client", "on behalf of our client"
  new RegExp(`\\b(?:hiring|recruiting|searching|looking|seeking)\\b[^.\\n]{0,80}?\\b(?:for|on behalf of) ${OUR_CLIENT}\\b(?!['’]s? )`, "i"),
  new RegExp(`\\bon behalf of ${OUR_CLIENT}\\b`, "i"),
  new RegExp(`\\b(?:position|role|job|contract|opportunity|opening) (?:is )?(?:with|for|at) ${OUR_CLIENT}\\b(?!s)`, "i"),
  /\bon the (?:end )?client['’]s payroll\b/i,
  // How agencies describe the paperwork: "W2 only", "No C2C".
  /\b(?:no|not accept(?:ing)?|without) (?:c2c|corp[- ]?(?:to|2)[- ]?corp)\b/i,
  /\bw-?2 (?:only|contract|candidates only)\b/i,
  /\bwe are (?:an?|the) (?:[\w&'’-]+,? ){0,6}?(?:staffing|recruit(?:ing|ment)) (?:firm|agency|company)\b/i,
];
const AGENCY_NAME = /\b(?:staffing|recruit(?:ing|ment|ers?))\b/i;

export interface AgencySign {
  /** The posting's words, or the company name when that alone says it. */
  quote: string;
}

export function staffingSign(job: Pick<JobRecord, "company" | "description">): AgencySign | undefined {
  // Most postings have none of these words, and the patterns are slow on long text.
  for (const re of /client|c2c|corp|w-?2|staffing|recruit/i.test(job.description) ? PATTERNS : []) {
    const m = re.exec(job.description);
    if (m) return { quote: sentenceAt(job.description, m.index, m[0].length) };
  }
  return AGENCY_NAME.test(job.company) ? { quote: job.company } : undefined;
}
