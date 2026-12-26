// Closing out after accepting an offer: which other applications are still live, and a short note
// to withdraw from each. Pure and deterministic; nothing is sent.

import type { AppHistory } from "./insights.ts";
import type { Stage } from "./types.ts";
import { letterDay } from "./day.ts";
import { firstName } from "./recruiter.ts";

/** How long after an acceptance the list is still shown. */
export const CLOSEOUT_DAYS = 90;
/** Timeline note written when an application is withdrawn from the list. */
export const WITHDRAWN_NOTE = "Withdrawn after accepting another offer";

/** Stages where the employer still thinks you are a candidate, the most pressing first. */
const LIVE: Stage[] = ["offer", "interviewing", "screening", "applied"];

export interface Closeout {
  /** The application that was accepted. */
  accepted: AppHistory;
  acceptedAt: string;
  /** Other applications sent before the acceptance and still live. */
  others: AppHistory[];
}

/** When the application entered the stage it is in now; notes added at that stage do not move it. */
function enteredStage(h: AppHistory): string {
  let at = h.updatedAt;
  for (let i = h.events.length - 1; i >= 0 && h.events[i]!.stage === h.stage; i--) at = h.events[i]!.at;
  return at;
}

/**
 * The applications to withdraw after the latest acceptance. Undefined when nothing was accepted
 * recently or nothing else is live. Applications sent after the acceptance belong to a later
 * search and are left alone.
 */
export function closeout(histories: AppHistory[], now = Date.now()): Closeout | undefined {
  const latest = histories
    .filter((h) => h.stage === "accepted")
    .map((h) => ({ accepted: h, acceptedAt: enteredStage(h) }))
    .sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt))[0];
  if (!latest || now - Date.parse(latest.acceptedAt) > CLOSEOUT_DAYS * 86_400_000) return undefined;
  const cutoff = Date.parse(latest.acceptedAt);
  const others = histories
    .filter((h) => LIVE.includes(h.stage) && Date.parse(h.appliedAt ?? h.events[0]?.at ?? h.updatedAt) <= cutoff)
    .sort((a, b) => LIVE.indexOf(a.stage) - LIVE.indexOf(b.stage) || a.company.localeCompare(b.company) || a.jobId - b.jobId);
  return others.length ? { ...latest, others } : undefined;
}

/** A short note to copy into an email. It never names the employer you accepted. */
export function withdrawalDraft(
  h: Pick<AppHistory, "stage" | "title" | "company" | "appliedAt" | "contactName">,
  senderName?: string,
): string {
  const role = `the ${h.title} role at ${h.company}`;
  const on = h.appliedAt ? ` on ${letterDay(h.appliedAt)}` : "";
  const subject = h.stage === "offer" ? `Offer for ${h.title}` : `Withdrawing my application: ${h.title}`;
  const body =
    h.stage === "offer"
      ? `Thank you for offering me ${role}. After careful thought I have accepted another position, so I'm declining the offer. I appreciate the time you and the team spent with me.`
      : h.stage === "applied"
        ? `I applied for ${role}${on}. I have since accepted another position, so please withdraw my application.`
        : `Thank you for the time you have spent with me on ${role}. I have accepted another position, so I'm withdrawing from the process.`;
  return [`Subject: ${subject}`, "", h.contactName ? `Hello ${firstName(h.contactName)},` : "Hello,", "", body, "", "I wish you well, and I hope our paths cross again.", "", "Thank you,", senderName?.trim() || ""].join("\n").trimEnd();
}
