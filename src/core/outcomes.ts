// How applications end: the reason behind a rejection (chosen, or read from the message's own
// words) and where in the process applications stop. Pure functions; nothing is sent anywhere.

import { IMPORT_UNDATED_NOTE } from "./applications.ts";
import { wasApplied, type AppHistory } from "./insights.ts";

export const REJECTION_REASONS = {
  none: "No reason given",
  others: "Went with other candidates",
  experience: "Experience or level",
  skills: "Skills or qualifications",
  sponsorship: "Work authorisation",
  closed: "Role filled or cancelled",
  location: "Location",
  pay: "Pay",
  other: "Something else",
} as const;
export type RejectionReason = keyof typeof REJECTION_REASONS;

export const isRejectionReason = (v: string): v is RejectionReason => Object.hasOwn(REJECTION_REASONS, v);

export interface Rejection {
  reason: RejectionReason;
  /** The sentence of the message that gave the reason; empty when it was chosen without one. */
  quote: string;
}

// Precision first, most specific first: the stock "other candidates" line comes last.
const RULES: [RejectionReason, RegExp][] = [
  ["sponsorship", /\b(?:unable|not able|cannot|can't|can’t|do not|don't|don’t|will not|won't|won’t|not (?:in a position|currently able)) (?:to )?(?:\w+ ){0,3}sponsor/i],
  ["closed", /\b(?:position|role|requisition|opening|job)\b[^.!?]{0,60}\b(?:(?:has|have) (?:now )?(?:been )?(?:filled|closed|cancell?ed|put on hold|paused)|is no longer (?:open|available))|\bdecided not to (?:fill|hire for)\b|\b(?:decision|decided) to (?:close|cancel) (?:this|the|our)\b|\bpaused hiring\b/i],
  ["experience", /\b(?:looking|searching) for (?:someone|a candidate|candidates) with (?:more|deeper|additional)\b|\b(?:requires?|need(?:s|ed)?) (?:more|additional) (?:\w+ ){0,3}experience\b|\bmore senior (?:candidate|profile|applicant)/i],
  ["skills", /\b(?:do(?:es)? not|don't|don’t|doesn't|doesn’t) (?:meet|have) (?:the |all (?:of )?the )?(?:minimum |basic |required )+(?:qualifications|requirements|skills)\b/i],
  ["location", /\b(?:unable|not able|cannot) (?:to )?(?:offer|support|accommodate|consider) (?:\w+ ){0,2}(?:relocation|remote)\b/i],
  ["pay", /\b(?:salary|compensation|pay) expectations?\b[^.!?]{0,60}\b(?:above|exceed|outside|higher|not (?:align|match))/i],
  ["others", /\b(?:other|another|internal) (?:candidates?|applicants?)\b|\b(?:forward|ahead|proceed|proceeding|continue|continuing|go|going|went) with (?:an? )?(?:\w+ ){0,2}(?:candidates?|applicants?)\b|\bnot (?:to )?(?:be )?(?:move|moving|proceed|proceeding|progress|progressing)(?: (?:forward|further))?\b|\bpursue other\b/i],
];

/** Reads the reason from a rejection message, keeping only the sentence that says it. */
export function readRejection(message: string): Rejection {
  const sentences = message
    .slice(0, 20_000)
    .split(/(?<=[.!?])\s+|\n\s*\n/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  for (const [reason, re] of RULES) {
    const hit = sentences.find((x) => re.test(x));
    if (hit) return { reason, quote: hit.slice(0, 300) };
  }
  return { reason: "none", quote: "" };
}

export const END_STAGES = { applied: "Before any screen", screening: "After a screen", interviewing: "After interviews" } as const;
export type EndStage = keyof typeof END_STAGES;

/** The furthest round an application reached before it ended. */
export function reachedBeforeEnd(h: Pick<AppHistory, "stage" | "events">): EndStage {
  const seen = new Set([h.stage as string, ...h.events.map((e) => e.stage)]);
  if (seen.has("interviewing") || seen.has("offer") || seen.has("accepted")) return "interviewing";
  return seen.has("screening") ? "screening" : "applied";
}

/** Whole days from applying to the rejection; null when either date is not really known. */
export function daysToRejection(h: Pick<AppHistory, "appliedAt" | "events">): number | null {
  const applied = h.appliedAt ?? h.events.find((e) => e.stage === "applied")?.at;
  const end = h.events.findLast((e) => e.stage === "rejected");
  if (!applied || !end || end.note === IMPORT_UNDATED_NOTE) return null;
  const days = (Date.parse(end.at) - Date.parse(applied)) / 86_400_000;
  return days >= 0 ? Math.floor(days) : null;
}

/** A rejection this soon after applying, with no screen, was most likely an automatic filter. */
export const QUICK_DAYS = 2;
/** Fewer rejections than this say nothing about a pattern. */
const PATTERN_MIN = 5;

export interface Endings {
  rejected: number;
  /** Rejected within QUICK_DAYS of applying, before any screen. */
  quick: number;
  byStage: { stage: EndStage; label: string; rejected: number; ghosted: number; withdrawn: number }[];
  byReason: { reason: RejectionReason; label: string; count: number; beforeScreen: number }[];
  /** Rejections with no reason recorded yet. */
  unrecorded: { jobId: number; title: string; company: string }[];
  notes: string[];
}

export function endings(all: AppHistory[], reasons: ReadonlyMap<number, Rejection>): Endings {
  const ended = all.filter((h) => wasApplied(h) && (h.stage === "rejected" || h.stage === "ghosted" || h.stage === "withdrawn"));
  const byStage = (Object.keys(END_STAGES) as EndStage[]).map((stage) => {
    const at = ended.filter((h) => reachedBeforeEnd(h) === stage);
    const count = (s: string) => at.filter((h) => h.stage === s).length;
    return { stage, label: END_STAGES[stage], rejected: count("rejected"), ghosted: count("ghosted"), withdrawn: count("withdrawn") };
  });

  const rejected = ended.filter((h) => h.stage === "rejected");
  const reasonMap = new Map<RejectionReason, { count: number; beforeScreen: number }>();
  for (const h of rejected) {
    const r = reasons.get(h.jobId);
    if (!r) continue;
    const row = reasonMap.get(r.reason) ?? { count: 0, beforeScreen: 0 };
    row.count++;
    if (reachedBeforeEnd(h) === "applied") row.beforeScreen++;
    reasonMap.set(r.reason, row);
  }
  const byReason = [...reasonMap]
    .map(([reason, row]) => ({ reason, label: REJECTION_REASONS[reason], ...row }))
    .sort((a, b) => b.count - a.count);

  const beforeScreen = rejected.filter((h) => reachedBeforeEnd(h) === "applied");
  const quick = beforeScreen.filter((h) => {
    const d = daysToRejection(h);
    return d !== null && d <= QUICK_DAYS;
  }).length;

  const notes: string[] = [];
  if (rejected.length >= PATTERN_MIN) {
    if (beforeScreen.length / rejected.length >= 0.7) {
      notes.push(`${beforeScreen.length} of ${rejected.length} rejections came before any screen, so the resume and the application's screening questions are the place to look.`);
    } else if (beforeScreen.length / rejected.length <= 0.3) {
      notes.push(`Most rejections came after a screen or interview, so preparation for the rounds matters more than the resume.`);
    }
    if (quick >= 3) notes.push(`${quick} were turned down within ${QUICK_DAYS} days of applying, which usually means an automatic filter: check the years, degree and work-authorisation questions before applying.`);
  }
  const sponsorship = reasonMap.get("sponsorship")?.count ?? 0;
  if (sponsorship >= 2) notes.push(`${sponsorship} rejections cited work authorisation. A saved search with "sponsorship evidence" on keeps to employers that show they sponsor.`);

  return {
    rejected: rejected.length,
    quick,
    byStage,
    byReason,
    unrecorded: rejected.filter((h) => !reasons.has(h.jobId)).map((h) => ({ jobId: h.jobId, title: h.title, company: h.company })),
    notes,
  };
}
