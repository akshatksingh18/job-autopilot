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

const dayCount = (from: string, now: number) => Math.floor((now - Date.parse(from)) / 86_400_000);

/** Other applications at the employer, newest activity first, with deterministic cautions. */
export function companyHistory(rows: CompanyApplication[], now = Date.now(), roles = "other roles"): CompanyHistory {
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
  return { rows: sorted, notes };
}
