// Go through new jobs: one undecided job at a time, in rounds of ten, with a short summary at the end.

import type { RoundState } from "../core/decide.ts";
import { fitWord, stretchNote } from "../core/fitwords.ts";
import type { ExclusionSuggestion } from "../core/tuning.ts";
import type { JobRecord } from "../core/types.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { aboutJob, ageText, breakdown, passForm, payText, placesLine, reasonList } from "./jobs.ts";
import { csrfField, fitRing, layout, type PageContext } from "./layout.ts";
import { companyLink, deadlineBadge, visaBadge } from "./views.ts";

export interface DecideData {
  round: RoundState;
  /** Undecided likely fits beyond this round. */
  waiting: number;
  needsSponsorship: boolean;
  knows: (company: string) => number;
  /** The shown job's role in other places. */
  places: JobRecord[];
  /** Words the user keeps passing on, offered once the round is done. */
  suggestions: ExclusionSuggestion[];
  /** Every saved or started job, for the button to apply. */
  toApply: number;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function current(ctx: PageContext, d: DecideData, j: JobRecord): Raw {
  const deadline = deadlineBadge(j);
  return html`<section class="panel now" data-decide>
  <div class="read-head"><div class="g"><h2 class="big">${j.title}</h2><p class="s">${companyLink(j.company)} · ${[j.locationText || "Location not stated", payText(j), ageText(j)].filter(Boolean).join(" · ")}</p></div>${fitRing(j.score, 54)}</div>
  <p class="s">${fitWord(j.score)} · ${visaBadge(j)} ${typeof deadline === "string" ? deadline : raw(deadline.value.replace(/^\s*·\s*/, ""))}</p>
  ${stretchNote(j.score) ? html`<p class="s">${stretchNote(j.score)}.</p>` : ""}
  ${placesLine(d.places)}
  ${reasonList(j, d.needsSponsorship, d.knows(j.company))}
  <div class="acts">
    <form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/decide"><button name="stage" value="saved" class="primary">Save</button></form>
    ${passForm(ctx, j.id, "/decide", d.places.length)}
    <form method="post" action="/decide/later" class="inline">${csrfField(ctx)}<input type="hidden" name="job" value="${j.id}"><button data-later>Later</button></form>
    <a class="button ghost open" href="/job/${j.id}">Open full page</a>
  </div>
  <h3>About the job</h3>
  ${aboutJob(j, 600)}
  ${breakdown(j)}
  ${j.url ? html`<p class="small"><a href="${safeUrl(j.url)}" target="_blank" rel="noopener noreferrer">Open the posting</a></p>` : ""}
</section>`;
}

const chosen = (title: string, hue: string, jobs: JobRecord[]): Raw | string =>
  jobs.length ? html`<h3 data-hue="${hue}">${title} <span class="count">${jobs.length}</span></h3>${jobs.map((j) => html`<div class="item">${fitRing(j.score)}<div class="g"><a class="title" href="/job/${j.id}">${j.title}</a><div class="s">${j.company}</div></div></div>`)}` : "";

/** Words to mark down, each applied only by its button. */
function words(ctx: PageContext, suggestions: ExclusionSuggestion[]): Raw | string {
  if (!suggestions.length) return "";
  const button = (term: string, action: string, label: string, cls = "") =>
    html`<form method="post" action="/searches/suggest" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="/decide"><input type="hidden" name="term" value="${term}"><button name="action" value="${action}" class="small ${cls}">${label}</button></form>`;
  return html`<section class="panel" id="words"><h2>Fewer like these?</h2><p class="s">Words in jobs you keep passing on, and in none you kept. Lowering the score moves such jobs down the list.</p>
  ${suggestions.slice(0, 3).map((s) => html`<div class="item"><div class="g"><b>${s.term}</b><div class="s">Passed on ${plural(s.dismissed, "job")}, ${s.open} still waiting</div></div>${button(s.term, "avoid", "Lower their score")}${button(s.term, "ignore", "No", "ghost")}</div>`)}</section>`;
}

const again = (ctx: PageContext, waiting: number, primary: boolean): Raw | string =>
  waiting ? html`<form method="post" action="/decide/more" class="inline">${csrfField(ctx)}<button class="${primary ? "primary" : ""}">Go through ${Math.min(10, waiting)} more</button></form>` : "";

export function decidePage(ctx: PageContext, d: DecideData): string {
  const r = d.round;
  const done = r.of - r.left.length;
  const j = r.left[0];
  if (!r.of)
    return layout(ctx, "Go through new jobs", html`<section class="panel now"><h2 class="big">Nothing waiting for a decision</h2><p>New jobs that fit show up here after a refresh.</p><div class="acts"><a class="button primary" href="${d.toApply ? "/apply" : "/?view=all"}">${d.toApply ? `Apply to your ${plural(d.toApply, "saved job")}` : "See all open jobs"}</a></div></section>`, { sub: "One at a time, best fit first" });
  const meter = html`<div class="meter" role="img" aria-label="${done} of ${r.of} decided"><i style="width:${Math.round((done / r.of) * 100)}%"></i></div>`;
  const tally = [r.saved.length ? `${r.saved.length} saved` : "", r.passed.length ? `${r.passed.length} passed on` : "", r.later.length ? `${r.later.length} for later` : ""].filter(Boolean).join(", ");
  const body = j
    ? html`<div class="cols side"><div>${current(ctx, d, j)}
<p class="muted small keys">Keys: <kbd>S</kbd> saves, <kbd>D</kbd> passes, <kbd>→</kbd> leaves it for later, <kbd>O</kbd> opens it, <kbd>U</kbd> undoes.</p></div><div>
<section class="panel"><h2>This round</h2>${meter}<p class="s">${done} of ${r.of} decided${tally ? `: ${tally}` : ""}.</p>${d.waiting ? html`<p class="s">${plural(d.waiting, "more job")} waiting after these.</p>` : ""}</section>
${r.left.length > 1 ? html`<section class="panel"><h2>Next</h2>${r.left.slice(1).map((x) => html`<div class="item">${fitRing(x.score)}<div class="g"><a class="title" href="/job/${x.id}">${x.title}</a><div class="s">${x.company}${x.score?.stretch === undefined ? "" : " · worth a stretch"}</div></div></div>`)}</section>` : ""}
</div></div>`
    : html`<div class="${d.suggestions.length ? "cols side" : ""}"><div>
<section class="panel now"><h2 class="big">Round done: ${tally}</h2>
  <p>${r.saved.length ? "Apply while they are fresh: the page takes your saved jobs one at a time, with what each form asks for." : d.toApply ? "None saved this time. You still have saved jobs to apply to." : "None saved this time, which is a fine answer too."}</p>
  <div class="acts">${d.toApply ? html`<a class="button primary" href="/apply">Apply to your ${plural(d.toApply, "saved job")}</a>` : ""}${again(ctx, d.waiting, !d.toApply)}<a href="/">Back to Jobs</a></div>
  ${chosen("Saved", "saved", r.saved)}${chosen("For later", "applying", r.later)}
  ${r.later.length ? html`<p class="s">These come back in 3 days.</p>` : ""}
</section></div><div>${words(ctx, d.suggestions)}</div></div>`;
  return layout(ctx, "Go through new jobs", body, { sub: j ? `${done + 1} of ${r.of}` : "One at a time, best fit first" });
}
