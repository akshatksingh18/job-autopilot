// Applications: every job under way, grouped by stage with the closest to an offer first, one next step on each.

import type { Nudge } from "../core/cadence.ts";
import type { Closeout } from "../core/closeout.ts";
import { agoText, dayOf, dayText } from "../core/day.ts";
import { daysUntil } from "../core/offers.ts";
import type { Decision } from "../core/decision.ts";
import { INTERVIEW_KINDS, interviewWhen, isOver, localStamp, type Interview } from "../core/interviews.ts";
import type { JobRecord, PayBenchmark, Stage } from "../core/types.ts";
import type { OfferRow } from "../core/offers.ts";
import { html, type Raw } from "./html.ts";
import { csrfField, fitRing, layout, tabs, type PageContext } from "./layout.ts";
import { closeoutPanel, decisionPanel, importPanel, mailPanel, offersPanel, STAGE_LABELS } from "./views.ts";

export interface AppRow {
  job: JobRecord;
  appliedAt: string | null;
  updatedAt: string;
  nextActionAt: string | null;
  interview?: Interview | undefined;
  /** No interview was ever recorded for it. */
  undated?: boolean | undefined;
  deadline?: string | null | undefined;
  /** A check-in note ready to copy, once a follow-up is due. */
  draft?: string | undefined;
  /** No news for long enough that a check-in makes sense. */
  quiet?: Pick<Nudge, "kind" | "quietDays"> | undefined;
  /** Silent for so long that no answer is likely. */
  silent?: boolean | undefined;
}

/** Where an application stands, and what the user can do about it. */
export interface Step {
  line: string;
  go?: { label: string; href: string } | undefined;
  draft?: string | undefined;
  /** Nothing left to try, so it can be marked as no response. */
  end?: boolean | undefined;
}

export interface ApplicationsData {
  rows: AppRow[];
  offers: { offer: OfferRow; pay: PayBenchmark | null | undefined }[];
  closing?: Closeout | undefined;
  decision?: Decision | undefined;
  contacts: Map<number, string>;
  senderName?: string | undefined;
  startBy?: string | undefined;
  /** Columns by stage instead of the list. */
  board?: boolean | undefined;
  /** The best open jobs not looked at yet, offered while nothing is under way. */
  toSave: JobRecord[];
}

const GROUPS: { title: string; stages: Stage[] }[] = [
  { title: "Offer", stages: ["offer"] },
  { title: "Interviewing", stages: ["interviewing"] },
  { title: "Screening", stages: ["screening"] },
  { title: "Applied", stages: ["applied"] },
  { title: "To apply", stages: ["applying", "saved"] },
];
const ENDED: Stage[] = ["accepted", "rejected", "withdrawn", "ghosted"];

/** The columns of the board, in the order an application moves. */
const COLUMNS: { title: string; to: Stage; stages: Stage[] }[] = [
  { title: "To apply", to: "saved", stages: ["saved", "applying"] },
  { title: "Applied", to: "applied", stages: ["applied"] },
  { title: "Screening", to: "screening", stages: ["screening"] },
  { title: "Interviewing", to: "interviewing", stages: ["interviewing"] },
  { title: "Offer", to: "offer", stages: ["offer"] },
];

const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
const ago = (day: string, today: string) => agoText(-daysUntil(day, today));

/** Where it stands at a local time in one line, and the next step when it is the user's turn. */
export function nextStep(r: AppRow, now: string, racing: boolean): Step {
  const today = now.slice(0, 10);
  const at = `/job/${r.job.id}`;
  const applied = r.appliedAt ? `Applied ${ago(dayOf(r.appliedAt), today)}` : "";
  if (r.job.stage === "offer")
    return { line: r.deadline ? daysUntil(r.deadline, today) < 0 ? `Your answer was due ${dayText(r.deadline)}` : `Decide ${inDays(daysUntil(r.deadline, today))}, ${dayText(r.deadline)}` : "No decision date recorded", go: racing ? { label: "Compare or ask for time", href: "#decide" } : { label: "Look at the offer", href: `${at}#offer` } };
  if (r.interview) {
    return { line: `${INTERVIEW_KINDS[r.interview.kind]} ${r.interview.kind === "assessment" ? "due" : "on"} ${interviewWhen(r.interview.at)}`, go: isOver(r.interview, now) ? { label: "Record how it went", href: `${at}#interviews` } : { label: "Prepare", href: `${at}#prep` } };
  }
  if (r.job.stage === "interviewing" && r.undated && !r.silent && !r.quiet) return { line: "No interview date saved yet", go: { label: "Add the date", href: `${at}#add-interview` } };
  if (r.job.stage === "applying") return { line: r.job.closedAt ? "The posting closed" : "Started, not sent yet", go: { label: "Finish applying", href: `${at}#apply` } };
  if (r.job.stage === "saved") return { line: r.job.closedAt ? "The posting closed" : "Saved, not applied yet", go: { label: "Apply", href: `${at}#apply` } };
  if (r.silent) return { line: `${applied || "Under way"}, likely no answer`, end: true };
  const due = r.nextActionAt ? daysUntil(r.nextActionAt.slice(0, 10), today) : null;
  if (due !== null && due <= 0) return { line: `${applied || "Under way"}, time to check in`, draft: r.draft, go: r.draft ? undefined : { label: "Open it", href: at } };
  if (r.quiet?.kind === "close") return { line: `${applied || "Under way"}, two check-ins and no reply`, end: true };
  if (r.quiet) {
    const since = r.job.stage === "applied" ? "" : `, no news for ${r.quiet.quietDays === 1 ? "a day" : `${r.quiet.quietDays} days`}`;
    return { line: `${applied || "Under way"}${since}, time to check in`, draft: r.draft, go: r.draft ? undefined : { label: "Open it", href: at } };
  }
  return { line: [applied, due !== null ? `${applied ? "next" : "Next"} check-in ${inDays(due)}` : ""].filter(Boolean).join(", ") || "Waiting on the employer" };
}

/** The applications where the next step is the user's. */
export function needYou(rows: AppRow[], racing: boolean, now = localStamp(new Date())): AppRow[] {
  return rows.filter((r) => {
    if (ENDED.includes(r.job.stage!)) return false;
    const s = nextStep(r, now, racing);
    return !!(s.go || s.draft || s.end);
  });
}

export function applicationsPage(ctx: PageContext, d: ApplicationsData): string {
  const now = localStamp(new Date());
  const step = (r: AppRow) => nextStep(r, now, !!d.decision);
  const waitsOnYou = new Set(needYou(d.rows, !!d.decision, now));
  const yours = waitsOnYou.size;
  // Within a stage, the ones waiting on the user come first, those only left to close after them.
  const turn = (r: AppRow) => (!waitsOnYou.has(r) ? 2 : step(r).end ? 1 : 0);
  const inOrder = [...d.rows].sort((a, b) => turn(a) - turn(b));
  const live = inOrder.filter((r) => !ENDED.includes(r.job.stage!));
  const row = (r: AppRow): Raw => {
    const s = step(r);
    return html`<div class="item">${fitRing(r.job.score)}<div class="g"><div class="t"><a href="/job/${r.job.id}">${r.job.title}</a> <span class="s">${r.job.company}</span></div><div class="s">${s.line}</div>${s.draft
      ? html`<details class="note"><summary class="button">Write a check-in</summary><textarea readonly rows="${Math.min(14, s.draft.split("\n").length + 2)}" aria-label="Check-in note">${s.draft}</textarea><p class="muted small">Copy it and send it yourself.</p>
        <form method="post" action="/job/${r.job.id}/followed-up" class="acts">${csrfField(ctx)}<input type="hidden" name="back" value="/pipeline"><button>I sent it</button></form></details>`
      : ""}</div>${s.go ? html`<a class="button ${r.job.stage === "offer" ? "primary" : ""}" href="${s.go.href}">${s.go.label}</a>` : ""}${s.end ? html`<form method="post" action="/job/${r.job.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/pipeline"><button name="stage" value="ghosted">Mark no response</button></form>` : ""}</div>`;
  };
  // Every move is a button in the card, so dragging is only the quicker way.
  const card = (r: AppRow, column: Stage): Raw => html`<div class="card" draggable="true" data-card>
    <div class="t"><a href="/job/${r.job.id}" draggable="false">${r.job.title}</a></div><div class="s">${r.job.company}</div><div class="s">${step(r).line}</div>
    <details class="move"><summary>Move to</summary><form method="post" action="/job/${r.job.id}/stage" class="chips">${csrfField(ctx)}<input type="hidden" name="back" value="/pipeline?view=board">${[...COLUMNS.map((c) => c.to), ...ENDED].filter((st) => st !== column).map((st) => html`<button name="stage" value="${st}">${st === "saved" ? "To apply" : STAGE_LABELS[st]}</button>`)}</form></details></div>`;
  const board = html`<div class="board">${COLUMNS.map((c) => {
    const rows = live.filter((r) => c.stages.includes(r.job.stage!));
    return html`<section class="column" data-hue="${c.to === "saved" ? "applying" : c.to}" data-stage="${c.to}" aria-label="${c.title}"><h2>${c.title} <span class="count">${rows.length}</span></h2>${rows.map((r) => card(r, c.to))}${rows.length ? "" : html`<p class="s none">Nothing here</p>`}</section>`;
  })}</div><p class="muted small">Drag a card to another column, or use Move to. Undo is at the top after each move.</p>`;
  const offer = (j: JobRecord) => html`<div class="item">${fitRing(j.score)}<div class="g"><div class="t"><a href="/job/${j.id}">${j.title}</a> <span class="s">${j.company}</span></div><div class="s">${j.locationText}</div></div>
    <form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/pipeline"><button name="stage" value="saved">Save</button></form></div>`;
  const ended = ENDED.map((st) => ({ st, rows: d.rows.filter((r) => r.job.stage === st) })).filter((e) => e.rows.length);
  const body = html`${closeoutPanel(ctx, d.closing, d.senderName)}
${live.length ? tabs([{ label: "List", href: "/pipeline", on: !d.board }, { label: "Board", href: "/pipeline?view=board", on: !!d.board }], "How to show them") : ""}
${live.length && d.board ? board : GROUPS.map((g) => {
  const rows = inOrder.filter((r) => g.stages.includes(r.job.stage!));
  return rows.length ? html`<section class="panel stage" data-hue="${g.stages.at(-1)!}"><h2>${g.title} <span class="count">${rows.length}</span></h2>${g.stages.includes("saved") && rows.some((r) => !r.job.closedAt) ? html`<div class="acts"><a class="button primary" href="/apply">Apply one by one</a>${rows.filter((r) => !r.job.closedAt).length > 1 ? html`<a class="button" href="/compare">Compare them side by side</a>` : ""}</div>` : ""}${rows.map(row)}</section>` : "";
})}
${live.length ? "" : html`<section class="panel"><h2>Nothing under way</h2><p>Save a job and it shows up here, with one next step at a time until it ends.${d.toSave.length ? " These fit you best right now:" : ""}</p>${d.toSave.map(offer)}<div class="acts">${d.toSave.length ? html`<a class="button primary" href="/decide">Go through new jobs</a>` : ""}<a class="button ${d.toSave.length ? "" : "primary"}" href="/">Look at all jobs</a></div></section>`}
${decisionPanel(ctx, d.decision, d.contacts, d.senderName)}
${offersPanel(d.offers, d.startBy)}
${ended.length
    ? html`<details class="panel"><summary>Ended: ${ended.map((e) => `${e.rows.length} ${STAGE_LABELS[e.st].toLowerCase()}`).join(", ")}</summary>${ended.map((e) => html`<h3>${STAGE_LABELS[e.st]}</h3>${e.rows.slice(0, 100).map((r) => html`<div class="item"><div class="g"><a class="title" href="/job/${r.job.id}">${r.job.title}</a> <span class="s">${r.job.company}</span></div><span class="s">${dayOf(r.updatedAt)}</span></div>`)}${e.rows.length > 100 ? html`<p class="muted small">and ${e.rows.length - 100} more, all in the CSV below</p>` : ""}`)}</details>`
    : ""}
${mailPanel(ctx)}
${importPanel(ctx)}
<p class="muted small" id="take">Take it with you: <a href="/export/follow-ups.ics">follow-up dates (.ics)</a> · <a href="/export/applications.csv">applications (.csv)</a> · <a href="/references">References</a></p>`;
  const waiting = live.length - yours;
  return layout(ctx, "Applications", body, {
    sub: live.length ? `${yours} need${yours === 1 ? "s" : ""} something from you, ${waiting} ${waiting === 1 ? "is" : "are"} waiting on the employer` : "Jobs you saved or applied to",
    actions: html`<a class="button" href="#mail">Update from an email</a>`,
  });
}
