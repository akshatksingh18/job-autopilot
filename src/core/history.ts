import type { Rejection, RejectionReason } from "./outcomes.ts";
import type { Stage } from "./types.ts";

/** One other application at the same employer, as the store reads it. */
export interface CompanyApplication {
  jobId: number;
  title: string;
  stage: Stage;
  appliedAt: string | null;
  /** When the job was last moved to Rejected, if it was. */
  rejectedAt: string | null;
  closed: boolean;
  /** Why it was rejected, when recorded. */
  rejection?: Rejection | undefined;
}

export interface CompanyHistory {
  rows: CompanyApplication[];
  /** Plain-language cautions worth reading before applying here. */
  notes: string[];
}

/** Applications to more than one role within this many days suggest picking the best fit. */
export const FOCUS_DAYS = 30;
/** A rejection this recent may come with a reapply waiting period. */
export const REJECTION_DAYS = 90;
/** How long a rejection's reason still says something. Sponsorship is a policy, so it does not age. */
export const REASON_DAYS = 365;

/** What to check on a new application, for the reasons that carry over to another role. */
const REASON_ADVICE: Partial<Record<RejectionReason, [cited: string, check: string]>> = {
  sponsorship: ["work authorisation", "Make sure this role sponsors before spending time on it."],
  experience: ["experience or level", "Compare the level and years this one asks for."],
  skills: ["skills or qualifications", "Check this one's must-haves against your resume."],
  location: ["location", "Check where this one can be done."],
  pay: ["pay", "Check this one's range against what you would ask."],
};

const dayCount = (from: string, now: number) => Math.floor((now - Date.parse(from)) / 86_400_000);

/** Other applications at the employer, newest activity first, with deterministic cautions. */
export function companyHistory(rows: CompanyApplication[], now = Date.now(), roles = "other roles", refused: readonly string[] = []): CompanyHistory {
  const sorted = [...rows].sort((a, b) => (b.appliedAt ?? "").localeCompare(a.appliedAt ?? "") || a.jobId - b.jobId);
  const notes: string[] = [];
  const recent = sorted.filter((r) => r.appliedAt && dayCount(r.appliedAt, now) <= FOCUS_DAYS && r.stage !== "withdrawn");
  if (recent.length >= 2) {
    notes.push(`You applied to ${recent.length} ${roles} here in the last ${FOCUS_DAYS} days. Recruiters often see several applications as a lack of focus, so apply to another only if it is a clearly better fit.`);
  }
  const rejected = sorted
    .filter((r) => r.stage === "rejected" && r.rejectedAt && dayCount(r.rejectedAt, now) <= REJECTION_DAYS)
    .sort((a, b) => (b.rejectedAt ?? "").localeCompare(a.rejectedAt ?? ""))[0];
  if (rejected?.rejectedAt) {
    notes.push(`You were rejected for "${rejected.title}" ${dayCount(rejected.rejectedAt, now)} days ago. Some employers ask candidates to wait before reapplying, so check their policy first.`);
  }
  if (refused[0] !== undefined) {
    notes.push(`You were told they do not sponsor "${refused[0]}". Confirm this role is different before spending time on it.`);
  }
  // The latest rejection for each reason.
  const cited = new Set<RejectionReason>();
  const byDate = sorted.filter((r) => r.stage === "rejected" && r.rejection).sort((a, b) => (b.rejectedAt ?? "").localeCompare(a.rejectedAt ?? ""));
  for (const r of byDate) {
    const { reason, quote } = r.rejection!;
    const advice = REASON_ADVICE[reason];
    const old = !r.rejectedAt || dayCount(r.rejectedAt, now) > REASON_DAYS;
    if (!advice || cited.has(reason) || (old && reason !== "sponsorship")) continue;
    cited.add(reason);
    notes.push(`Your rejection for "${r.title}" cited ${advice[0]}${quote ? `: “${quote}”` : "."} ${advice[1]}`);
  }
  return { rows: sorted, notes };
}
