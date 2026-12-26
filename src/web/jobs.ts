// Jobs: the list with a reading pane beside it, and that pane on its own for the script to swap in.

import type { PlainKey } from "../core/plainsearch.ts";
import { agoText } from "../core/day.ts";
import { excerpt } from "../core/excerpt.ts";
import { keyPoints, roleText } from "../core/keypoints.ts";
import { payWords } from "../core/enrich.ts";
import { fitReasons, fitWord, stretchNote } from "../core/fitwords.ts";
import type { PassReason, PassTally } from "../core/passreasons.ts";
import { PASS_REASONS } from "../core/passreasons.ts";
import { alsoIn } from "../core/roles.ts";
import { ageDays } from "../core/score.ts";
import type { InboxSort } from "../core/search.ts";
import type { JobRecord, SavedSearch } from "../core/types.ts";
import type { IePermitsFound } from "../sources/iepermits.ts";
import type { UkSponsorFound } from "../sources/uksponsors.ts";
import { ieBadge } from "./postingextras.ts";
import type { VisaRoute } from "../core/countries.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { csrfField, fitRing, icon, layout, tabs, type PageContext } from "./layout.ts";
import {
  appliedBadge, capBadge, deadlineBadge, knowsBadge, officeNote, openingBadge, SORT_LABELS, stageBadge, startBadge, typeBadge, ukBadge, visaBadge,
} from "./views.ts";

export type JobsView = "new" | "know" | "visa" | "all" | "dismissed";

export interface JobsData {
  needsSponsorship: boolean;
  startBy?: string | undefined;
  /** Jobs left out of this view because their company is hidden. */
  hiddenByCompany: number;
  /** One posting per role, and the open postings of the same role by job id. */
  jobs: JobRecord[];
  roles: Map<number, JobRecord[]>;
  total: number;
  /** The longest the list may be this time. */
  most: number;
  views: Record<JobsView, number>;
  searches: { search: SavedSearch; count: number }[];
  activeSearch: SavedSearch | undefined;
  view: JobsView;
  text: string;
  /** What the filter box was understood to ask for, in words; empty for plain words only. */
  read: string[];
  /** When nothing matches: the same filter with some words looked for in the postings, and how many that finds. */
  wider: { words: string; text: string; count: number }[];
  /** One-tap filters: each writes its words into the filter box, or takes them out again. */
  quick: { label: string; key: PlainKey; on: boolean; text: string }[];
  sort: InboxSort;
  country: string;
  countries: { name: string; count: number }[];
  /** How working in the chosen country usually goes, when it is not one of the user's own. */
  route?: VisaRoute | undefined;
  duplicates: number;
  lastRefresh: string | undefined;
  /** Said when much of the last check failed. */
  missed: string | undefined;
  /** All jobs are being scored again right now. */
  rescoring: boolean;
  /** Jobs first seen after this time are marked new until the user marks them seen. */
  seenAt: string;
  /** New jobs that are likely fits, and every new one. */
  newSinceSeen: number;
  unseen: number;
  /** Jobs that match the filter but fit too weakly for this view. */
  weaker: number;
  /** What holds the weaker matches back. */
  heldBack: string;
  /** Likely fits outside the user's countries, left out until one is picked. */
  abroad: number;
  /** How many people the user knows at a company. */
  knows: (company: string) => number;
  ukSponsor: (company: string) => UkSponsorFound | null | undefined;
  iePermits: (company: string) => IePermitsFound | null | undefined;
  /** How many other roles at the job's employer are already tracked as applications. */
  appliedHere: (job: JobRecord) => number;
  passed: PassTally[];
  passReason: (jobId: number) => string | undefined;
}

/** How many jobs the list starts with and grows by, and where it stops. */
export const LIST_STEP = 100;
export const MOST_SHOWN = 500;

export interface PaneData {
  job: JobRecord;
  needsSponsorship: boolean;
  knows: number;
  /** The same role in other places. */
  places: JobRecord[];
  back: string;
}

const VIEW_LABELS: [JobsView, string][] = [
  ["new", "For you"],
  ["know", "I know someone"],
  ["visa", "Likely sponsors"],
];

const NUMBER = new Intl.NumberFormat("en-US");

export const hasPay = (job: JobRecord): boolean => job.salary != null && (job.salary.min != null || job.salary.max != null);

export const payText = (job: JobRecord): string => payWords(job.salary) || "Pay not stated";

/** Newer or older, in words. */
export function ageText(job: JobRecord): string {
  const d = ageDays(job);
  return d >= 999 ? "" : agoText(d);
}

export function reasonList(job: JobRecord, needsSponsorship: boolean, knows: number, most?: number): Raw {
  const reasons = fitReasons(job, { needsSponsorship, knows, ...(most ? { most } : {}) });
  return reasons.length ? html`<ul class="why">${reasons.map((r) => html`<li><span class="${r.ok ? "ok" : "no"}">${icon(r.ok ? "ok" : "no")}</span><span>${r.text}</span></li>`)}</ul>` : html`<p class="muted small">There is no posting text to score.</p>`;
}

/** A job in a short list. `also` names the role's other places. */
export const jobLine = (j: JobRecord, company: boolean, also = "") =>
  html`<div class="item">${fitRing(j.score)}<div class="g"><a class="title" href="/job/${j.id}">${j.title}</a><div class="s">${[company ? j.company : "", j.locationText, also, j.salary ? payText(j) : "", ageText(j)].filter(Boolean).join(" · ")}</div></div></div>`;

/** Links to the same role in other places. */
export function placesLine(places: JobRecord[]): Raw | string {
  if (!places.length) return "";
  const link = (j: JobRecord) => html`<a href="/job/${j.id}">${j.locationText || "Place not stated"}</a>`;
  const joined = (list: JobRecord[]) => list.map((j, n) => html`${n ? " · " : ""}${link(j)}`);
  return html`<div class="s">Same role in ${joined(places.slice(0, 6))}${places.length > 6 ? html`<details><summary>${places.length - 6} more</summary>${joined(places.slice(6))}</details>` : ""}</div>`;
}

/** The score's parts, one line each. */
export function breakdown(job: JobRecord): Raw | string {
  const sc = job.score;
  if (!sc) return "";
  return html`<details><summary>How the fit was worked out</summary><div class="scroll"><table class="breakdown compact">${sc.parts.map(
    (p) => html`<tr><th>${p.label}</th><td class="pts">${p.points}${p.max && p.points >= 0 ? `/${p.max}` : ""}</td>
      <td class="barcell">${p.max && p.points >= 0 ? html`<span class="bar"><span style="width:${(p.points / p.max) * 100}%"></span></span>` : html`<span class="bar neg"><span style="width:${Math.min(100, -p.points * 4)}%"></span></span>`}</td>
      <td class="muted">${p.detail}</td></tr>`,
  )}</table></div>
  ${sc.flags.length ? html`<div class="flags">${sc.flags.map((f) => html`<span class="flag">${f}</span>`)}</div>` : ""}</details>`;
}

/** Passing on a job, with one tap for why. */
export function passForm(ctx: PageContext, jobId: number, back: string, places = 0): Raw {
  return html`<details class="pass"><summary class="button">Not for me</summary><form method="post" action="/job/${jobId}/stage" class="box">${csrfField(ctx)}<input type="hidden" name="stage" value="dismissed"><input type="hidden" name="back" value="${back}">
    <b>What put you off?</b> <span class="s">One tap. Jobs keeps count and suggests what to change.</span>
    ${places ? html`<label class="check"><input type="checkbox" name="places" value="1"> Pass on the ${places === 1 ? "other place" : `${places} other places`} too</label>` : ""}
    <div class="chips">${PASS_REASONS.map((r: PassReason) => html`<button name="why" value="${r}">${r}</button>`)}</div></form></details>`;
}

/** What the work is and what they ask for, from the posting's own lists, with the whole text one tap away. */
export function aboutJob(job: JobRecord, most: number): Raw {
  if (!job.description) return html`<p class="muted small">There is no posting text.</p>`;
  const points = keyPoints(job.description);
  const list = (title: string, lines: string[], more: number) =>
    lines.length ? html`<div><h3>${title}</h3><ul class="points">${lines.map((l) => html`<li>${l}</li>`)}</ul>${more ? html`<p class="s">${more} more in the full posting</p>` : ""}</div>` : "";
  const about = points ? "" : excerpt(roleText(job.description), most);
  return html`${points ? html`<div class="keypoints">${list("What you'd do", points.work, points.moreWork)}${list("What they ask for", points.asks, points.moreAsks)}</div>` : html`<p class="desc">${about}</p>`}
    ${job.description.length > about.length ? html`<details><summary>Full posting</summary><div class="desc">${job.description}</div></details>` : ""}`;
}

export function jobPane(ctx: PageContext, d: PaneData): Raw {
  const j = d.job;
  const back = html`<input type="hidden" name="back" value="${d.back}">`;
  const act = (stage: string, label: string, cls: string, to = d.back) =>
    html`<form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="${to}"><button name="stage" value="${stage}" class="${cls}">${label}</button></form>`;
  return html`<div class="read-head"><div class="g"><h2 class="big">${j.title}</h2><p class="s">${j.company} · ${j.locationText || "Location not stated"} · ${payText(j)}</p></div>${fitRing(j.score, 54)}</div>
  <p class="s">${fitWord(j.score)}${j.stage ? html` · ${stageBadge(j.stage)}` : ""}</p>
  ${stretchNote(j.score) ? html`<p class="s">${stretchNote(j.score)}.</p>` : ""}
  ${placesLine(d.places)}
  ${reasonList(j, d.needsSponsorship, d.knows)}
  <div class="acts">
    ${!j.stage
      ? act("saved", "Save", "primary")
      : j.stage === "saved"
        ? act("applying", "Start applying", "primary", `/job/${j.id}#apply`)
        : j.stage === "dismissed"
          ? html`<form method="post" action="/job/${j.id}/stage" class="inline">${csrfField(ctx)}${back}<button name="stage" value="new" class="primary">Bring it back</button></form>`
          : ""}
    ${j.stage === "dismissed" ? "" : passForm(ctx, j.id, d.back, d.places.length)}
    <a class="button ghost open" href="/job/${j.id}">Open full page</a>
  </div>
  <h3>About the job</h3>
  ${aboutJob(j, 420)}
  ${breakdown(j)}
  ${j.url ? html`<p class="small"><a href="${safeUrl(j.url)}" target="_blank" rel="noopener noreferrer">Open the posting</a></p>` : ""}`;
}

/** A first name for a kept filter: its own words, short enough for a tab. */
export function tabName(text: string, country: string): string {
  const words = text.replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  const name = [words, country].filter(Boolean).join(", ");
  return name.length > 32 ? `${name.slice(0, 32).replace(/[\s,]+\S*$/, "")}` : name;
}

export function jobsPage(ctx: PageContext, d: JobsData): string {
  const keep: Record<string, string> = { ...(d.sort === "fit" ? {} : { sort: d.sort }), ...(d.country ? { country: d.country } : {}) };
  const link = (params: Record<string, string>) => `/?${new URLSearchParams({ ...params, ...keep })}`;
  const filtered = (q: string) => `/?${new URLSearchParams({ ...(d.activeSearch ? { search: String(d.activeSearch.id) } : {}), view: d.view, ...(q ? { q } : {}), ...keep })}`;
  const upTo = (most: number) => `/?${new URLSearchParams({ ...(d.activeSearch ? { search: String(d.activeSearch.id) } : {}), view: d.view, q: d.text, ...keep, ...(most > LIST_STEP ? { show: String(most) } : {}) })}`;
  const back = upTo(d.most);
  const tab = (view: JobsView, label: string) => ({ label, href: link({ view }), on: !d.activeSearch && d.view === view, count: d.views[view] });
  const checked = d.lastRefresh ? `checked ${sinceText(d.lastRefresh)}` : "never checked";
  const pill = (r: Raw | string) => (typeof r === "string" ? r : raw(r.value.replace(/^\s*·\s*/, "")));
  const first = d.jobs[0];
  const placesOf = (j: JobRecord) => (d.roles.get(j.id) ?? []).filter((r) => r.id !== j.id);
  const body = html`
${tabs([...VIEW_LABELS.map(([v, l]) => tab(v, l)), ...d.searches.filter((s) => s.search.enabled).map((s) => ({ label: s.search.name, href: link({ search: String(s.search.id), view: "new" }), on: d.activeSearch?.id === s.search.id, count: s.count })), tab("all", "All open"), tab("dismissed", "Not for me")], "Which jobs")}
<form class="filters" method="get" action="/">
  ${d.activeSearch ? html`<input type="hidden" name="search" value="${d.activeSearch.id}">` : ""}<input type="hidden" name="view" value="${d.view}">
  <select name="country" data-autosubmit aria-label="Country"><option value="">${d.abroad ? "Your countries" : "All countries"}</option>${d.countries.map((c) => html`<option value="${c.name}" ${raw(c.name === d.country ? "selected" : "")}>${c.name} (${c.count})</option>`)}</select>
  <select name="sort" data-autosubmit aria-label="Sort by">${SORT_LABELS.map(([v, l]) => html`<option value="${v}" ${raw(v === d.sort ? "selected" : "")}>${l}</option>`)}</select>
  <input type="search" name="q" value="${d.text}" placeholder="Try: remote, over 150k, this week, not senior" aria-label="Filter by title, company, place or plain words">
  <button>Filter</button>
  ${d.unseen ? html`<button class="ghost" form="seen">Mark all seen</button>` : ""}
</form>
<nav class="chips quick" aria-label="Quick filters">${d.quick.map((c) => html`<a class="chip ${c.on ? "on" : ""}" href="${filtered(c.text)}" ${raw(c.on ? 'aria-current="true"' : "")}>${c.label}</a>`)}</nav>
${d.read.length ? html`<p class="s read-as">Read as: ${d.read.join("; ")}. <a href="${filtered("")}">Clear</a></p>` : ""}
${(d.text.trim() || d.country) && d.view !== "dismissed" ? html`<details class="keep"><summary>Keep this filter as a tab</summary><form method="post" action="/searches/keep" class="row">${csrfField(ctx)}<input type="hidden" name="q" value="${d.text}"><input type="hidden" name="country" value="${d.country}">${d.activeSearch ? html`<input type="hidden" name="search" value="${d.activeSearch.id}">` : ""}<input name="name" required maxlength="80" aria-label="Name of the tab" placeholder="Name of the tab" value="${tabName(d.text, d.country)}"><button>Keep it</button><span class="s">It looks at every new job. Change or delete it on <a href="/searches">Searches</a>.</span></form></details>` : ""}
<form method="post" action="/inbox/seen" id="seen">${csrfField(ctx)}<input type="hidden" name="back" value="${back}"></form>
${d.missed ? html`<p class="warn small">${d.missed} <a href="/sources">Job sources</a></p>` : ""}
${d.rescoring ? html`<p class="muted small">Your jobs are being scored again, so this list can still change. Reload in a few seconds.</p>` : ""}
${d.route ? html`<section class="panel"><h2>Working in ${d.route.country}</h2><p>${d.route.text}</p><p class="s"><a href="${d.route.url}" target="_blank" rel="noopener noreferrer">${d.route.source}</a>. Rules change, so read the official page before you plan on it.</p></section>` : ""}
${d.view === "dismissed" && d.passed.length ? html`<section class="panel"><h2>What put you off</h2>${d.passed.map((p) => html`<div class="item"><div class="g"><b>${p.reason}</b> <span class="s">${p.count} job${p.count === 1 ? "" : "s"}</span>${p.advice ? html`<div class="s">${p.advice}</div>` : ""}</div>${p.advice ? html`<a class="button small" href="${p.href}">${p.label}</a>` : ""}</div>`)}</section>` : ""}
${d.hiddenByCompany ? html`<p class="muted small">${d.hiddenByCompany} job${d.hiddenByCompany === 1 ? "" : "s"} from <a href="/searches#hidden">hidden companies</a> not shown.</p>` : ""}
${!first
    ? html`${d.wider.length ? html`<p>No job here has all your words in its title, company or place. ${d.wider.map((w) => html`<a href="${filtered(w.text)}">${NUMBER.format(w.count)} mention${w.count === 1 ? "s" : ""} “${w.words}” in the posting</a>. `)}</p>` : ""}<p class="empty">${d.wider.length ? "Follow a link above, or clear the filter." : d.view === "dismissed" ? "Nothing here. Jobs you pass on are kept here, so you can bring them back." : d.weaker ? "No likely fits here right now." : d.views.all && (d.text || d.country || d.activeSearch || d.view !== "all") ? "No jobs match here. Try All open, or clear the filter." : html`No jobs yet. Add <a href="/sources">job sources</a>, say <a href="/profile">what you're looking for</a>, then press Refresh now.`}</p>`
    : html`<div class="jobs-split">
<div class="panel picks" data-picks data-back="${back}">${d.jobs.map((j, n) => {
        const known = d.knows(j.company);
        const why = d.view === "dismissed" ? d.passReason(j.id) : undefined;
        return html`<a class="pick ${j.score?.blocked ? "dim" : ""} ${n ? "" : "on"}" href="/job/${j.id}" data-job="${j.id}" ${raw(n && n % LIST_STEP === 0 ? `id="n${n}"` : "")}>${fitRing(j.score)}<span class="g"><span class="t">${j.title}</span><span class="s">${[j.company, j.locationText, alsoIn(placesOf(j), j.locationText), hasPay(j) ? payText(j) : "", ageText(j)].filter(Boolean).join(" · ")}</span><span class="pills">${j.firstSeen > d.seenAt ? html`<span class="badge accent">New</span>` : ""}${j.stage && j.stage !== "dismissed" ? stageBadge(j.stage) : ""}${visaBadge(j)}${ukBadge(j, d.ukSponsor)}${ieBadge(j, d.iePermits)}${pill(knowsBadge(known))}${j.stage ? "" : pill(appliedBadge(d.appliedHere(j)))}${pill(openingBadge(j))}${pill(typeBadge(j))}${pill(deadlineBadge(j))}${pill(startBadge(j, d.startBy))}${d.needsSponsorship ? pill(capBadge(j)) : ""}${officeNote(j)}${why ? html`<span class="badge">${why}</span>` : ""}</span></span></a>`;
      })}</div>
<div class="panel read" id="pane" aria-live="polite">${jobPane(ctx, { job: first, needsSponsorship: d.needsSponsorship, knows: d.knows(first.company), places: placesOf(first), back })}</div>
</div>
${d.total > d.jobs.length ? html`<p class="muted">Showing ${d.jobs.length} of ${NUMBER.format(d.total)}. ${d.most < MOST_SHOWN ? html`<a href="${upTo(d.most + LIST_STEP)}#n${d.jobs.length}">Show ${Math.min(LIST_STEP, d.total - d.jobs.length)} more</a>` : "Narrow with a tab or the filter."}</p>` : ""}
<p class="muted small keys">Keys: <kbd>J</kbd> and <kbd>K</kbd> move, <kbd>S</kbd> saves, <kbd>D</kbd> passes, <kbd>O</kbd> opens, <kbd>U</kbd> undoes.${d.duplicates ? ` ${d.duplicates} repeated posting${d.duplicates === 1 ? "" : "s"} merged.` : ""}</p>`}
${d.weaker ? html`<p class="muted">${NUMBER.format(d.weaker)} weaker match${d.weaker === 1 ? " is" : "es are"} in <a href="${link({ view: "all", ...(d.text ? { q: d.text } : {}) })}">All open</a>: ${d.heldBack}. <a href="/profile">Change what you're looking for</a></p>` : ""}
${d.abroad ? html`<p class="muted">${NUMBER.format(d.abroad)} more ${d.view === "new" ? `likely fit${d.abroad === 1 ? "" : "s"} ` : ""}${d.abroad === 1 ? "is" : "are"} outside your countries. Pick a country above to see them.</p>` : ""}`;
  const actions = html`${d.views.new ? html`<a class="button" href="/decide">Go one by one</a>` : ""}<a class="button" href="/jobs/add">Paste a job</a><form method="post" action="/refresh" class="inline">${csrfField(ctx)}<button ${raw(ctx.refreshing ? "disabled" : "")}>${ctx.refreshing ? "Refreshing…" : "Refresh now"}</button></form>`;
  return layout(ctx, "Jobs", body, { sub: `${d.newSinceSeen ? `${NUMBER.format(d.newSinceSeen)} new likely fit${d.newSinceSeen === 1 ? "" : "s"} since you last marked them seen` : d.unseen ? "No new likely fits since you last looked" : d.views.all ? "Nothing new since you last looked" : "No jobs yet"}, ${checked}`, actions });
}

export function sinceText(at: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** The form for a job found somewhere the app does not check. */
export function addJobPage(ctx: PageContext, given: { title: string; company: string; location: string; url: string; text: string; referrer?: string; referrerUrl?: string }, error?: string): string {
  const body = html`<section class="panel narrow">
  ${error ? html`<p class="warn">${error}</p>` : ""}
  <form method="post" action="/jobs/add" class="stack">${csrfField(ctx)}
    <label>Job title <input name="title" required maxlength="300" value="${given.title}"></label>
    <label>Company <input name="company" required maxlength="200" value="${given.company}"></label>
    <label>Place <input name="location" maxlength="200" value="${given.location}" placeholder="City, state or remote"></label>
    <label>Link to the posting <input name="url" type="url" maxlength="2000" value="${given.url}"></label>
    <label>The posting's text <textarea name="text" rows="14" maxlength="100000" placeholder="Paste the whole posting. The fit, visa wording and pay are read from it.">${given.text}</textarea></label>
    <details ${raw(given.referrer || given.referrerUrl ? "open" : "")}><summary>Someone offered a referral for it?</summary>
      <p class="s">For a post on LinkedIn or X, or one you found in a list of such posts like <a href="https://techreferrals.in" target="_blank" rel="noopener noreferrer">techreferrals.in</a> (mostly India). The job's page then has a message ready for them.</p>
      <label>Their name <input name="referrer" maxlength="120" value="${given.referrer ?? ""}"></label>
      <label>Link to their profile or post <input name="referrerUrl" type="url" maxlength="2000" value="${given.referrerUrl ?? ""}"></label></details>
    <div><button class="primary">Add and score it</button></div>
  </form>
  <p class="muted small">Saved on this computer only. The app does not open the link; it reads what you paste.</p></section>`;
  return layout(ctx, "Paste a job", body, { sub: "For a job you found somewhere the app doesn't check" });
}
