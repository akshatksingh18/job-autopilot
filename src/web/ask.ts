// Ask Claude: questions about the job search, on a page of its own and in the drawer on every other page.

import { clockText } from "../core/day.ts";
import type { MadeChange } from "../ai/changes.ts";
import { html, raw, type Raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";
import { markdown } from "./markdown.ts";

export interface Suggestion {
  jobId: number;
  ask: string;
  done: string;
  state: "open" | "done" | "no" | "undone";
  /** The change it became, for Undo. */
  change?: number | undefined;
}

export interface AskTurn {
  id: number;
  question: string;
  /** Undefined while Claude is still answering. */
  answer?: string | undefined;
  failed?: boolean | undefined;
  /** What Claude looked at, in plain words. */
  looked: string[];
  suggestions: Suggestion[];
}

export interface AskData {
  turns: AskTurn[];
  /** Changes made from Claude Code that can still be taken back. */
  outside: MadeChange[];
  /** The job page the question comes from. */
  job?: { id: number; name: string } | undefined;
}

const SAMPLES = ["What should I do first today?", "Which new jobs fit me best, and why?", "Who do I know at companies that are hiring?", "Help me get ready for an interview"];
const JOB_SAMPLES = ["Is this job worth applying to?", "What is missing from my resume for this job?", "Who do I know there?", "What will they ask me in the interview?"];

const LOOKED: Record<string, string> = {
  find_jobs: "open jobs",
  read_job: "the posting",
  list_applications: "your applications",
  today: "Today",
  find_people: "your contacts",
  read_guide: "your guide",
  read_resume: "your resume",
};

/** The tools used, as plain words, each once. */
export const lookedAt = (tools: string[]): string[] => [...new Set(tools.flatMap((t) => (Object.hasOwn(LOOKED, t) ? [LOOKED[t]!] : [])))];

export function askPage(ctx: PageContext, d: AskData): string {
  const from = d.job ? html`<input type="hidden" name="from" value="/job/${d.job.id}">` : "";
  const act = (action: string, fields: Raw, buttons: Raw) => html`<form method="post" action="${action}" class="inline" data-swap="#ask">${csrfField(ctx)}${from}${fields}${buttons}</form>`;
  const suggestion = (t: AskTurn, s: Suggestion, n: number): Raw => {
    const which = html`<input type="hidden" name="turn" value="${t.id}"><input type="hidden" name="n" value="${n}">`;
    if (s.state === "open") return html`<div class="box"><p>${s.ask}</p><div class="acts">${act("/ask/do", which, html`<button class="primary" name="do" value="yes">Do it</button> <button class="ghost" name="do" value="no">Not now</button>`)}</div></div>`;
    if (s.state === "done") return html`<div class="box row between"><p>${s.done}</p>${act("/ask/do", which, html`<button class="small" name="do" value="undo">Undo</button>`)}</div>`;
    return html`<p class="s">${s.state === "no" ? "Not done" : "Taken back"}: ${s.done}</p>`;
  };
  const turn = (t: AskTurn) => html`<p class="me">${t.question}</p>
<div class="bot ${t.failed ? "warn" : ""}">${t.answer === undefined ? html`<p class="s">Claude is still answering. <a href="/ask">Look again</a>.</p>` : markdown(t.answer, { links: "app" })}
${t.suggestions.map((s, n) => suggestion(t, s, n))}
${t.looked.length ? html`<p class="look">Looked at ${t.looked.join(", ")}</p>` : ""}</div>`;
  const body = html`<div class="ask" id="ask" data-hue="claude">
<div class="msgs" aria-live="polite">${d.turns.length
    ? d.turns.map(turn)
    : html`<p>Ask about your jobs, applications, people or guide. For example:</p>
<div class="chips">${(d.job ? JOB_SAMPLES : SAMPLES).map((q) => act("/ask", html`<input type="hidden" name="q" value="${q}">`, html`<button>${q}</button>`))}</div>`}</div>
<form method="post" action="/ask" class="say" data-swap="#ask">${csrfField(ctx)}${from}
${d.job ? html`<p class="s">About: ${d.job.name}</p>` : ""}
<textarea name="q" rows="2" maxlength="2000" required placeholder="Ask anything about your job search" aria-label="Your question"></textarea>
<div class="acts"><button class="primary">Ask</button></div></form>
<div class="row between foot"><p class="small muted">Runs on your Claude subscription. It asks before changing anything, and never sends or applies for you.</p>${d.turns.length ? act("/ask/new", html``, html`<button class="small ghost">New chat</button>`) : ""}</div>
${d.outside.length
    ? html`<details><summary>Changed from Claude Code (${d.outside.length})</summary>${d.outside.map((c) => html`<div class="item"><div class="g"><a class="title" href="/job/${c.jobId}">${c.done}</a><div class="s">${clockText(c.at)}</div></div>${act("/ask/undo", html`<input type="hidden" name="change" value="${c.id}">`, html`<button class="small">Undo</button>`)}</div>`)}</details>`
    : ""}
</div>`;
  return layout(ctx, "Ask Claude", html`<section class="panel narrow">${raw(body.value)}</section>`);
}
