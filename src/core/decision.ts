// An offer with a decision date while other processes are still running: what is under way, how
// long to ask for, and short notes for both sides. Pure and deterministic; nothing is sent.

import { closeout } from "./closeout.ts";
import { addDays, dayText, letterDay } from "./day.ts";
import type { AppHistory } from "./insights.ts";
import { isOver, localStamp, type UpcomingInterview } from "./interviews.ts";
import { daysUntil, type OfferRow } from "./offers.ts";
import { firstName } from "./recruiter.ts";
import { atEnd } from "./text.ts";

/** Timeline notes, each ending with the deadline they were about, so a new date asks again. */
export const TOLD_NOTE = "Told them your offer decision date";
export const ASKED_NOTE = "Asked for more time on the offer";

export const toldNote = (deadline: string) => `${TOLD_NOTE} (${deadline})`;
export const askedNote = (deadline: string, until: string) => `${ASKED_NOTE}, until ${until} (${deadline})`;

/** Time to ask for when no booked round says otherwise. */
export const EXTRA_DAYS = 7;
/** Time after the last booked round for that employer to answer. */
export const AFTER_ROUND_DAYS = 5;

export interface OpenOffer {
  offer: OfferRow;
  days: number;
  /** The date to ask for. */
  until: string;
  /** Why that date, in one line. */
  reason: string;
  /** Set once the request for this deadline is on the timeline. */
  askedAt: string | undefined;
}

export interface Racing {
  history: AppHistory;
  /** The next round still ahead, if one is booked. */
  next: UpcomingInterview | undefined;
  /** A booked round falls after the decision date. */
  late: boolean;
  /** Set once they were told about this deadline. */
  toldAt: string | undefined;
}

export interface Decision {
  /** The nearest decision date among the open offers. */
  deadline: string;
  days: number;
  offers: OpenOffer[];
  /** Other applications at screening or interviewing, those with rounds booked first. */
  others: Racing[];
  /** Applications sent and not yet answered; unlikely to finish in time. */
  unanswered: number;
}

/** Saturday and Sunday move to the following Monday. */
function weekday(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 6 ? addDays(date, 2) : day === 0 ? addDays(date, 1) : date;
}

const noteAt = (h: AppHistory | undefined, prefix: string, deadline: string) =>
  h?.events.find((e) => e.note?.startsWith(prefix) && e.note.endsWith(`(${deadline})`))?.at;

/**
 * Open offers with a decision date from today on, and what else is still running. Undefined when
 * there is none, or once an offer has been accepted (closing out takes over).
 */
export function decision(offers: OfferRow[], histories: AppHistory[], interviews: UpcomingInterview[], today: string, now = Date.now()): Decision | undefined {
  const open = offers
    .filter((o) => o.stage === "offer" && o.deadline !== null && daysUntil(o.deadline, today) >= 0)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!) || a.jobId - b.jobId);
  if (!open.length || closeout(histories, now)) return undefined;
  const deadline = open[0]!.deadline!;
  const byJob = new Map(histories.map((h) => [h.jobId, h]));
  const clock = localStamp(new Date(now));
  const ahead = interviews
    .filter((i) => !i.outcome && !isOver(i, clock))
    .sort((a, b) => a.at.localeCompare(b.at));

  const others = histories
    .filter((h) => h.stage === "screening" || h.stage === "interviewing")
    .map((h) => {
      const rounds = ahead.filter((i) => i.jobId === h.jobId);
      return { history: h, next: rounds[0], late: rounds.some((i) => i.at.slice(0, 10) > deadline), toldAt: noteAt(h, TOLD_NOTE, deadline) };
    })
    .sort(
      (a, b) =>
        (a.next?.at ?? "9").localeCompare(b.next?.at ?? "9") ||
        Number(b.history.stage === "interviewing") - Number(a.history.stage === "interviewing") ||
        a.history.company.localeCompare(b.history.company),
    );

  const withRounds = new Set(others.map((r) => r.history.jobId));
  const rounds = ahead.filter((i) => withRounds.has(i.jobId));
  const last = rounds.at(-1);

  return {
    deadline,
    days: daysUntil(deadline, today),
    offers: open.map((offer) => {
      const own = offer.deadline!;
      const afterRound = last && addDays(last.at.slice(0, 10), AFTER_ROUND_DAYS);
      const useRound = afterRound !== undefined && afterRound > own;
      return {
        offer,
        days: daysUntil(own, today),
        until: weekday(useRound ? afterRound : addDays(own, EXTRA_DAYS)),
        reason: useRound
          ? `${AFTER_ROUND_DAYS} days after your last booked round (${last!.company}, ${dayText(last!.at.slice(0, 10))})`
          : "a week more than you have now",
        askedAt: noteAt(byJob.get(offer.jobId), ASKED_NOTE, own),
      };
    }),
    others,
    unanswered: histories.filter((h) => h.stage === "applied").length,
  };
}

const note = (subject: string, contactName: string | null | undefined, body: string[], senderName?: string) =>
  [`Subject: ${subject}`, "", contactName ? `Hello ${firstName(contactName)},` : "Hello,", "", ...body.flatMap((p) => [p, ""]), "Thank you,", senderName?.trim() || ""]
    .join("\n")
    .trimEnd();

/** To the company that made the offer. It does not mention other processes. */
export function extensionDraft(o: Pick<OfferRow, "title" | "company" | "deadline">, until: string, contactName?: string | null, senderName?: string): string {
  return note(
    `Decision date for the ${o.title} offer`,
    contactName,
    [
      `Thank you again for offering me the ${o.title} role at ${atEnd(o.company)}. I'm glad to have it, and I want to give it the consideration it deserves.`,
      `Would it be possible to have until ${letterDay(until)} to give you my answer? I currently have until ${letterDay(o.deadline ?? until)}. If that date cannot move, please tell me and I will answer by it.`,
    ],
    senderName,
  );
}

/** To an employer still deciding. It names neither the company that made the offer nor its figures. */
export function speedUpDraft(h: Pick<AppHistory, "title" | "company" | "contactName">, deadline: string, senderName?: string): string {
  return note(
    `Timing for the ${h.title} role`,
    h.contactName,
    [
      `I want to keep you informed: I have received another offer and have been asked to answer by ${letterDay(deadline)}.`,
      `I'm still very interested in the ${h.title} role at ${atEnd(h.company)}. Is it possible to reach a decision, or for me to hear about the next steps, before then? I understand if the timing does not allow it.`,
    ],
    senderName,
  );
}
