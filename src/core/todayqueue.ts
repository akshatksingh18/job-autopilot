// Everything Today lists, as one queue: the most urgent thing first, and one entry per job.

import { canFollowUp, followUpDraft } from "./cadence.ts";
import { addDays, dayOf, dayText } from "./day.ts";
import type { Digest } from "./digest.ts";
import type { AppHistory } from "./insights.ts";
import { interviewWhen, type InterviewKind } from "./interviews.ts";
import { daysUntil } from "./offers.ts";
import type { JobRecord } from "./types.ts";

/** What pressing the "done" button does: record it on the application, or only take the entry off the list. */
export type DoneKind = "aside" | "followed-up" | "applied" | "no-response" | "all-no-response";

export interface TodayItem {
  /** Names the thing itself, so it returns only when something about it changed. */
  key: string;
  jobId?: number | undefined;
  /** Two or three words on why it is here. */
  tag: string;
  title: string;
  who: string;
  text: string;
  go: { label: string; href: string };
  /** A second thing worth doing for it. */
  also?: { label: string; href: string } | undefined;
  done: { label: string; kind: DoneKind };
  /** A message ready to copy. */
  draft?: string | undefined;
  /** A job not decided on yet, so the entry can show it and offer the choice. */
  look?: JobRecord | undefined;
  /** Lower comes first. */
  rank: number;
}

/** Entries set aside: the day they return, or "done". */
export type Aside = Record<string, string>;

/** New matches and saved jobs beyond these stay on Jobs and Applications, so the list can be finished in a day. */
const MOST_NEW = 5;
const MOST_TO_APPLY = 5;
/** More silent applications than this become one entry, closed together. */
const MOST_SILENT = 3;
const LATER_DAYS = 3;
const ASIDE_LIMIT = 500;

const ROUND: Record<InterviewKind, string> = {
  assessment: "online assessment",
  screen: "recruiter call",
  hiring_manager: "hiring manager round",
  technical: "technical round",
  onsite: "onsite round",
  final: "final round",
  other: "interview",
};

const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface QueueOptions {
  today: string;
  histories?: AppHistory[] | undefined;
  senderName?: string | undefined;
  /** Entries from outside the job list, such as messages waiting for an answer. */
  extra?: TodayItem[] | undefined;
}

export function todayQueue(d: Digest, o: QueueOptions): TodayItem[] {
  const out: TodayItem[] = [...(o.extra ?? [])];
  const seenIt = { label: "Done", kind: "aside" } as const;
  const undecided = { label: "Leave it in Jobs", kind: "aside" } as const;
  const histories = new Map((o.histories ?? []).map((h) => [h.jobId, h]));
  const draftFor = (jobId: number) => {
    const h = histories.get(jobId);
    return h && canFollowUp(h.stage) ? followUpDraft(h, o.senderName) : undefined;
  };

  for (const i of d.interviewsSoon) {
    const days = daysUntil(i.at.slice(0, 10), o.today);
    const what = capital(ROUND[i.kind]);
    out.push({
      key: `interview:${i.id}:${i.at}`,
      jobId: i.jobId,
      tag: `${i.kind === "assessment" ? "Due" : "Interview"} ${inDays(days)}`,
      title: i.title,
      who: i.company,
      text: `${what}${i.withWhom ? ` with ${i.withWhom}` : ""} ${i.kind === "assessment" ? "due" : "on"} ${interviewWhen(i.at)}.${d.overlapping.has(i.id) ? " It overlaps another one." : ""}`,
      go: { label: "Open prep", href: `/job/${i.jobId}#prep` },
      also: i.kind === "assessment" ? undefined : { label: "Practise questions", href: `/practice?job=${i.jobId}` },
      done: seenIt,
      rank: days <= 1 ? days * 5 : 30 + days,
    });
  }
  for (const i of d.awaitingOutcome)
    out.push({
      key: `outcome:${i.id}`,
      jobId: i.jobId,
      tag: "How did it go?",
      title: i.title,
      who: i.company,
      text: `Your ${ROUND[i.kind]} was ${i.kind === "assessment" ? "due" : "on"} ${interviewWhen(i.at)}. Record how it went while you remember${i.kind === "assessment" ? "" : ", and send a short thank-you note"}.`,
      go: { label: "Record it", href: `/job/${i.jobId}#interviews` },
      done: seenIt,
      rank: 8,
    });
  for (const f of d.offerDeadlines) {
    const days = daysUntil(f.deadline ?? o.today, o.today);
    out.push({
      key: `offer:${f.jobId}:${f.deadline}`,
      jobId: f.jobId,
      tag: "Offer to decide",
      title: f.title,
      who: f.company,
      text: `$${f.base.toLocaleString("en-US")} base. ${days < 0 ? `Your answer was due ${dayText(f.deadline!)}: record what you decided` : days === 0 ? "They expect your answer today" : `You have ${plural(days, "day")} to answer`}${d.racing ? `, and ${d.racing === 1 ? "another company is" : `${d.racing} other companies are`} still in progress` : ""}.`,
      go: { label: d.racing ? "Compare or ask for time" : "Look at the offer", href: d.racing ? "/pipeline#decide" : `/job/${f.jobId}#offer` },
      done: seenIt,
      rank: 9 + Math.max(0, days) * 3,
    });
  }
  if (d.closeout)
    out.push({
      key: `closeout:${d.closeout.accepted.jobId}:${d.closeout.others.length}`,
      tag: "You accepted an offer",
      title: `Withdraw from ${plural(d.closeout.others.length, "other application")}`,
      who: d.closeout.accepted.company,
      text: "The employers still waiting on you can move on, and the notes are written.",
      go: { label: "Open the notes", href: "/pipeline#closeout" },
      done: seenIt,
      rank: 20,
    });
  for (const s of d.newJob?.steps ?? [])
    if (s.days <= 7)
      out.push({
        key: `start:${d.newJob!.jobId}:${s.date}:${s.text.slice(0, 20)}`,
        tag: s.days < 0 ? "Before you start, late" : "Before you start",
        title: `Starting at ${d.newJob!.company}`,
        who: s.date,
        text: s.text,
        go: { label: "Open the offer", href: `/job/${d.newJob!.jobId}#offer` },
        done: seenIt,
        rank: 12 + Math.max(0, s.days),
      });
  for (const c of d.closing)
    out.push({
      key: `closing:${c.job.id}:${c.date}`,
      jobId: c.job.id,
      tag: `Closes ${inDays(c.days)}`,
      title: c.job.title,
      who: c.job.company,
      text: `You have not saved it yet, and the posting closes ${dayText(c.date)}.`,
      go: { label: "Look at it", href: `/job/${c.job.id}` },
      done: undecided,
      look: c.job,
      rank: 14 + c.days * 2,
    });
  d.toApply.slice(0, MOST_TO_APPLY).forEach((w, n) => {
    const soon = w.closesIn !== null && w.closesIn !== undefined && w.closesIn >= 0 && w.closesIn <= 7;
    out.push({
      key: `apply:${w.job.id}:${w.kind}`,
      jobId: w.job.id,
      tag: soon ? `Closes ${inDays(w.closesIn as number)}` : w.kind === "ask" ? "Ask for a referral" : w.kind === "finish" ? "Finish applying" : "Saved, not applied",
      title: w.job.title,
      who: w.job.company,
      text: `${w.days ? `Saved ${plural(w.days, "day")} ago.` : "Saved today."} ${w.advice}`,
      go: w.kind === "ask" ? { label: "Ask for a referral", href: `/job/${w.job.id}#people` } : { label: w.kind === "finish" ? "Finish applying" : "Apply", href: `/job/${w.job.id}#apply` },
      done: { label: "I applied", kind: "applied" },
      rank: soon ? 13 + (w.closesIn as number) * 2 : 28 + n,
    });
  });
  for (const c of d.changed)
    out.push({
      key: `changed:${c.jobId}:${c.signature}`,
      jobId: c.jobId,
      tag: "The posting changed",
      title: c.title,
      who: c.company,
      text: c.summary,
      go: { label: "See what changed", href: `/job/${c.jobId}#changed` },
      done: seenIt,
      rank: 34,
    });
  for (const f of d.followUpsDue)
    out.push({
      key: `follow:${f.jobId}:${f.date}`,
      jobId: f.jobId,
      tag: "Follow up",
      title: f.title,
      who: f.company,
      text: `You planned to check in ${f.date === o.today ? "today" : `on ${dayText(f.date)}`}.`,
      go: { label: "Open it", href: `/job/${f.jobId}` },
      done: canFollowUp(f.stage) ? { label: "I followed up", kind: "followed-up" } : seenIt,
      draft: draftFor(f.jobId),
      rank: 35,
    });
  for (const n of d.quiet)
    out.push({
      key: `quiet:${n.history.jobId}:${n.sent}`,
      jobId: n.history.jobId,
      tag: `Quiet for ${plural(n.quietDays, "day")}`,
      title: n.history.title,
      who: n.history.company,
      text: n.advice,
      go: { label: "Open it", href: `/job/${n.history.jobId}` },
      done: { label: "I followed up", kind: "followed-up" },
      draft: followUpDraft(n.history, o.senderName),
      rank: 38,
    });
  d.newMatches.slice(0, MOST_NEW).forEach((j, n) => {
    out.push({
      key: `new:${j.id}`,
      jobId: j.id,
      tag: "New job",
      title: j.title,
      who: j.company,
      text: d.newAlsoIn.has(j.id) ? `It is ${d.newAlsoIn.get(j.id)}.` : "",
      go: { label: "Look at it", href: `/job/${j.id}` },
      done: undecided,
      look: j,
      rank: 26 + n * 3,
    });
  });
  for (const j of d.closedTracked)
    out.push({
      key: `closed:${j.id}`,
      jobId: j.id,
      tag: "The posting closed",
      title: j.title,
      who: j.company,
      text: `It left its job board${j.closedAt ? ` on ${dayOf(j.closedAt)}` : ""}. Ask someone there whether it is filled, or let it go.`,
      go: { label: "Open it", href: `/job/${j.id}` },
      done: seenIt,
      rank: 50,
    });
  if (d.stale.length > MOST_SILENT)
    out.push({
      key: `stale:${d.stale.length}:${d.stale[0]!.jobId}`,
      tag: "Likely no answer",
      title: `${d.stale.length} applications with no answer`,
      who: `the oldest since ${dayOf(d.stale[0]!.updatedAt)}`,
      text: "Look in your spam folder for replies first. Closing them keeps your numbers honest; you can reopen any of them.",
      go: { label: "See them", href: "/insights#quiet" },
      done: { label: "Mark all no response", kind: "all-no-response" },
      rank: 52,
    });
  else for (const h of d.stale)
    out.push({
      key: `stale:${h.jobId}:${dayOf(h.updatedAt)}`,
      jobId: h.jobId,
      tag: "Likely no answer",
      title: h.title,
      who: h.company,
      text: `Nothing since ${dayOf(h.updatedAt)}. If a last look in your spam folder and their portal shows no reply, closing it keeps your numbers honest; you can reopen it any time.`,
      go: { label: "Open it", href: `/job/${h.jobId}` },
      done: { label: "Mark no response", kind: "no-response" },
      rank: 52,
    });

  // The first, most urgent entry speaks for a job.
  const taken = new Set<number>();
  return out
    .map((item, at) => ({ item, at }))
    .sort((a, b) => a.item.rank - b.item.rank || a.at - b.at)
    .flatMap(({ item }) => {
      if (item.jobId !== undefined) {
        if (taken.has(item.jobId)) return [];
        taken.add(item.jobId);
      }
      return item;
    });
}

/** The queue without what was set aside. */
export function remaining(queue: TodayItem[], aside: Aside, today: string): TodayItem[] {
  return queue.filter((i) => {
    const until = aside[i.key];
    return !until || (until !== "done" && until <= today);
  });
}

/** Sets an entry aside for three days, or for good. The oldest markers fall away past a limit. */
export function setAside(aside: Aside, key: string, how: "done" | "later", today: string): Aside {
  const rest = Object.entries(aside).filter(([k, until]) => k !== key && (until === "done" || until > today));
  return Object.fromEntries([...rest, [key, how === "done" ? "done" : addDays(today, LATER_DAYS)]].slice(-ASIDE_LIMIT));
}

export function parseAside(text: string | undefined): Aside {
  try {
    const v = JSON.parse(text ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  } catch {
    return {};
  }
}
