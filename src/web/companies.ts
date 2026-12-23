// Companies: who is hiring, who sponsors, whose board to follow, and the contact list behind referrals.

import { capExempt } from "../core/capexempt.ts";
import { filingText, placesStaff } from "../core/filings.ts";
import type { FilingSnapshot } from "../core/types.ts";
import type { SponsorLeader, TopFiler } from "../db/store.ts";
import type { PeopleTarget } from "../core/peopletoday.ts";
import { watchReason, type WatchSuggestion } from "../core/watch.ts";
import { html, type Raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";
import { capBadge, companyLink, findBoard } from "./views.ts";

export interface CompaniesData {
  needsSponsorship: boolean;
  companies: { company: string; open: number; fresh: number; best: number; tracked: number; sponsor: { year: number; initial: number; continuing: number } | null; sponsorName: string | null; filings: FilingSnapshot | null }[];
  leaders: SponsorLeader[];
  /** Employers filing visas for the user's titles that no job here comes from; undefined when filings are not loaded. */
  filers: TopFiler[] | undefined;
  h1bLoaded: boolean;
  knows: (company: string) => number;
  contactTotal: number;
  watch: WatchSuggestion[];
  watchIgnored: number;
  /** Companies being worked on through people, when the people pages are connected. */
  targets?: PeopleTarget[] | undefined;
  /** Busiest this week first, rather than best fit. */
  byFresh?: boolean | undefined;
}

const SHOWN = 400;

/** The employer by itself, for signs that need no posting. */
const alone = (company: string) => ({ company, title: "", description: "", visa: { status: "unknown" as const, evidence: [], everify: false } });

function watchPanel(ctx: PageContext, watch: WatchSuggestion[], ignored: number): Raw | string {
  if (!watch.length && !ignored) return "";
  return html`<section class="panel" id="watch">
  <h2>Worth following</h2>
  <p class="s">You applied, saved a job, know someone or have a strong match here, but the app doesn't check their own job board yet.</p>
  ${watch.length
    ? watch.map((s) => html`<div class="item"><div class="g"><strong>${s.company}</strong><div class="s">${watchReason(s)}</div></div>${findBoard(s.company)}
      <form method="post" action="/companies/watch" class="inline">${csrfField(ctx)}<input type="hidden" name="key" value="${s.key}"><button class="small ghost">Not this one</button></form></div>`)
    : html`<p class="muted">Nothing to suggest.</p>`}
  ${ignored ? html`<form method="post" action="/companies/watch">${csrfField(ctx)}<input type="hidden" name="action" value="reset"><button class="small ghost">Offer turned-down employers again (${ignored})</button></form>` : ""}
</section>`;
}

function visaCell(c: CompaniesData["companies"][number], loaded: boolean): Raw {
  if (!c.sponsor && !c.filings) return html`<span class="muted">${loaded ? "No record found" : "Not loaded"}</span>`;
  const old = c.sponsor ? html`<span title="H-1B approvals, ${c.sponsorName ?? ""}">FY${c.sponsor.year}: ${c.sponsor.initial} new · ${c.sponsor.continuing} cont.</span>` : "";
  if (!c.filings) return html`${old}`;
  return html`<span title="${filingText(c.filings)} (${c.filings.name})">FY${c.filings.year}: files for ${c.filings.hires.toLocaleString("en-US")} new</span>${old ? html`<div class="muted small">${old}</div>` : ""}`;
}

function hiringTable(d: CompaniesData, rows: CompaniesData["companies"], mark: boolean): Raw {
  return html`<div class="scroll"><table class="list"><thead><tr><th>Company</th><th>Open jobs</th><th>New this week</th><th>Best fit</th><th>Visas</th><th>You</th></tr></thead>
  ${rows.slice(0, SHOWN).map((c) => {
    const known = d.knows(c.company);
    return html`<tr><td>${companyLink(c.company)}${mark ? capBadge(alone(c.company)) : ""}</td><td>${c.open}</td><td>${c.fresh || html`<span class="muted">0</span>`}</td><td>${c.best}</td>
      <td>${visaCell(c, d.h1bLoaded || d.filers !== undefined)}</td>
      <td>${[known ? `You know ${known}` : "", c.tracked ? `${c.tracked} in Applications` : ""].filter(Boolean).join(", ")}</td></tr>`;
  })}</table></div>${rows.length > SHOWN ? html`<p class="muted small">The first ${SHOWN} of ${rows.length}. Use Find for the others.</p>` : ""}`;
}

export function companiesPage(ctx: PageContext, d: CompaniesData): string {
  const exempt = d.needsSponsorship ? d.companies.filter((c) => capExempt(alone(c.company))) : [];
  const body = html`<nav class="tabs" data-parts aria-label="Companies">
  ${d.targets?.length ? html`<a class="tab" href="#targets">Targets <span class="count">${d.targets.length}</span></a>` : ""}<a class="tab" href="#hiring">Hiring <span class="count">${d.companies.length}</span></a><a class="tab" href="#sponsors">H-1B sponsors</a>${d.needsSponsorship ? html`<a class="tab" href="#exempt">No lottery <span class="count">${exempt.length}</span></a>` : ""}<a class="tab" href="#contacts">Contacts <span class="count">${d.contactTotal}</span></a>
</nav>
${d.targets?.length
    ? html`<div class="part" id="targets"><section class="panel"><h2>Companies you are working on</h2><div class="scroll"><table class="list"><thead><tr><th>Company</th><th>Steps done</th><th>Next</th><th></th></tr></thead>
  ${d.targets.map((t) => html`<tr><td>${companyLink(t.company)}</td><td>${t.done} of ${t.of}</td><td>${t.next || html`<span class="muted">Nothing left</span>`}</td><td><a class="small" href="/people/${t.href}">Open in People</a></td></tr>`)}</table></div></section></div>`
    : ""}
<div class="part" id="hiring">
  ${watchPanel(ctx, d.watch, d.watchIgnored)}
  <section class="panel" id="hiring-list"><h2>Companies with open jobs <span class="count">${d.companies.length}</span></h2>${d.companies.length ? html`<p class="s">${d.byFresh ? html`Most new jobs this week first. <a href="/companies#hiring-list">Best fit first</a>` : html`Best fit first. <a href="/companies?sort=new#hiring-list">Most new jobs this week first</a>`}</p>` : ""}${d.companies.length ? hiringTable(d, d.companies, d.needsSponsorship) : html`<p class="muted">None yet. <a href="/sources">Add a job source</a> first.</p>`}</section>
</div>
<div class="part" id="sponsors">${d.filers
    ? html`<section class="panel"><h2>Sponsoring roles like yours <span class="count">${d.filers.length}</span></h2>
  ${d.filers.length
    ? html`<p class="muted small">Employers whose ${d.filers[0] ? `FY${d.filers[0].year}` : "newest"} visa filings bring someone in for one of your target titles, and that you see no jobs from. Follow their board to change that.</p>
    <table class="list compact"><thead><tr><th>Employer</th><th>To hire</th><th>All</th><th></th></tr></thead>${d.filers.map(
      (f) => html`<tr><td>${f.name}${placesStaff(f) ? html`<div class="muted small">Mostly places staff at other companies</div>` : ""}</td><td>${f.hires.toLocaleString("en-US")}</td><td>${f.n.toLocaleString("en-US")}</td>
        <td><a class="small" href="/sources?${new URLSearchParams({ discover: f.key }).toString()}">Find board</a></td></tr>`,
    )}</table>`
    : html`<p class="muted">Every employer filing for your titles already shows up in your jobs.</p>`}</section>`
    : ""}<section class="panel">
  <h2>Frequent sponsors you don't follow</h2>
  ${d.h1bLoaded
    ? d.leaders.length
      ? html`<p class="muted small">Tech and professional-services employers (NAICS 51 and 54) with the most new-employment H-1B approvals in the latest loaded year, minus companies you already see jobs from.</p>
        <table class="list compact"><thead><tr><th>Employer</th><th>New</th><th>Cont.</th><th></th></tr></thead>
        ${d.leaders.map((l) => html`<tr><td>${l.name}<div class="muted small">FY${l.year}${l.state ? ` · ${l.state}` : ""}</div></td><td>${l.initial}</td><td>${l.continuing}</td>
          <td><a class="small" href="/sources?${new URLSearchParams({ discover: l.key }).toString()}">Find board</a></td></tr>`)}</table>`
      : html`<p class="muted">Every frequent sponsor already shows up in your jobs.</p>`
    : html`<p class="muted">Load H-1B employer data on <a href="/sources">Job sources</a> to see which employers sponsor most.</p>`}
</section></div>
${d.needsSponsorship
    ? html`<div class="part" id="exempt"><section class="panel"><h2>May hire without the lottery</h2>
  <p class="muted small">Universities, related nonprofits and research organisations can file H-1B at any time of year. Judged from the name alone; confirm with the employer.</p>
  ${exempt.length ? hiringTable(d, exempt, false) : html`<p class="muted">None of the companies with open jobs looks like one.</p>`}</section></div>`
    : ""}
<div class="part" id="contacts"><section class="panel">
  <h2>Your contacts <span class="count">${d.contactTotal}</span></h2>
  <p class="muted small">Paste a CSV of people you know to see them on matching jobs, with a referral note to copy. From LinkedIn: Settings, Data privacy, Get a copy of your data, Connections; then paste the contents of <code>Connections.csv</code>. Any CSV with name and company columns works, as does a <code>job-autopilot-contacts/1</code> JSON export from a local networking tool: it puts people with recorded activity first, and replaces the whole list so anyone the tool leaves out is removed here too. Contacts stay in this computer's database and are never sent anywhere.</p>
  <form method="post" action="/contacts/import" class="stack">
    ${csrfField(ctx)}
    <label>CSV or JSON <textarea name="csv" rows="6" required placeholder="First Name,Last Name,URL,Email Address,Company,Position,Connected On"></textarea></label>
    <label class="small"><input type="checkbox" name="replace" value="yes"> Replace all contacts (otherwise a CSV adds to them)</label>
    <button>Import contacts</button>
  </form>
  ${d.contactTotal
    ? html`<form method="post" action="/contacts/remove" class="inline">${csrfField(ctx)}<label class="small"><input type="checkbox" name="confirm" value="yes" required> Remove all ${d.contactTotal} imported contacts</label> <button class="small ghost">Remove</button></form>`
    : ""}
</section></div>`;
  return layout(ctx, "Companies", body, { sub: "Who is hiring, and where you stand with them", actions: html`<a class="button" href="/sources">Follow a company</a>` });
}
