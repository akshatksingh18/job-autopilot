// Practise interview questions: one question at a time, with an answer kept, a few plain checks, and
// weak ones coming back sooner.

import type { PracticeFeedback } from "../ai/practice.ts";
import { ANSWER_LIMIT, QUESTION_LIMIT, RATINGS, type AnswerNote, type Practised, type PracticeQuestion, type Rating } from "../core/practice.ts";
import { interviewWhen, type UpcomingInterview } from "../core/interviews.ts";
import { STORY_BODY_LIMIT, STORY_TITLE_LIMIT, type Story } from "../core/stories.ts";
import { atEnd } from "../core/text.ts";
import { html, raw, type Raw } from "./html.ts";
import { csrfField, icon, layout, type PageContext } from "./layout.ts";

export interface PracticeData {
  question: PracticeQuestion | undefined;
  /** The one after it, for Skip. */
  next: PracticeQuestion | undefined;
  /** In the order to take them. */
  list: PracticeQuestion[];
  done: Map<string, Practised>;
  today: string;
  /** The answer was just checked: show how it reads. */
  checked: boolean;
  notes: AnswerNote[];
  /** What Claude said about the kept answer. */
  feedback: PracticeFeedback | undefined;
  /** Whether Claude can be asked, and why not. */
  claude: boolean;
  stories: Story[];
  /** The job practised for, when one was picked. */
  job: { id: number; title: string; company: string } | undefined;
  ahead: UpcomingInterview[];
  hidden: number;
}

const HUES: Record<Rating, string> = { shaky: "rejected", okay: "applying", solid: "offer" };
export const practiceLink = (p: { q?: string | undefined; job?: number | undefined; checked?: boolean }): string => {
  const params = new URLSearchParams({ ...(p.job ? { job: String(p.job) } : {}), ...(p.q ? { q: p.q } : {}), ...(p.checked ? { checked: "1" } : {}) }).toString();
  return `/practice${params ? `?${params}` : ""}`;
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function feedbackPart(f: PracticeFeedback): Raw {
  const list = (title: string, lines: string[]) => (lines.length ? html`<h3>${title}</h3><ul class="points">${lines.map((l) => html`<li>${l}</li>`)}</ul>` : "");
  return html`<div id="feedback"><h3>What Claude says</h3>
  ${list("Works", f.works)}${list("Fix", f.fix)}${list("They may ask next", f.followUps)}
  ${f.tighter ? html`<h3>Said tighter</h3><div class="copy"><pre>${f.tighter}</pre><button type="button" class="small" data-copy>Copy</button></div>
    ${f.unsupported.length ? html`<p class="warn small">Not in your answer, resume or stories: ${f.unsupported.join(", ")}. Leave ${f.unsupported.length === 1 ? "it" : "them"} out unless true.</p>` : html`<p class="s">Read it once: say only what is true.</p>`}` : ""}</div>`;
}

function current(ctx: PageContext, d: PracticeData, q: PracticeQuestion): Raw {
  const p = d.done.get(q.key);
  const hidden = html`${csrfField(ctx)}<input type="hidden" name="q" value="${q.key}">${d.job ? html`<input type="hidden" name="job" value="${d.job.id}">` : ""}`;
  return html`<section class="panel now" id="question">
  <p class="s">${q.from}${p?.rating ? `. Last time: ${RATINGS[p.rating].toLowerCase()}` : ""}</p>
  <h2 class="big">${q.question}</h2>
  ${q.hint ? html`<details><summary>What they want to hear</summary><p>${q.hint}</p></details>` : ""}
  ${d.stories.length ? html`<details><summary>${d.stories.length === 1 ? "A story of yours that fits" : "Stories of yours that fit"}</summary>${d.stories.map((s) => html`<h3><a href="/materials#story-${s.id}">${s.title}</a></h3><p class="desc">${s.body}</p>`)}</details>` : ""}
  <div class="acts"><button type="button" data-timer>Say it aloud: start the clock</button><span class="s" data-clock role="timer"></span></div>
  <form method="post" action="/practice" class="stack">${hidden}
    <label>Or write it as you would say it <textarea name="answer" rows="8" maxlength="${ANSWER_LIMIT}">${p?.answer ?? ""}</textarea></label>
    <div class="acts"><button name="do" value="check">Check my answer</button>${d.claude ? html`<button name="do" value="claude">Ask Claude for feedback</button>` : ""}</div>
    ${d.checked ? (d.notes.length ? html`<ul class="why" id="checked">${d.notes.map((n) => html`<li><span class="${n.ok ? "ok" : "no"}">${icon(n.ok ? "ok" : "no")}</span><span>${n.text}</span></li>`)}</ul>` : html`<p class="s" id="checked">Write something first, then check it.</p>`) : ""}
    ${d.feedback ? feedbackPart(d.feedback) : ""}
    <fieldset class="rate"><legend>How did it go?</legend><div class="acts">${(Object.keys(RATINGS) as Rating[]).map((r) => html`<button name="do" value="${r}">${RATINGS[r]}</button>`)}<span class="s">Shaky ones come back tomorrow, solid ones in a week or more.</span></div></fieldset>
  </form>
  <div class="acts">${d.next && d.next.key !== q.key ? html`<a class="button ghost" href="${practiceLink({ q: d.next.key, job: d.job?.id })}">Skip</a>` : ""}<form method="post" action="/practice" class="inline">${hidden}<button name="do" value="hide" class="ghost">Don't ask this one</button></form></div>
  ${p?.answer.trim() ? html`<details><summary>Keep it as a story</summary><p class="s">Stories are matched to jobs and to the questions asked there.</p><form method="post" action="/materials/story" class="stack">${csrfField(ctx)}<label>Short name <input name="title" maxlength="${STORY_TITLE_LIMIT}" required></label><label>The story <textarea name="body" rows="6" maxlength="${STORY_BODY_LIMIT}" required>${p.answer}</textarea></label><div><button>Add story</button></div></form></details>` : ""}
</section>`;
}

export function practicePage(ctx: PageContext, d: PracticeData): string {
  const rated = (r: Rating) => d.list.filter((q) => d.done.get(q.key)?.rating === r).length;
  const due = d.list.filter((q) => { const p = d.done.get(q.key); return p?.rating && (p.due ?? "") <= d.today; }).length;
  const today = [...d.done.values()].filter((p) => p.practisedAt?.slice(0, 10) === d.today).length;
  const state = (q: PracticeQuestion) => {
    const p = d.done.get(q.key);
    return p?.rating ? html`<span class="badge hue" data-hue="${HUES[p.rating]}">${RATINGS[p.rating]}</span>` : html`<span class="badge">New</span>`;
  };
  const row = (q: PracticeQuestion) => html`<div class="item"><div class="g">${q.key === d.question?.key ? html`<b aria-current="true">${q.question}</b>` : html`<a class="title" href="${practiceLink({ q: q.key, job: d.job?.id })}">${q.question}</a>`}</div>${state(q)}</div>`;
  const body = html`<div class="cols side"><div>
${d.question
    ? current(ctx, d, d.question)
    : html`<section class="panel now"><h2 class="big">No questions left</h2><p>You asked not to see any of them again.</p></section>`}
</div><div>
${d.ahead.length ? html`<section class="panel"><h2>Coming up</h2>${d.ahead.map((i) => html`<div class="item"><div class="g"><a class="title" href="/job/${i.jobId}#talks">${i.company}</a><div class="s">${interviewWhen(i.at)}</div></div>${d.job?.id === i.jobId ? html`<span class="badge accent">Practising for it</span>` : html`<a class="button small" href="${practiceLink({ job: i.jobId })}">Practise for it</a>`}</div>`)}</section>` : ""}
<section class="panel"><h2>How you're doing</h2><p class="s">${[due ? `${due} to go over again` : "", ...(Object.keys(RATINGS) as Rating[]).reverse().map((r) => (rated(r) ? `${rated(r)} ${RATINGS[r].toLowerCase()}` : "")), today ? `${today} practised today` : ""].filter(Boolean).join(", ") || "Nothing practised yet"}.</p>
  ${d.list.slice(0, 8).map(row)}
  ${d.list.length > 8 ? html`<details><summary>${plural(d.list.length - 8, "more question")}</summary>${d.list.slice(8, 80).map(row)}</details>` : ""}
  ${d.hidden ? html`<form method="post" action="/practice" class="acts">${csrfField(ctx)}<button name="do" value="show" class="small ghost">Bring back ${plural(d.hidden, "hidden question")}</button></form>` : ""}</section>
<section class="panel"><h2>Add a question</h2><form method="post" action="/practice" class="stack">${csrfField(ctx)}${d.job ? html`<input type="hidden" name="job" value="${d.job.id}">` : ""}<label>The question <input name="question" maxlength="${QUESTION_LIMIT}" required></label><div><button name="do" value="add">Add it</button></div></form>
  <p class="s">Questions you write down after an interview come here on their own.</p></section>
</div></div>`;
  return layout(ctx, "Practise questions", body, {
    sub: d.job ? html`For <a href="/job/${d.job.id}#talks">${d.job.title}</a> at ${atEnd(d.job.company)}. <a href="/practice">All questions</a>` : "One at a time; the shaky ones come back sooner",
  });
}
