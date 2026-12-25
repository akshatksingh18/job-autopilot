// Apply one by one: the saved and started jobs in order, each with what its form needs on one page.

import type { Check } from "../core/preapply.ts";
import { going, inLine, MOST_TAILORED, type TailorEntry } from "../core/tailorqueue.ts";
import type { FillAnswer } from "../core/apply.ts";
import type { Connection } from "../core/contacts.ts";
import type { Contact, JobRecord } from "../core/types.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { ageText, payText } from "./jobs.ts";
import { csrfField, fitRing, layout, type PageContext } from "./layout.ts";
import { checkList, companyLink } from "./views.ts";

/** An application just marked as sent, and what helps it along. */
export interface JustSent {
  job: JobRecord;
  /** The day it comes back on Today, when one is set. */
  checkIn: string | null;
  people: Connection[];
  offeredBy: string | undefined;
  asked: boolean;
}

export interface ApplyRunData {
  sent?: JustSent | undefined;
  /** In the order to take them. */
  list: JobRecord[];
  job: JobRecord | undefined;
  checks: Check[];
  contact: Contact;
  /** Contact details the resume has and the profile lacks, by name. */
  inResume: string[];
  answers: FillAnswer[];
  /** Questions on this form without an answer yet, when the form was read ahead. */
  open: string[];
  /** Tailored resumes on disk for the job shown. */
  files: { pdf: boolean; source: boolean };
  /** The PDF beside the master resume: made after the resume's last change, or before it. */
  usual: "current" | "old" | undefined;
  /** The posting or the resume changed since it was tailored. */
  stale: boolean;
  /** Jobs that have a tailored resume. */
  tailored: Set<number>;
  queue: TailorEntry[];
  /** Why no resume can be tailored, when that is so. */
  cannotTailor: { text: string; href: string; label: string } | undefined;
}

const LABELS: [keyof Contact, string][] = [
  ["firstName", "First name"], ["lastName", "Last name"], ["email", "Email"], ["phone", "Phone"], ["linkedin", "LinkedIn"], ["github", "GitHub"], ["website", "Website"], ["location", "Location"],
  ["school", "School"], ["degree", "Degree"], ["major", "Field of study"], ["graduationDate", "Graduation"], ["currentCompany", "Current company"], ["currentTitle", "Current title"], ["startDate", "Start date"], ["noticePeriod", "Notice period"],
];

const copyRow = (label: string, value: string): Raw => html`<div class="copy-row"><span class="s">${label}</span><span class="v">${value}</span><button type="button" class="small" data-copy aria-label="Copy ${label}">Copy</button></div>`;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Where the resume of one job stands, in a word. */
function resumeState(d: ApplyRunData, id: number): string {
  const q = d.queue.find((e) => e.id === id);
  if (q?.state === "running") return "Tailoring now";
  if (q?.state === "waiting") return "Waiting to be tailored";
  return d.tailored.has(id) ? "Resume tailored" : q?.state === "failed" ? "Tailoring failed" : "";
}

function resumeStep(ctx: PageContext, d: ApplyRunData, j: JobRecord): Raw {
  const q = d.queue.find((e) => e.id === j.id);
  const busy = !!q && inLine(q);
  const has = d.files.pdf || d.files.source;
  return html`<div id="resume-state">${busy
    ? html`<p>${q!.state === "running" ? "Claude is tailoring your resume to this job. It takes a minute or two." : "Your resume for this job is waiting its turn."} You can carry on meanwhile.</p>`
    : has
      ? html`<p class="s">Your resume, tailored to this job. Read it once before you send it: <a href="/job/${j.id}#kit">see what changed</a>.${d.stale ? " Your resume or the posting changed since." : ""}</p>`
      : html`<p class="s">Not tailored to this job. Your usual resume works too.${d.usual === "old" ? " Its PDF is older than your last change to it, so make it again first." : ""}</p>`}
    ${q?.state === "failed" ? html`<p class="warn small">The last try failed: ${q.why || "no reason given"}</p>` : ""}
    <div class="acts">${d.files.pdf ? html`<a class="button" href="/job/${j.id}/tailored/pdf">Download PDF</a>` : d.files.source ? html`<a class="button" href="/job/${j.id}/tailored/source">Download it</a>` : d.usual && !busy ? html`<a class="button" href="/resume/pdf">Download your usual PDF</a>` : ""}
    ${busy || (has && !d.stale) || d.cannotTailor ? "" : html`<form method="post" action="/apply/tailor" class="inline">${csrfField(ctx)}<input type="hidden" name="job" value="${j.id}"><button>${has ? "Tailor it again" : "Tailor it with Claude"}</button></form>`}</div></div>`;
}

function tailorPanel(ctx: PageContext, d: ApplyRunData, at: JobRecord): Raw {
  const active = going(d.queue);
  const left = d.list.filter((j) => !j.score?.blocked && !d.tailored.has(j.id) && !d.queue.some((e) => e.id === j.id && inLine(e)));
  const done = d.queue.filter((e) => e.state === "done").length;
  const failed = d.queue.filter((e) => e.state === "failed").length;
  const ready = d.list.filter((j) => d.tailored.has(j.id)).length;
  const next = Math.min(left.length, MOST_TAILORED);
  return html`<section class="panel" id="tailoring" ${raw(active ? `data-watch="/apply/progress?job=${at.id}"` : "")}><h2>Resumes</h2>
    ${active
      ? html`<div class="meter" role="img" aria-label="${done + failed} of ${d.queue.length} finished"><i style="width:${Math.round(((done + failed) / d.queue.length) * 100)}%"></i></div>
        <p class="s">Tailoring ${plural(d.queue.length, "resume")}, ${done} done${failed ? `, ${failed} failed` : ""}. ${d.queue.length > 1 ? "They are made one after another while the app is open." : "It carries on while the app is open."}</p>
        ${d.queue.some((e) => e.state === "waiting") ? html`<form method="post" action="/apply/tailor" class="acts">${csrfField(ctx)}<input type="hidden" name="stop" value="1"><input type="hidden" name="at" value="${at.id}"><button class="small">Stop after this one</button></form>` : ""}`
      : html`<p class="s">${ready} of ${d.list.length} tailored to ${d.list.length === 1 ? "its" : "their"} job${failed ? `. ${failed} failed the last time` : ""}.</p>
        ${d.cannotTailor
          ? html`<p class="s">${d.cannotTailor.text} <a href="${d.cannotTailor.href}">${d.cannotTailor.label}</a></p>`
          : next
            ? html`<form method="post" action="/apply/tailor" class="acts">${csrfField(ctx)}<input type="hidden" name="at" value="${at.id}"><button>${next === 1 ? "Tailor the one left" : left.length > next ? `Tailor the next ${next}` : next === d.list.length ? `Tailor all ${next}` : `Tailor the other ${next}`}</button></form><p class="muted small">Runs in the background with your Claude subscription and counts toward its limits.</p>`
            : ""}`}</section>`;
}

const toApply = (d: ApplyRunData, at: JobRecord): Raw =>
  html`<section class="panel" id="to-apply"><h2>To apply <span class="count">${d.list.length}</span></h2>${d.list.slice(0, 30).map((x) => html`<div class="item">${fitRing(x.score)}<div class="g">${x.id === at.id ? html`<b aria-current="true">${x.title}</b>` : html`<a class="title" href="/apply?job=${x.id}">${x.title}</a>`}<div class="s">${[x.company, resumeState(d, x.id)].filter(Boolean).join(" · ")}</div></div></div>`)}${d.list.length > 30 ? html`<p class="muted small">and ${d.list.length - 30} more after these</p>` : ""}</section>`;

/** The parts that change while resumes are being tailored, for the open page to swap in. */
export const applyProgress = (ctx: PageContext, d: ApplyRunData): string => (d.job ? html`${resumeStep(ctx, d, d.job)}${tailorPanel(ctx, d, d.job)}${toApply(d, d.job)}`.value : "");

function sentPanel(s: JustSent): Raw {
  const who = s.offeredBy ?? s.people[0]?.name;
  const more = s.offeredBy ? s.people.length : s.people.length - 1;
  return html`<section class="panel" id="sent" data-hue="applied"><h2>Sent: ${s.job.title} at ${s.job.company}</h2>
  <p>${s.checkIn ? `If you hear nothing, it comes back on Today on ${s.checkIn} with a message to send.` : "It is in Applications now."}${who && !s.asked ? ` ${who}${more > 0 ? ` and ${more} other${more === 1 ? "" : "s"} you know` : ""} ${more > 0 ? "are" : "is"} worth a message today: some employers can still add a referral.` : ""}</p>
  <div class="acts">${who && !s.asked ? html`<a class="button" href="/job/${s.job.id}#people">Ask for a referral</a>` : ""}<a href="/job/${s.job.id}#notes">Its page</a></div></section>`;
}

export function applyRunPage(ctx: PageContext, d: ApplyRunData): string {
  const j = d.job;
  if (!j) {
    return layout(ctx, "Apply one by one", html`${d.sent ? sentPanel(d.sent) : ""}<section class="panel now"><h2 class="big">Nothing left to apply to</h2><p>Jobs you save show up here, one at a time, with everything their forms ask for.</p><div class="acts"><a class="button primary" href="/decide">Go through new jobs</a><a class="button" href="/pipeline">See your applications</a></div></section>`, { sub: "Your saved jobs, one at a time" });
  }
  const at = d.list.findIndex((x) => x.id === j.id);
  const later = d.list[(at + 1) % d.list.length]!;
  const next = later.id === j.id ? "/apply" : `/apply?job=${later.id}`;
  const form = j.applyUrl || j.url;
  const details = LABELS.flatMap(([k, label]) => (d.contact[k]?.trim() ? [copyRow(label, d.contact[k]!)] : []));
  const move = (stage: string, label: string, cls = "", back = next) => html`<form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="${back}"><button name="stage" value="${stage}" class="${cls}">${label}</button></form>`;
  const step = (n: number, title: string, body: Raw) => html`<div class="step"><span class="num-dot">${n}</span><div class="g"><h2>${title}</h2>${body}</div></div>`;
  const body = html`${d.sent ? sentPanel(d.sent) : ""}<div class="cols side"><div>
<section class="panel">
  <div class="read-head"><div class="g"><h2 class="big"><a class="title" href="/job/${j.id}">${j.title}</a></h2><p class="s">${companyLink(j.company)} · ${[j.locationText || "Location not stated", payText(j), ageText(j)].filter(Boolean).join(" · ")}</p></div>${fitRing(j.score, 54)}</div>
  ${step(1, "Check it", d.checks.length ? checkList(d.checks) : html`<p class="s">Nothing to look at first.</p>`)}
  ${step(2, "Get your resume", resumeStep(ctx, d, j))}
  ${step(3, "Fill in the form", html`<div class="acts">${form ? html`<a class="button primary" href="${safeUrl(form)}" target="_blank" rel="noopener noreferrer">Open the form</a>` : html`<span class="s">This job has no link. Open <a href="/job/${j.id}">its page</a>.</span>`}</div>
    <p class="s">It opens in a new tab. ${details.length ? "Copy what it asks for from here:" : ""}</p>
    ${details.length ? html`<div class="copies">${details}</div>` : ""}
    ${d.inResume.length
      ? html`<form method="post" action="/profile/from-resume" class="acts">${csrfField(ctx)}<input type="hidden" name="back" value="/apply?job=${j.id}"><span class="s">Your resume also has your ${d.inResume.join(", ")}.</span><button class="small">Add ${d.inResume.length === 1 ? "it" : "them"} here</button></form>`
      : details.length ? "" : html`<p class="s"><a href="/profile#contact">Add your contact details</a> and they are ready to copy here for every form.</p>`}
    ${d.open.length ? html`<p class="small">Its form also asks: ${d.open.map((q, i) => html`${i ? "; " : ""}“${q}”`)}. <a href="/job/${j.id}#form">Prepare an answer</a></p>` : ""}
    ${d.answers.length ? html`<details><summary>Your saved answers (${d.answers.length})</summary>${d.answers.map((a) => html`<div class="answer"><p class="t">${a.question}</p><div class="copy"><pre>${a.answer}</pre><button type="button" class="small" data-copy>Copy</button></div></div>`)}</details>` : ""}`)}
  ${step(4, "Say how it went", html`<p class="s">The app never sends anything. Press submit on their page, then come back here.</p><div class="acts">${move("applied", "I sent it", "primary", `${next}${next.includes("?") ? "&" : "?"}sent=${j.id}`)}${d.list.length > 1 ? html`<a class="button" href="${next}">Later</a>` : ""}${move("dismissed", "Not for me", "ghost")}<a href="/job/${j.id}#apply">Cover note and more</a></div>`)}
</section></div><div>
${tailorPanel(ctx, d, j)}
${toApply(d, j)}
</div></div>`;
  return layout(ctx, "Apply one by one", body, { sub: `${at + 1} of ${d.list.length} saved job${d.list.length === 1 ? "" : "s"}`, actions: d.list.length > 1 ? html`<a class="button" href="${next}">Next job</a>` : undefined });
}
