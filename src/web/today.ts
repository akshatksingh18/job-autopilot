// Today: one thing at a time, the most urgent first, with every full list one click below.

import type { Digest } from "../core/digest.ts";
import type { SetupStep } from "../core/setup.ts";
import type { Story } from "../core/stories.ts";
import { streakText, type Streak } from "../core/streak.ts";
import type { TodayItem } from "../core/todayqueue.ts";
import type { JobRecord } from "../core/types.ts";
import type { Guide } from "../core/guide.ts";
import { checklist } from "./guide.ts";
import { html, raw, type Raw } from "./html.ts";
import { ageText, passForm, payText, reasonList } from "./jobs.ts";
import { csrfField, fitRing, goalRing, layout, type PageContext } from "./layout.ts";
import { todayLists, visaBadge } from "./views.ts";

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(""));

export interface TodayData {
  digest: Digest;
  queue: TodayItem[];
  days: number;
  /** Whether the full lists start open, as when their period was just changed. */
  listsOpen: boolean;
  senderName?: string | undefined;
  toTell?: Map<number, Story[]> | undefined;
  streak: Streak;
  setup: SetupStep[];
  /** Saved and started jobs still open to apply to. */
  toApply: number;
  /** Contact details the resume has and the profile lacks, by name. */
  inResume?: string[] | undefined;
  /** Likely fits not decided on yet, apart from those in the queue. */
  waiting: number;
  /** Whether a job source ever answered. */
  checked: boolean;
  /** Said when many sources did not answer the last check. */
  missed?: string | undefined;
  /** One line on messages and answers this week, when the people pages are connected. */
  peopleWeek?: string | undefined;
  needsSponsorship: boolean;
  /** The daily and one-time checklist from the guide, when one is set. */
  guide?: Guide | undefined;
  /** Whether the one-time list starts open, as when an item in it was just ticked. */
  onceOpen?: boolean | undefined;
  /** For the first entry, when it is a job to decide on: people known there, and other places it is open in. */
  knows: number;
  places: number;
}

const jobsWait = (n: number) => (n === 1 ? "1 job that may fit waits for your decision" : `${n} jobs that may fit wait for your decision`);

const asideForm = (ctx: PageContext, key: string, buttons: Raw) => html`<form method="post" action="/today/done" class="inline">${csrfField(ctx)}<input type="hidden" name="key" value="${key}">${buttons}</form>`;

const facts = (j: JobRecord) => [j.locationText || "Location not stated", payText(j), ageText(j)].filter(Boolean).join(" · ");

/** An entry's colour says what kind of thing it is: a person, a new job, or an application. */
const tagHue = (i: TodayItem) => (i.key.startsWith("person:") ? "people" : i.look ? "jobs" : i.jobId === undefined ? "settings" : "applications");
const tag = (i: TodayItem) => html`<span class="badge hue" data-hue="${tagHue(i)}">${i.tag}</span>`;

/** A job not decided on yet: what it is, why it fits or not, and the choice. */
function decide(ctx: PageContext, i: TodayItem, j: JobRecord, d: TodayData): Raw {
  return html`<section class="panel now">
  <p class="s">${tag(i)} 1 of ${d.queue.length}</p>
  <div class="read-head"><div class="g"><h2 class="big"><a class="title" href="/job/${j.id}">${j.title}</a></h2>
  <p class="s">${i.who} · ${facts(j)}</p>${d.needsSponsorship ? html`<p class="s">${visaBadge(j)}</p>` : ""}</div>${fitRing(j.score, 54)}</div>
  ${reasonList(j, d.needsSponsorship, d.knows, 5)}
  ${i.text ? html`<p class="say">${i.text}</p>` : ""}
  <div class="acts"><a class="button primary" href="${i.go.href}">${i.go.label}</a>
  <form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/today"><button name="stage" value="saved">Save</button></form>
  ${passForm(ctx, j.id, "/today", d.places)}
  ${asideForm(ctx, i.key, html`<button name="how" value="later" class="ghost">Later</button> <button name="how" value="done" class="ghost">${i.done.label}</button>`)}</div>
</section>`;
}

function current(ctx: PageContext, i: TodayItem, d: TodayData): Raw {
  if (i.look) return decide(ctx, i, i.look, d);
  const total = d.queue.length;
  return html`<section class="panel now">
  <p class="s">${tag(i)} 1 of ${total}</p>
  <h2 class="big">${i.jobId === undefined ? i.title : html`<a class="title" href="/job/${i.jobId}">${i.title}</a>`}</h2>
  <p class="s">${i.who}</p>
  <p class="say">${i.text}</p>
  ${i.draft ? html`<details><summary>Read the check-in note</summary><textarea readonly rows="${Math.min(14, i.draft.split("\n").length + 2)}" aria-label="Check-in note">${i.draft}</textarea><p class="muted small">Copy it and send it yourself, then press "${i.done.label}".</p></details>` : ""}
  <div class="acts"><a class="button primary" href="${i.go.href}">${i.go.label}</a>${i.also ? html` <a class="button" href="${i.also.href}">${i.also.label}</a>` : ""}
  ${asideForm(ctx, i.key, html`<button name="how" value="done">${i.done.label}</button> <button name="how" value="later" class="ghost">Later</button>`)}</div>
</section>`;
}

export function todayPage(ctx: PageContext, d: TodayData): string {
  const [first, ...rest] = d.queue;
  const w = d.digest.week;
  const left = w.goal - w.applied;
  const next = d.setup.find((s) => !s.done);
  const done = d.setup.filter((s) => s.done).length;
  const copyIn = next?.key === "contact" && d.inResume?.length ? d.inResume : undefined;
  const body = html`<div class="cols side"><div>
${first
    ? html`${current(ctx, first, d)}
<section class="panel"><h2>After this</h2>${rest.length ? rest.map((i) => html`<div class="item"><div class="g"><a class="title" href="${i.jobId === undefined ? i.go.href : `/job/${i.jobId}`}">${i.title}</a> <span class="s">${i.look ? `${i.who} · ${facts(i.look)}` : i.who}</span></div><span class="badge hue" data-hue="${tagHue(i)}">${i.tag}</span></div>`) : d.waiting ? "" : html`<p class="s">Nothing else today.</p>`}${d.waiting ? html`<p class="s">${rest.length ? "Then" : "Next"}, if you want to keep going: ${jobsWait(d.waiting)}. <a href="/decide">Go through ${d.waiting === 1 ? "it" : "them one by one"}</a></p>` : ""}</section>`
    : ctx.refreshing && !d.waiting
      ? html`<section class="panel now"><h2 class="big">Looking for jobs</h2><p>The best matches show up here once every source has answered, usually in a minute or two. Reload the page then.</p></section>`
    : !d.checked && !d.waiting
      ? html`<section class="panel now"><h2 class="big">Look for your first jobs</h2><p>Say <a href="/profile">what you're looking for</a>, pick <a href="/sources">where to look</a>, then press the button. It takes a minute or two, and the best matches show up here.</p>${d.missed ? html`<p class="warn small">${d.missed}</p>` : ""}<form method="post" action="/refresh" class="acts">${csrfField(ctx)}<button class="primary">Look for jobs now</button></form></section>`
    : html`<section class="panel now"><h2 class="big">You're done for today</h2><p>${d.waiting ? `If you want to keep going: ${jobsWait(d.waiting)}.` : "Nothing needs you. New matches show up here after a refresh."}</p>${d.missed ? html`<p class="warn small">${d.missed}</p>` : ""}<div class="acts"><a class="button primary" href="${d.waiting ? "/decide" : "/"}">${d.waiting ? `Go through ${d.waiting === 1 ? "it" : "them one by one"}` : "Look at jobs"}</a></div></section>`}
<p class="muted small">Heard back from an employer? <a href="/pipeline#mail">Update from their email</a>.</p>
<details class="panel lists" ${raw(d.listsOpen ? "open" : "")}><summary>Everything on Today, as full lists</summary>${todayLists(ctx, d.digest, d.days, d.senderName, d.toTell)}</details>
</div><div>
${d.guide ? checklist(ctx, d.guide, d.onceOpen) : ""}
<section class="panel" data-hue="applications"><h2>This week</h2>
  ${w.goal
    ? html`<div class="ring-line">${goalRing(w.applied, w.goal)}<div class="s">application${w.applied === 1 ? "" : "s"} sent. ${left > 0 ? `${left} more by Sunday reaches your goal.` : "You reached your goal."}</div></div>${streakText(d.streak) ? html`<p class="s">${streakText(d.streak)}</p>` : ""}`
    : html`<p class="s">${w.applied} application${w.applied === 1 ? "" : "s"} sent. No weekly goal is set.</p>`}
  ${d.toApply ? html`<div class="acts"><a class="button" href="/apply">Apply to your ${d.toApply === 1 ? "saved job" : `${d.toApply} saved jobs`}</a></div>` : ""}
  <details><summary>Change goal</summary><form method="post" action="/goal" class="row">${csrfField(ctx)}<label>Applications a week <input type="number" name="weeklyGoal" min="0" max="200" value="${w.goal}"></label><button>Save</button></form><p class="muted small">Counted from Monday. 0 turns it off.</p></details>
</section>
${d.peopleWeek ? html`<section class="panel"><h2>People this week</h2><p class="s">${d.peopleWeek}</p></section>` : ""}
${next ? html`<section class="panel"><h2>Finish setting up</h2><div class="meter" role="img" aria-label="${done} of ${d.setup.length} done"><i style="width:${Math.round((done / d.setup.length) * 100)}%"></i></div><p class="s">${done} of ${d.setup.length} done. Next: ${next.text}.</p>${copyIn
    ? html`<p class="s">Your resume already has your ${listed(copyIn)}.</p><form method="post" action="/profile/from-resume" class="acts">${csrfField(ctx)}<input type="hidden" name="back" value="/today"><button>Copy them in</button><a href="${next.href}">Type them instead</a></form>`
    : html`<div class="acts"><a class="button" href="${next.href}">Do this now</a></div>`}</section>` : ""}
</div></div>`;
  return layout(ctx, "Today", body, { sub: d.queue.length ? `${d.queue.length} thing${d.queue.length === 1 ? "" : "s"} to do, most urgent first` : ctx.refreshing ? "Checking for new jobs" : d.checked || d.waiting ? "All done for today" : "No jobs yet" });
}
