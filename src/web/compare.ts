// Compare: saved jobs side by side, on what is already known about each.

import { findBenefits } from "../core/benefits.ts";
import { findFunding } from "../core/funding.ts";
import { findInterviewSteps } from "../core/interviewsteps.ts";
import { findReportsTo } from "../core/team.ts";
import { daysUntil } from "../core/offers.ts";
import { dayText, localDay } from "../core/day.ts";
import { deadlineLabel, jobDeadline } from "../core/deadline.ts";
import { annualTop } from "../core/enrich.ts";
import { fitReasons, fitWord } from "../core/fitwords.ts";
import { findOfficeDays, officeDaysText } from "../core/requirements.ts";
import { inPersonInterview, payWithCommission } from "../core/reviewing.ts";
import { stillOpen } from "../core/stillopen.ts";
import type { JobRecord } from "../core/types.ts";
import { html, raw, type Raw } from "./html.ts";
import { ageText, payText } from "./jobs.ts";
import { fitRing, layout, type PageContext } from "./layout.ts";
import { companyLink, STAGE_LABELS, visaBadge, WORKPLACE_NAMES } from "./views.ts";

/** More columns than this cannot be read side by side. */
export const COMPARE_MOST = 4;

export interface CompareData {
  /** Every job that can be chosen, best fit first. */
  choices: JobRecord[];
  chosen: JobRecord[];
  needsSponsorship: boolean;
  knows: (company: string) => number;
}

/** The highest of the values, when there is more than one to beat. */
export function topOf(values: (number | undefined)[]): number | undefined {
  const known = values.filter((v): v is number => v !== undefined);
  const best = Math.max(...known);
  return known.length > 1 && known.some((v) => v < best) ? best : undefined;
}

export function comparePage(ctx: PageContext, d: CompareData): string {
  const ids = new Set(d.chosen.map((j) => j.id));
  const pay = d.chosen.map((j) => annualTop(j.salary));
  const topPay = topOf(pay);
  const topFit = topOf(d.chosen.map((j) => j.score?.total));
  const row = (label: string, cell: (j: JobRecord, n: number) => Raw | string) => html`<tr><th scope="row">${label}</th>${d.chosen.map((j, n) => html`<td>${cell(j, n)}</td>`)}</tr>`;
  const points = (j: JobRecord, ok: boolean) => {
    const r = fitReasons(j, { needsSponsorship: d.needsSponsorship, knows: d.knows(j.company), most: 8 }).filter((x) => x.ok === ok);
    return r.length ? html`<ul class="plain">${r.map((x) => html`<li>${x.text}</li>`)}</ul>` : html`<span class="muted">Nothing found</span>`;
  };
  const office = (j: JobRecord) => {
    const said = findOfficeDays(j.description);
    return j.remote ? "Remote" : said ? `${officeDaysText(said)} in office` : j.workplace ? WORKPLACE_NAMES[j.workplace] : "Not stated";
  };
  const deadline = (j: JobRecord) => {
    const by = jobDeadline(j);
    if (!by) return html`<span class="muted">None stated</span>`;
    const left = daysUntil(by.date, localDay());
    return `${dayText(by.date)}${left < 0 ? ", passed" : `, ${deadlineLabel(left).toLowerCase()}`}`;
  };
  const table = html`<section class="panel"><div class="scroll"><table class="compare">
  <thead><tr><th><span class="muted small">Job</span></th>${d.chosen.map((j) => html`<th scope="col"><a class="title" href="/job/${j.id}">${j.title}</a><div class="s">${companyLink(j.company)}</div></th>`)}</tr></thead>
  <tbody>
  ${row("Fit", (j) => html`<span class="fit-line">${fitRing(j.score)}<span>${fitWord(j.score)}${topFit !== undefined && j.score?.total === topFit ? html` <span class="badge accent">Best</span>` : ""}</span></span>`)}
  ${row("Pay", (j, n) => html`${payText(j)}${payWithCommission(j) ? ", with commission" : ""}${topPay !== undefined && pay[n] === topPay ? html` <span class="badge accent">Highest</span>` : ""}`)}
  ${row("Place", (j) => j.locationText || "Not stated")}
  ${row("Office", office)}
  ${row("Level", (j) => `${j.seniority === "unknown" ? "Not stated" : j.seniority[0]!.toUpperCase() + j.seniority.slice(1)}${j.minYears !== null ? `, ${j.minYears}+ years` : ""}`)}
  ${d.needsSponsorship ? row("Visa", (j) => visaBadge(j)) : ""}
  ${row("Benefits", (j) => findBenefits(j.description).map((b) => b.label).join(", ") || html`<span class="muted">None stated</span>`)}
  ${row("Interviews", (j) => {
    const s = findInterviewSteps(j.description);
    const inPerson = inPersonInterview(j.description) ? "may be in person" : "";
    if (!s) return inPerson ? "May be in person" : html`<span class="muted">Not described</span>`;
    return [s.steps.length ? `${s.steps.length} steps` : "Described", s.homework ? "with work on your own time" : "", inPerson].filter(Boolean).join(", ");
  })}
  ${row("Reports to", (j) => findReportsTo(j.description)?.who ?? html`<span class="muted">Not stated</span>`)}
  ${row("Company funding", (j) => findFunding(j.description)?.label ?? html`<span class="muted">Not stated</span>`)}
  ${row("People you know", (j) => String(d.knows(j.company) || "Nobody yet"))}
  ${row("Posted", (j) => ageText(j) || "Not stated")}
  ${row("Still open?", (j) => stillOpen(j, undefined)?.verdict ?? "Not known")}
  ${row("Apply by", deadline)}
  ${row("For it", (j) => points(j, true))}
  ${row("Against it", (j) => points(j, false))}
  ${row("Next", (j) => html`<a class="button small" href="/job/${j.id}#apply">${j.stage === "applying" ? "Finish applying" : "Apply"}</a>`)}
  </tbody></table></div></section>`;
  const body = html`${d.chosen.length > 1 ? table : html`<section class="panel"><h2>Pick two or more</h2><p class="s">${d.choices.length > 1 ? "Tick the jobs below, then press Compare." : "Save at least two jobs and they can be put side by side here."}</p>${d.choices.length > 1 ? "" : html`<div class="acts"><a class="button primary" href="/">Look at jobs</a></div>`}</section>`}
${d.choices.length > 1
    ? html`<details class="panel" ${raw(d.chosen.length > 1 ? "" : "open")}><summary>Choose which jobs (up to ${COMPARE_MOST})</summary><form method="get" action="/compare" class="stack">
    ${d.choices.map((j) => html`<label class="check"><input type="checkbox" name="job" value="${j.id}" ${raw(ids.has(j.id) ? "checked" : "")}> ${j.title} <span class="s">${j.company}${j.stage ? `, ${STAGE_LABELS[j.stage].toLowerCase()}` : ""}</span></label>`)}
    <button class="primary">Compare</button></form></details>`
    : ""}`;
  return layout(ctx, "Compare saved jobs", body, { sub: "Side by side, before you spend time on one", actions: html`<a class="button" href="/pipeline">Applications</a>` });
}
