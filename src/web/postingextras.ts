// Parts of the job and company pages read from the posting's own words: rules on using AI, checks
// before starting, the team, funding and what success looks like. Also permits issued in Ireland.

import { aimedAtAi } from "../core/aimedatai.ts";
import { AI_USE_NAMES, findAiRules } from "../core/airules.ts";
import { countriesOf } from "../core/places.ts";
import { findFunding } from "../core/funding.ts";
import { findHireChecks, HIRE_CHECK_NAMES } from "../core/hirechecks.ts";
import { findSuccess } from "../core/success.ts";
import { findCompanySize, findReportsTo, findTeamSize } from "../core/team.ts";
import type { JobRecord } from "../core/types.ts";
import { iePermitsPage, type IePermitsFound } from "../sources/iepermits.ts";
import { html, type Raw } from "./html.ts";

const quote = (text: string) => html`<div class="muted small">“${text}”</div>`;

/** Who the role reports to, the team's size, the company's, and how the employer is funded. */
export function teamFacts(job: JobRecord): Raw {
  const boss = findReportsTo(job.description);
  const team = findTeamSize(job.description);
  const size = findCompanySize(job.description);
  const money = findFunding(job.description);
  return html`${boss ? html`<dt>Reports to</dt><dd>${boss.who}${quote(boss.quote)}</dd>` : ""}
    ${team ? html`<dt>${team.lead ? "Team to lead" : "Team"}</dt><dd>${team.size[0]!.toUpperCase()}${team.size.slice(1)} people${quote(team.quote)}</dd>` : ""}
    ${size && size.quote !== team?.quote ? html`<dt>Company size</dt><dd>${size.size} people${quote(size.quote)}</dd>` : ""}
    ${money ? html`<dt>Company funding</dt><dd>${money.label}${quote(money.quote)}</dd>` : ""}`;
}

/** What the employer says about AI in its hiring, and the checks an offer depends on. */
export function hiringFacts(job: JobRecord): Raw {
  const ai = findAiRules(job.description);
  const checks = findHireChecks(job.description);
  const aimed = aimedAtAi(job.description);
  return html`${aimed ? html`<dt>Written for AI tools</dt><dd>Part of this posting speaks to AI, often to spot automated applications${quote(aimed)}</dd>` : ""}${ai?.use ? html`<dt>Using AI to apply</dt><dd>${AI_USE_NAMES[ai.use.kind]}${quote(ai.use.quote)}</dd>` : ""}
    ${ai?.screening ? html`<dt>AI reads applications</dt><dd>They say they use it${quote(ai.screening.quote)}${ai.screening.optOut ? quote(ai.screening.optOut) : ""}</dd>` : ""}
    ${checks.length ? html`<dt>Before you start</dt><dd>${checks.map((c) => HIRE_CHECK_NAMES[c.kind]).join(", ")}${[...new Set(checks.map((c) => c.quote))].map(quote)}</dd>` : ""}`;
}

/** Beside the drafts Claude can write: this employer's own rule on that. */
export function aiNote(job: JobRecord): Raw | string {
  const aimed = aimedAtAi(job.description);
  const trap = aimed ? html`<p class="small warn">This posting has a line written for AI tools, often to spot automated applications. Read the draft closely and send only your own words. “${aimed}”</p>` : "";
  const use = findAiRules(job.description)?.use;
  if (!use || use.kind === "yes") return trap;
  const lead = use.kind === "no" ? "This employer does not allow AI in applications. Write these answers yourself." : use.kind === "limits" ? "This employer limits what AI may be used for." : "This employer has rules on using AI. Read them before you use a draft.";
  return html`${trap}<p class="small ${use.kind === "guide" ? "muted" : "warn"}">${lead} “${use.quote}”</p>`;
}

/** What the person should have done after some months, for the Interviews tab. */
export function successPanel(job: JobRecord): Raw | string {
  const s = findSuccess(job.description);
  if (!s) return "";
  return html`<section class="panel" id="success"><h2>What they will judge you on</h2>
    <p class="muted small">The posting calls this “${s.heading}”. Have an example ready for each.</p>
    ${s.goals.length > 1 ? html`<ul>${s.goals.map((g) => html`<li>${g}</li>`)}</ul>` : html`<p>${s.goals[0]!}</p>`}</section>`;
}

/** The first funding line and the first size among a company's open postings, for its page. */
export function companyWords(jobs: readonly JobRecord[]): Raw {
  const first = <T>(find: (description: string) => T | undefined): T | undefined => {
    for (const j of jobs) {
      const found = find(j.description);
      if (found) return found;
    }
    return undefined;
  };
  const line = (label: string, words: string) => html`<p class="small"><b>${label}.</b> <span class="muted">“${words}”</span></p>`;
  const money = first(findFunding);
  const size = first(findCompanySize);
  return html`${money ? line(money.label, money.quote) : ""}${size ? line(`${size.size} people`, size.quote) : ""}`;
}

export const inIreland = (locationText: string): boolean => countriesOf(locationText).includes("Ireland");

/** Shown beside Irish jobs only, and only for a sure match. */
export function ieBadge(job: JobRecord, find: (company: string) => IePermitsFound | null | undefined): Raw | string {
  if (!inIreland(job.locationText)) return "";
  const e = find(job.company);
  return e?.match === "exact" ? html` <span class="badge good" title="${e.permits} employment permits issued to ${e.name}, ${e.period}">Irish permits issued</span>` : "";
}

/** The employment permits Ireland issued to this employer, for an Irish job or a company with Irish openings. */
export function ieSection(e: IePermitsFound | null | undefined): Raw {
  const page = html`<a href="${iePermitsPage(Number(e?.period.slice(-4)) || new Date().getFullYear())}" target="_blank" rel="noopener noreferrer">Irish employment permit figures</a>`;
  if (e === undefined) return html`<h3>Work permits in Ireland</h3><p class="muted small">Load the ${page} on <a href="/sources">Sources</a> to see how many this employer was issued.</p>`;
  if (e === null) return html`<h3>Work permits in Ireland</h3><p class="muted small">Not found in the ${page} under this name. The legal name may differ, so ask them.</p>`;
  return html`<h3>Work permits in Ireland</h3>
    <p class="small"><b>${e.permits.toLocaleString("en-US")}</b> permit${e.permits === 1 ? "" : "s"} issued, ${e.period}, to ${e.match === "exact" ? html`<b>${e.name}</b>` : html`a similar name, <b>${e.name}</b>; check it is the same employer`}. From the ${page}.</p>
    <p class="muted small">This shows they have hired people who need a permit. It does not promise one for this job.</p>`;
}
