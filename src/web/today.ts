// Today: one thing at a time, the most urgent first, with every full list one click below.

import type { Digest } from "../core/digest.ts";
import type { SetupStep } from "../core/setup.ts";
import type { Story } from "../core/stories.ts";
import { streakText, type Streak } from "../core/streak.ts";
import type { TodayItem } from "../core/todayqueue.ts";
import { html, raw, type Raw } from "./html.ts";
import { csrfField, goalRing, layout, type PageContext } from "./layout.ts";
import { todayLists } from "./views.ts";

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
  newJobs: number;
  /** One line on messages and answers this week, when the people pages are connected. */
  peopleWeek?: string | undefined;
}

const asideForm = (ctx: PageContext, key: string, buttons: Raw) => html`<form method="post" action="/today/done" class="inline">${csrfField(ctx)}<input type="hidden" name="key" value="${key}">${buttons}</form>`;

function current(ctx: PageContext, i: TodayItem, total: number): Raw {
  return html`<section class="panel now">
  <p class="s">1 of ${total} · ${i.tag}</p>
  <h2 class="big">${i.jobId === undefined ? i.title : html`<a class="title" href="/job/${i.jobId}">${i.title}</a>`}</h2>
  <p class="s">${i.who}</p>
  <p class="say">${i.text}</p>
  ${i.draft ? html`<details><summary>Read the check-in note</summary><textarea readonly rows="${Math.min(14, i.draft.split("\n").length + 2)}" aria-label="Check-in note">${i.draft}</textarea><p class="muted small">Copy it and send it yourself, then press "${i.done.label}".</p></details>` : ""}
  <div class="acts"><a class="button primary" href="${i.go.href}">${i.go.label}</a>
  ${asideForm(ctx, i.key, html`<button name="how" value="done">${i.done.label}</button> <button name="how" value="later" class="ghost">Later</button>`)}</div>
</section>`;
}

export function todayPage(ctx: PageContext, d: TodayData): string {
  const [first, ...rest] = d.queue;
  const w = d.digest.week;
  const left = w.goal - w.applied;
  const next = d.setup.find((s) => !s.done);
  const done = d.setup.filter((s) => s.done).length;
  const body = html`<div class="cols side"><div>
${first
    ? html`${current(ctx, first, d.queue.length)}
<section class="panel"><h2>After this</h2>${rest.length ? rest.map((i) => html`<div class="item"><div class="g"><a class="title" href="${i.jobId === undefined ? i.go.href : `/job/${i.jobId}`}">${i.title}</a> <span class="s">${i.who}</span></div><span class="s">${i.tag}</span></div>`) : html`<p class="s">Nothing else today.</p>`}</section>`
    : html`<section class="panel now"><h2 class="big">You're done for today</h2><p>${d.newJobs ? `${d.newJobs} new job${d.newJobs === 1 ? "" : "s"} that may fit came in, if you want to keep going.` : "Nothing needs you. New matches show up here after a refresh."}</p><div class="acts"><a class="button primary" href="/">${d.newJobs ? "Look at new jobs" : "Look at jobs"}</a></div></section>`}
<p class="muted small">Heard back from an employer? <a href="/pipeline#mail">Update from their email</a>.</p>
<details class="panel lists" ${raw(d.listsOpen ? "open" : "")}><summary>Everything on Today, as full lists</summary>${todayLists(ctx, d.digest, d.days, d.senderName, d.toTell)}</details>
</div><div>
<section class="panel"><h2>This week</h2>
  ${w.goal
    ? html`<div class="ring-line">${goalRing(w.applied, w.goal)}<div class="s">application${w.applied === 1 ? "" : "s"} sent. ${left > 0 ? `${left} more by Sunday reaches your goal.` : "You reached your goal."}</div></div>${streakText(d.streak) ? html`<p class="s">${streakText(d.streak)}</p>` : ""}`
    : html`<p class="s">${w.applied} application${w.applied === 1 ? "" : "s"} sent. No weekly goal is set.</p>`}
  <details><summary>Change goal</summary><form method="post" action="/goal" class="row">${csrfField(ctx)}<label>Applications a week <input type="number" name="weeklyGoal" min="0" max="200" value="${w.goal}"></label><button>Save</button></form><p class="muted small">Counted from Monday. 0 turns it off.</p></details>
</section>
${d.peopleWeek ? html`<section class="panel"><h2>People this week</h2><p class="s">${d.peopleWeek}</p></section>` : ""}
${next ? html`<section class="panel"><h2>Finish setting up</h2><div class="meter" role="img" aria-label="${done} of ${d.setup.length} done"><i style="width:${Math.round((done / d.setup.length) * 100)}%"></i></div><p class="s">${done} of ${d.setup.length} done. Next: ${next.text}.</p><div class="acts"><a class="button" href="${next.href}">Do this now</a></div></section>` : ""}
</div></div>`;
  return layout(ctx, "Today", body, { sub: d.queue.length ? `${d.queue.length} thing${d.queue.length === 1 ? "" : "s"} to do, most urgent first` : "All done for today" });
}
