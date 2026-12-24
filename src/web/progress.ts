// Progress: how applications are going and what to change, with every table behind a fold.

import type { Insights, Segment } from "../core/insights.ts";
import type { AskedQuestion } from "../core/debrief.ts";
import type { Wording } from "../core/keywords.ts";
import { PAY_FIT, PAY_SAMPLE, type marketPay } from "../core/marketpay.ts";
import type { Endings } from "../core/outcomes.ts";
import type { Review } from "../core/review.ts";
import type { SkillGaps } from "../core/skillgaps.ts";
import type { SourceYield } from "../core/sourceyield.ts";
import type { Story } from "../core/stories.ts";
import { streakText, type Streak } from "../core/streak.ts";
import { answerRate, whatToChange } from "../core/whattochange.ts";
import { dayOf } from "../core/day.ts";
import { html, type Raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";
import { endingsPanel, gapsPanel, pct, questionsPanel, reviewPanel, segmentTable, wordingPanel, yieldPanel } from "./views.ts";

export interface ProgressData {
  insights: Insights;
  staleDays: number;
  gaps: SkillGaps;
  yields: { rows: SourceYield[]; alertScore: number };
  questions: AskedQuestion[];
  ended: Endings;
  wording: Wording;
  stories: Story[];
  review: Review;
  goal: number;
  streak: Streak;
  /** Applications in each of the last weeks, oldest first. */
  weeks: number[];
  pay: ReturnType<typeof marketPay>;
  minSalary: number | null | undefined;
}

function payPanel(p: ProgressData): Raw {
  const money = (n: number, currency: string) => `${currency === "USD" ? "$" : `${currency} `}${n.toLocaleString("en-US")}`;
  const reach = p.pay.rows.some((r) => r.reach !== null);
  return html`<p class="s">${p.pay.stated} of the ${p.pay.fitting} open jobs with a fit of ${PAY_FIT} or more state their pay. Figures are the middle of each stated range, per year.</p>
  ${p.pay.rows.length
    ? html`<div class="scroll"><table class="list compact"><thead><tr><th>Country</th><th>Jobs</th><th>Lower quarter</th><th>Middle</th><th>Upper quarter</th>${reach ? html`<th>Reach your minimum</th>` : ""}</tr></thead>
    ${p.pay.rows.map((r) => html`<tr><td>${r.country}</td><td>${r.count}</td><td>${money(r.low, r.currency)}</td><td><b>${money(r.middle, r.currency)}</b></td><td>${money(r.high, r.currency)}</td>${reach ? html`<td>${r.reach === null ? "–" : `${r.reach} of ${r.count}`}</td>` : ""}</tr>`)}</table></div>
    <p class="muted small">One role posted in several cities counts once. Countries with fewer than ${PAY_SAMPLE} such jobs are left out, and so are jobs open in several countries. Ranges cover every level the job allows, so an offer can sit well off the middle.${p.minSalary ? ` Your minimum is ${money(p.minSalary, "USD")}.` : ""}</p>`
    : html`<p class="muted">Too few to say anything yet.</p>`}`;
}

const fold = (title: string, body: Raw | string, open = false): Raw | string => (body ? html`<details class="panel fold" ${open ? "open" : ""}><summary>${title}</summary>${body}</details>` : "");

const table = (title: string, segments: Segment[]) => (segments.length ? segmentTable(title, segments) : "");

/** The steps from applying to an offer, in the colours their stages have elsewhere. */
const STEP_HUES = ["applied", "applying", "screening", "interviewing", "offer"];

export function progressPage(ctx: PageContext, p: ProgressData): string {
  const d = p.insights;
  const applied = d.funnel[0]?.count ?? 0;
  const tips = whatToChange(d, p.gaps);
  const top = Math.max(1, p.goal, ...p.weeks);
  const maxWeek = Math.max(1, ...d.weekly.map((w) => w.count));
  const body = html`<div class="cols side"><div>
<section class="panel"><h2>From applying to offer</h2>
  ${d.funnel.map((f, n) => html`<div class="funnel" data-hue="${STEP_HUES[n]}"><span>${f.label}</span><div class="meter"><i style="width:${applied ? Math.round((f.count / applied) * 100) : 0}%"></i></div><span><b>${f.count}</b>${f.key === "applied" ? "" : html` <span class="muted small">${pct(f.count, applied)}</span>`}</span></div>`)}
  ${d.medianDaysToResponse === null ? "" : html`<p class="s">An answer usually takes ${d.medianDaysToResponse} day${d.medianDaysToResponse === 1 ? "" : "s"}, over ${d.responses} answer${d.responses === 1 ? "" : "s"}.</p>`}
  ${d.stageWaits.length ? html`<p class="s">Between stages: ${d.stageWaits.map((w) => `${w.from} to ${w.to} ${w.median} day${w.median === 1 ? "" : "s"} (${w.cases})`).join("; ")}.</p>` : ""}
</section>
<section class="panel"><h2>What to change</h2>
  ${tips.length ? tips.map((t) => html`<div class="item"><div class="g">${t.text}</div>${t.link ? html`<a class="button" href="${t.link.href}">${t.link.label}</a>` : ""}</div>`) : html`<p class="s">Nothing stands out yet. This fills in once enough applications have been answered to compare them.</p>`}
</section>
</div><div>
<section class="panel"><h2>Applications per week</h2>
  <div class="weeks" role="img" aria-label="Applications in the last ${p.weeks.length} weeks, oldest first: ${p.weeks.join(", ")}">${p.weeks.map((n) => html`<i class="${p.goal && n >= p.goal ? "on" : ""}" style="height:${Math.round((n / top) * 72)}px"></i>`)}</div>
  ${p.goal ? html`<p class="s">Green weeks met your goal of ${p.goal}.</p>` : html`<p class="s">Set a weekly goal on <a href="/today">Today</a> to see which weeks met it.</p>`}
  ${streakText(p.streak) ? html`<p>${streakText(p.streak)}</p>` : ""}
</section>
<section class="panel" id="quiet"><h2>No answer in a while <span class="count">${d.stale.length}</span></h2>
  <p class="muted small">Applied, unchanged for ${p.staleDays} days or more, and no follow-up date ahead.</p>
  ${d.stale.slice(0, 50).map((h) => html`<div class="item"><div class="g"><a class="title" href="/job/${h.jobId}">${h.title}</a><div class="s">${h.company}, since ${dayOf(h.updatedAt)}</div></div>
    <form method="post" action="/job/${h.jobId}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="stage" value="ghosted"><input type="hidden" name="back" value="/insights"><button class="small">Mark no response</button></form></div>`)}
  ${d.stale.length > 50 ? html`<p class="muted small">and ${d.stale.length - 50} more</p>` : ""}
</section>
</div></div>
${fold("Week by week", reviewPanel(p.review))}
${fold("By fit, sponsorship, source and timing", html`<div class="cols">${segmentTable("By score band", d.byScore)}${segmentTable("By sponsorship signal", d.bySponsorship)}${segmentTable("By source", d.bySource)}${table("By how soon you applied after posting", d.byTiming)}${table("By resume version", d.byResumeVersion)}
  <section class="panel"><h2>Every week</h2><table class="list compact">${d.weekly.map((w) => html`<tr><td class="nowrap">${w.week}</td><td class="full"><span class="bar wide"><span style="width:${Math.round((w.count / maxWeek) * 100)}%"></span></span></td><td>${w.count}</td></tr>`)}</table></section></div>`)}
${fold("What jobs that fit you pay", payPanel(p))}
${fold("Why applications ended", endingsPanel(p.ended))}
${fold("Skills to add or say", html`${gapsPanel(p.gaps)}${wordingPanel(p.wording)}`)}
${fold("What each board and feed has led to", yieldPanel(p.yields.rows, p.yields.alertScore))}
${fold("Interview questions", questionsPanel(p.questions, p.stories))}`;
  return layout(ctx, "Progress", body, { sub: answerRate(d) });
}
