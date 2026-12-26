// Progress: how applications are going and what to change, with every table behind a fold.

import type { Insights, Segment } from "../core/insights.ts";
import type { AskedQuestion } from "../core/debrief.ts";
import type { Wording } from "../core/keywords.ts";
import { PAY_FIT, PAY_SAMPLE, type marketPay } from "../core/marketpay.ts";
import { HIRING_DAYS, MARKET_FIT, type Market, type TitleIdea } from "../core/market.ts";
import type { Endings } from "../core/outcomes.ts";
import type { Review } from "../core/review.ts";
import type { SkillGaps } from "../core/skillgaps.ts";
import type { SourceYield } from "../core/sourceyield.ts";
import type { Story } from "../core/stories.ts";
import { streakText, type Streak } from "../core/streak.ts";
import { answerRate, whatToChange } from "../core/whattochange.ts";
import { dayText } from "../core/day.ts";
import { html, type Raw } from "./html.ts";
import { sourceName } from "../sources/ats.ts";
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
  market: Market;
  titles: TitleIdea[];
  /** Title ideas turned down. */
  titlesIgnored: number;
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

/** What the open jobs ask for; it says something from the first refresh, before any application. `under` goes below the skills. */
function marketPanel(ctx: PageContext, p: ProgressData, under: Raw | string = ""): Raw {
  const m = p.market;
  const bars = (rows: Market["yours"]) =>
    rows.map((r) => html`<div class="funnel named"><span>${r.name}</span><div class="meter"><i style="width:${Math.round((r.companies / m.companies) * 100)}%"></i></div><span class="s">${r.companies} of ${m.companies}</span></div>`);
  const act = (title: string, action: string, label: string, cls = "") =>
    html`<form method="post" action="/insights/title" class="inline">${csrfField(ctx)}<input type="hidden" name="title" value="${title}"><button class="small ${cls}" name="action" value="${action}">${label}</button></form>`;
  const titles = p.titles.length || p.titlesIgnored;
  return html`<div class="cols" id="market"><div>
<section class="panel"><h2>What employers ask for</h2>
  ${m.companies ? html`<p class="s">Read from ${m.roles} open jobs with a fit of ${MARKET_FIT} or more, at ${m.companies} companies. Each bar is how many of the companies name the skill.</p>
  <h3>Your skills</h3>${bars(m.yours)}
  ${m.others.length ? html`<h3>Not in your profile</h3><div data-hue="settings">${bars(m.others)}</div><p class="s">Have you used one of these? Add it in <a href="/profile">Settings</a>, and to your resume, so it counts.</p>` : ""}` : html`<p class="s">Nothing to read yet. It fills in after the first refresh, once some jobs fit your profile.</p>`}
</section>${under}</div><div>
${titles ? html`<section class="panel" id="titles"><h2>Titles you may be missing</h2>
  ${p.titles.length ? html`<p class="s">These jobs ask for your skills, but the title is not one you look for, so they score lower.</p>` : ""}
  ${p.titles.map((t) => html`<div class="item"><div class="g"><b>${t.title}</b><div class="s">${t.jobs} jobs at ${t.companies} companies, fit up to ${t.best} today. For example ${t.examples.map((x, n) => html`${n ? " and " : ""}<a href="/job/${x.id}">${x.title}</a> at ${x.company}`)}.</div><div class="acts">${act(t.title, "add", "Look for this too")}${act(t.title, "ignore", "Not for me", "ghost")}</div></div></div>`)}
  ${p.titlesIgnored ? html`<form method="post" action="/insights/title" class="inline s">${csrfField(ctx)}${p.titlesIgnored} turned down. <button class="small ghost" name="action" value="reset">Show again</button></form>` : ""}
</section>` : ""}
${m.hiring.length ? html`<section class="panel"><h2>Hiring most right now</h2><p class="s">Fitting roles posted in the last ${HIRING_DAYS} days.</p>
  ${m.hiring.map((h) => html`<div class="item"><div class="g"><a class="title" href="/company?${new URLSearchParams({ name: h.company }).toString()}">${h.company}</a><div class="s">${h.fresh} new, ${h.open} open in all</div></div><a class="button small" href="/job/${h.bestId}">Best fit, ${h.best}</a></div>`)}</section>` : ""}
</div></div>`;
}

const fold = (title: string, body: Raw | string, open = false): Raw | string => (body ? html`<details class="panel fold" ${open ? "open" : ""}><summary>${title}</summary>${body}</details>` : "");

const table = (title: string, segments: Segment[]) => (segments.length ? segmentTable(title, segments) : "");

/** Below this many applications the page says its comparisons may be chance. */
const FEW = 50;

/** The steps from applying to an offer, in the colours their stages have elsewhere. */
const STEP_HUES = ["applied", "applying", "screening", "interviewing", "offer"];

export function progressPage(ctx: PageContext, p: ProgressData): string {
  const d = p.insights;
  const applied = d.funnel[0]?.count ?? 0;
  const tips = whatToChange(d, p.gaps, p.ended.notes, p.wording);
  const top = Math.max(1, p.goal, ...p.weeks);
  const maxWeek = Math.max(1, ...d.weekly.map((w) => w.count));
  // Before the first application the jobs and the resume are all there is to say, so no table of zeros is shown.
  const results = applied ? html`<div class="cols side"><div>
<section class="panel"><h2>From applying to offer</h2>
  ${d.funnel.map((f, n) => html`<div class="funnel" data-hue="${STEP_HUES[n]}"><span>${f.label}</span><div class="meter"><i style="width:${applied ? Math.round((f.count / applied) * 100) : 0}%"></i></div><span><b>${f.count}</b>${f.key === "applied" ? "" : html` <span class="muted small">${pct(f.count, applied)}</span>`}</span></div>`)}
  ${d.medianDaysToResponse === null ? "" : html`<p class="s">An answer usually takes ${d.medianDaysToResponse} day${d.medianDaysToResponse === 1 ? "" : "s"}, over ${d.responses} answer${d.responses === 1 ? "" : "s"}.</p>`}
  ${d.stageWaits.length ? html`<p class="s">Between stages: ${d.stageWaits.map((w) => `${w.from} to ${w.to} ${w.median} day${w.median === 1 ? "" : "s"} (${w.cases})`).join("; ")}.</p>` : ""}
</section>
<section class="panel"><h2>What to change</h2>
  ${tips.length ? tips.map((t) => html`<div class="item"><div class="g">${t.text}</div>${t.link ? html`<a class="button" href="${t.link.href}">${t.link.label}</a>` : ""}</div>`) : ""}${tips.length ? (tips.some((t) => !t.link) && applied < FEW ? html`<p class="muted small">From ${applied} applications. With so few, a difference can still be chance.</p>` : "") : html`<p class="s">Nothing stands out yet. This fills in once enough applications have been answered to compare them.</p>`}
</section>
</div><div>
<section class="panel"><h2>Applications per week</h2>
  <div class="weeks" role="img" aria-label="Applications in the last ${p.weeks.length} weeks, oldest first: ${p.weeks.join(", ")}">${p.weeks.map((n) => html`<i class="${p.goal && n >= p.goal ? "on" : ""}" style="height:${Math.round((n / top) * 72)}px"></i>`)}</div>
  ${p.goal ? html`<p class="s">Green weeks met your goal of ${p.goal}.</p>` : html`<p class="s">Set a weekly goal on <a href="/today">Today</a> to see which weeks met it.</p>`}
  ${streakText(p.streak) ? html`<p>${streakText(p.streak)}</p>` : ""}
</section>
<section class="panel" id="quiet"><h2>No answer in a while <span class="count">${d.stale.length}</span></h2>
  <p class="muted small">Applied, unchanged for ${p.staleDays} days or more, with no check-in planned.</p>
  ${d.stale.length > 1 ? html`<form method="post" action="/insights/no-response">${csrfField(ctx)}<button>Mark all ${d.stale.length} no response</button></form>` : ""}
  ${d.stale.slice(0, 50).map((h) => html`<div class="item"><div class="g"><a class="title" href="/job/${h.jobId}">${h.title}</a><div class="s">${h.company}, since ${dayText(h.updatedAt)}</div></div>
    <form method="post" action="/job/${h.jobId}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="stage" value="ghosted"><input type="hidden" name="back" value="/insights"><button class="small">Mark no response</button></form></div>`)}
  ${d.stale.length > 50 ? html`<p class="muted small">and ${d.stale.length - 50} more</p>` : ""}
</section>
</div></div>
${marketPanel(ctx, p)}
${fold("Week by week", reviewPanel(p.review))}
${fold("By fit, sponsorship, source and timing", html`<div class="cols">${segmentTable("By score band", d.byScore)}${segmentTable("By sponsorship signal", d.bySponsorship)}${segmentTable("By source", d.bySource.map((s) => ({ ...s, label: sourceName(s.label) })))}${table("By how soon you applied after posting", d.byTiming)}${table("By resume version", d.byResumeVersion)}
  <section class="panel"><h2>Every week</h2><table class="list compact">${d.weekly.map((w) => html`<tr><td class="nowrap">${dayText(w.week)}</td><td class="full"><span class="bar wide"><span style="width:${Math.round((w.count / maxWeek) * 100)}%"></span></span></td><td>${w.count}</td></tr>`)}</table></section></div>`)}` : html`${marketPanel(ctx, p, wordingPanel(p.wording))}
<section class="panel"><h2>Once you apply</h2><p class="s">This page then also shows how far your applications get, how many you send a week, which have gone quiet, and what the answered ones have in common.</p><div class="acts"><a class="button" href="/decide">Go through new jobs</a></div></section>`;
  const body = html`${results}
${fold("What jobs that fit you pay", payPanel(p))}
${fold("Why applications ended", endingsPanel(p.ended))}
${fold("Skills to add or say", html`${gapsPanel(p.gaps)}${applied ? wordingPanel(p.wording) : ""}`)}
${fold("What each board and feed has led to", yieldPanel(p.yields.rows, p.yields.alertScore))}
${fold("Interview questions", questionsPanel(p.questions, p.stories))}
<p class="s">Want to get better at them? <a href="/practice">Practise interview questions</a>, one at a time.</p>`;
  return layout(ctx, "Progress", body, { sub: answerRate(d) });
}
