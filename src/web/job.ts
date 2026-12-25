// One job: overview, the four steps of applying, interviews, and notes. All four parts are in the page;
// the script shows one at a time, and without it they follow each other.

import { applicationAsks, coverTips } from "../core/asks.ts";
import { clockText, dayOf } from "../core/day.ts";
import { countriesOf } from "../core/places.ts";
import { fitWord, stretchNote } from "../core/fitwords.ts";
import type { OtherJobs } from "../core/similar.ts";
import type { StillOpen } from "../core/stillopen.ts";
import { wasSent } from "../core/preapply.ts";
import { atEnd } from "../core/text.ts";
import { STAGES, type JobRecord, type Stage } from "../core/types.ts";
import { exportRule } from "../core/visa.ts";
import { sourceName } from "../sources/ats.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { aiNote, hiringFacts, ieSection, inIreland, successPanel, teamFacts } from "./postingextras.ts";
import { aboutJob, ageText, breakdown, payText, placesLine, reasonList } from "./jobs.ts";
import { csrfField, fitRing, icon, layout, type PageContext } from "./layout.ts";
import {
  applyingFacts, benefitFacts, capFact, changesPanel, checksSection, commissionNote, companyLink, deadlineFact, endingSection, everifyNote, findBoard, h1bPaymentNote, historySection, interviewsSection, kitParts, muteLine,
  offerSection, payAskSection, paySection, peopleSection, refereeSection, referrerPart, requirementFacts, saidSection, sponsorSection, STAGE_LABELS, startFact, stepsPanel, levelFact, typeFacts, ukSection, visaBadge, workplaceFact,
  type JobData,
} from "./views.ts";

const PATH: [string, Stage[]][] = [
  ["Saved", ["saved", "applying"]],
  ["Applied", ["applied"]],
  ["Screening", ["screening"]],
  ["Interviewing", ["interviewing"]],
  ["Offer", ["offer", "accepted"]],
];

function stagePath(stage: Stage | undefined, events: JobData["events"]): Raw {
  const at = (s: string | undefined) => PATH.findIndex(([, stages]) => (stages as string[]).includes(s ?? ""));
  // An ended application still shows how far it got.
  const reached = at(stage) >= 0 ? at(stage) : stage ? Math.max(-1, ...events.map((e) => at(e.stage))) : -1;
  const ended = stage && at(stage) < 0 ? STAGE_LABELS[stage] : "";
  return html`<div class="path" role="img" aria-label="${ended || (reached >= 0 ? PATH[reached]![0] : "Not saved yet")}">${PATH.map(
    ([label], i) => html`${i ? raw("<i></i>") : ""}<div class="${i <= reached ? "on" : ""}"><span></span>${label}</div>`,
  )}${ended ? html`<i></i><div class="on"><span></span>${ended}</div>` : ""}</div>`;
}

const step = (n: number, title: string, state: "done" | "now" | "", body: Raw) =>
  html`<div class="step ${state}"><span class="num-dot">${n}</span><div class="g"><h2>${title}</h2>${body}</div></div>`;

function openPanel(o: StillOpen | undefined): Raw | string {
  if (!o) return "";
  return html`<section class="panel" id="open"><h2>Is it still open?</h2><p>${o.verdict}</p>
    <ul class="why">${o.signs.map((s) => html`<li><span class="${s.ok ? "ok" : "no"}">${icon(s.ok ? "ok" : "no")}</span><span>${s.text}</span></li>`)}</ul></section>`;
}

const jobLine = (j: JobRecord, company: boolean) =>
  html`<div class="item">${fitRing(j.score)}<div class="g"><a class="title" href="/job/${j.id}">${j.title}</a><div class="s">${[company ? j.company : "", j.locationText, j.salary ? payText(j) : "", ageText(j)].filter(Boolean).join(" · ")}</div></div></div>`;

/** Where to look next: the same work elsewhere, and the best of what else this company has. */
function othersPanel(j: JobRecord, all: OtherJobs, copies: JobRecord[]): Raw | string {
  const isNew = (x: JobRecord) => !copies.some((c) => c.id === x.id);
  const others = { ...all, similar: all.similar.filter(isNew), sameCompany: all.sameCompany.filter(isNew) };
  if (!copies.length && !others.similar.length && !others.sameCompany.length) return "";
  return html`<section class="panel" id="similar">
    ${copies.length ? html`<h2>Probably the same job</h2><p class="muted small">Nearly the same text under another company name or title. Apply through one only.</p>${copies.map((x) => jobLine(x, true))}` : ""}
    ${others.similar.length ? html`<h2>${j.closedAt ? "This one closed. Similar jobs still open" : "Similar jobs"}</h2>${others.similar.map((x) => jobLine(x, true))}` : ""}
    ${others.sameCompany.length ? html`<details ${raw(others.similar.length ? "" : "open")}><summary>Also open at ${j.company}</summary>${others.sameCompany.map((x) => jobLine(x, false))}</details>` : ""}
  </section>`;
}

export function jobPage(ctx: PageContext, d: JobData): string {
  const j = d.job;
  const id = j.id;
  const sc = j.score;
  const exportLine = exportRule(j.description);
  const stage = d.application?.stage;
  const sent = wasSent(d.application);
  const kit = kitParts(ctx, id, d.kit, sent, d.formAsked, coverTips(applicationAsks(j)), d.form);
  const form = j.applyUrl || j.url;
  const setStage = (to: string, label: string, back: string, cls = "") =>
    html`<form method="post" action="/job/${id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="${back}"><button name="stage" value="${to}" class="${cls}">${label}</button></form>`;

  const stageForm = html`<form method="post" action="/job/${id}/stage" class="stack">
      ${csrfField(ctx)}<input type="hidden" name="back" value="/job/${id}#notes">
      <label>Stage
        <select name="stage">
          <option value="new" ${raw(!d.application ? "selected" : "")}>New (not in Applications)</option>
          ${STAGES.map((st) => html`<option value="${st}" ${raw(stage === st ? "selected" : "")}>${STAGE_LABELS[st]}</option>`)}
        </select></label>
      <label>Note for this change <input name="note" maxlength="500"></label>
      <div><button>Update stage</button></div>
    </form>`;

  const resumeDone = d.kit.sent.some((s) => s.kind === "resume") || !!d.kit.outputs.tailor;
  const answersDone = !!d.kit.outputs.cover || !!d.kit.outputs.answers;
  const now = sent ? 0 : !resumeDone ? 2 : !answersDone ? 3 : 4;
  const at = (n: number, done: boolean) => (sent || done ? "done" : n === now ? "now" : "");

  const body = html`<article class="job">
${stagePath(stage, d.events)}
${d.changes && !d.changes.seen ? html`<p class="warn small">The posting <a href="#changed">changed since you applied</a>.</p>` : ""}
<nav class="tabs" aria-label="This job" data-parts><a class="tab" href="#overview">Overview</a><a class="tab" href="#apply">Apply</a><a class="tab" href="#talks">Interviews${d.interviews.length ? html` <span class="count">${d.interviews.length}</span>` : ""}</a><a class="tab" href="#notes">Notes and history</a></nav>

<div class="part" id="overview"><div class="cols side"><div>
  <section class="panel">
    <div class="read-head"><h2 class="g">Why it ${sc && sc.total >= 60 ? "fits" : "scored this way"}: ${sc?.total ?? "–"}/100 <span class="muted small">${fitWord(sc)}</span></h2>${fitRing(sc, 54)}</div>
    ${stretchNote(sc) ? html`<p class="s">${stretchNote(sc)}.</p>` : ""}
    ${placesLine(d.others.places)}
    ${sc ? html`${reasonList(j, d.needsSponsorship, d.contacts.length, 8)}${breakdown(j)}` : html`<p class="muted">${j.source === "import" ? "Imported from your own tracker. There is no posting text to score." : "Not scored yet."}</p>`}
  </section>
  <section class="panel">
    <h2>About the job</h2>
    ${aboutJob(j, 600)}
    <details open><summary>The facts</summary><dl class="facts">
      ${levelFact(j)}
      ${workplaceFact(j)}
      ${deadlineFact(j)}${startFact(j, d.startBy)}${applyingFacts(j)}${typeFacts(j)}${requirementFacts(j)}${teamFacts(j)}${benefitFacts(j)}${hiringFacts(j)}
      <dt>Reposts</dt><dd>${j.repostCount ? `Reposted ${j.repostCount} time(s) after closing` : "None seen"}</dd>
      <dt>Found through</dt><dd>${sourceName(j.source)}, first seen ${dayOf(j.firstSeen)}${j.closedAt ? html` · <b>closed ${dayOf(j.closedAt)}</b>` : ""}</dd>
    </dl></details>
    ${d.related.length ? html`<details><summary>Same role elsewhere (${d.related.length})</summary><ul class="related">${d.related.map((r) => html`<li><a href="/job/${r.id}">${sourceName(r.source)}</a> <span class="muted">${r.closedAt ? `closed ${dayOf(r.closedAt)}` : r.duplicateOf ? "duplicate" : "open"} · first seen ${dayOf(r.firstSeen)}</span></li>`)}</ul></details>` : ""}
    ${d.unwatchedFeed ? html`<p class="muted small">Found through a feed, and you don't watch ${j.company}'s own job board. ${findBoard(j.company)}</p>` : ""}
  </section>
  ${changesPanel(ctx, id, d.changes, d.keptDescription)}
  ${othersPanel(j, d.others, d.copies)}
</div><div>
  ${openPanel(d.stillOpen)}
  <section class="panel"><h2>Visa</h2>
    <p>${visaBadge(j)}</p>
    ${j.visa.evidence.length ? html`<ul class="quotes">${j.visa.evidence.map((e) => html`<li>“${e}”</li>`)}</ul>` : html`<p class="muted small">The posting does not say clearly whether they sponsor.</p>${exportLine ? html`<p class="muted small">It does have export rules, and ${exportLine.lists ? "anyone not on the list needs a government licence" : "some nationalities may need a government licence"}:</p><ul class="quotes"><li>“${exportLine.quote}”</li></ul>` : ""}`}
    ${d.needsSponsorship ? html`<dl class="facts">${capFact(j)}</dl>` : ""}
    ${d.prefersEVerify && j.country === "US" ? everifyNote(j) : ""}
    ${countriesOf(j.locationText).includes("United Kingdom") ? ukSection(d.uk) : ""}
    ${inIreland(j.locationText) ? ieSection(d.ie) : ""}
    <div class="scroll">${sponsorSection(ctx, id, d.sponsor)}</div>
    ${d.needsSponsorship && j.country === "US" ? h1bPaymentNote() : ""}
  </section>
  <section class="panel"><h2>Pay</h2>
    <p>${payText(j)}${j.salary ? html` <span class="muted small">(${j.salary.origin})</span>` : ""}</p>
    ${commissionNote(j)}
    <div class="scroll">${paySection(d.pay, d.needsSponsorship)}</div>
  </section>
  <section class="panel" id="people">${referrerPart(ctx, d)}${peopleSection(ctx, d) || html`<h3>People you know here</h3><p class="muted small">Nobody in your contacts works at ${atEnd(j.company)}.</p>`}</section>
</div></div></div>

<div class="part" id="apply"><section class="panel" id="kit">
  ${kit.intro}
  ${step(1, "Check it", at(1, true), html`${checksSection(d) || html`<p class="s">${sent ? "You applied to this one." : "Nothing to look at first."}</p>`}<details><summary>What it asks for</summary>${kit.requirements}</details>`)}
  ${step(2, "Fit your resume to it", at(2, resumeDone), kit.resume)}
  ${step(3, "Prepare your answers", at(3, answersDone), html`${aiNote(j)}${kit.cover}${kit.questions}`)}
  ${step(4, "Send it yourself", at(4, false), html`<p class="s">The app never sends anything. Fill in the form, press submit there, then say so here.</p>
    <div class="acts">${form ? html`<a class="button ${sent ? "" : "primary"}" href="${safeUrl(form)}" target="_blank" rel="noopener noreferrer">Open the form</a>` : ""}${sent ? "" : setStage("applied", "I sent it", `/job/${id}#notes`)}</div>
    ${kit.sent}`)}
</section></div>

<div class="part" id="talks"><div class="cols side"><div>
  ${stepsPanel(j)}
  ${successPanel(j)}
  <section class="panel">${interviewsSection(ctx, d)}</section>
  <section class="panel">${kit.prep}</section>
</div><div>
  <section class="panel">${d.application || d.said ? saidSection(ctx, d) : html`<p class="muted small">Save the job to note what a recruiter tells you.</p>`}${payAskSection(ctx, d)}</section>
  <section class="panel">${offerSection(ctx, d)}</section>
  ${wrap(refereeSection(ctx, d))}
</div></div></div>

<div class="part" id="notes"><div class="cols"><section class="panel">
  <h2>Notes</h2>
  <form method="post" action="/job/${id}/notes" class="stack">${csrfField(ctx)}
    <label>Notes <textarea name="notes" rows="6">${d.application?.notes ?? ""}</textarea></label>
    <label>Remind me on <input type="date" name="nextActionAt" value="${d.application?.nextActionAt?.slice(0, 10) ?? ""}"></label>
    <div><button>Save notes</button></div>
  </form>
  ${stageForm}
</section><section class="panel">
  <h2>What happened</h2>
  ${d.application ? html`<p class="small"><a href="/call/${id}">Call sheet</a>, for when they ring.</p>` : ""}
  ${d.events.length ? html`<ol class="timeline">${d.events.map((e) => html`<li><b>${STAGE_LABELS[e.stage as Stage] ?? e.stage}</b> <span class="muted">${clockText(e.at)}</span>${e.note ? html`<div>${e.note}</div>` : ""}</li>`)}</ol>` : html`<p class="muted small">Nothing yet.</p>`}
  ${endingSection(ctx, d)}
  ${historySection(d)}
</section></div></div>
</article>`;

  const actions = html`${sent || stage === "applying"
    ? ""
    : stage === "saved"
      ? setStage("applying", "Start applying", `/job/${id}#apply`, "primary")
      : stage === "dismissed"
        ? setStage("new", "Bring it back", `/job/${id}`, "primary")
        : setStage("saved", "Save", `/job/${id}`, "primary")}
  ${j.url ? html`<a class="button" href="${safeUrl(j.url)}" target="_blank" rel="noopener noreferrer">Open posting</a>` : ""}
  <details class="more"><summary class="button">More</summary><div class="menu-box"><a href="#notes">Move stage or set a reminder</a>${stage === "dismissed" || stage ? "" : setStage("dismissed", "Not for me", `/job/${id}`, "link")}${muteLine(ctx, j.company, d.muted ?? false, `/job/${id}`)}</div></details>`;
  return layout(ctx, j.title, body, { sub: html`${companyLink(j.company)} · ${j.locationText || "Location not stated"} · ${payText(j)}`, actions });
}

const wrap = (part: Raw | string) => (part ? html`<section class="panel">${part}</section>` : "");
