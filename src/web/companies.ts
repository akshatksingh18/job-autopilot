// Companies: who is hiring, who sponsors, whose board to follow, and the contact list behind referrals.

import { FIND_LIMIT, type FoundBoard } from "../boardfinder.ts";
import { PROOF_TEXT } from "../core/boardmatch.ts";
import { capExempt } from "../core/capexempt.ts";
import { filingText, placesStaff } from "../core/filings.ts";
import type { FilingSnapshot } from "../core/types.ts";
import type { SponsorLeader, TopFiler } from "../db/store.ts";
import type { PeopleTarget } from "../core/peopletoday.ts";
import { watchReason, type WatchSuggestion } from "../core/watch.ts";
import { boardPageUrl } from "../sources/ats.ts";
import { html, raw, type Raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";
import { capBadge, companyLink, findBoard } from "./views.ts";

export interface CompaniesData {
  needsSponsorship: boolean;
  companies: { company: string; open: number; fresh: number; best: number; tracked: number; sponsor: { year: number; initial: number; continuing: number } | null; sponsorName: string | null; filings: FilingSnapshot | null }[];
  leaders: SponsorLeader[];
  /** Employers filing visas for the user's titles that no job here comes from; undefined when filings are not loaded. */
  filers: TopFiler[] | undefined;
  /** The search for many employers' job boards: finds not followed yet, who had none, and who is left. */
  boards: { found: FoundBoard[]; none: ReadonlySet<string>; waiting: number; looking?: { done: number; of: number; found: number } | undefined };
  h1bLoaded: boolean;
  knows: (company: string) => number;
  contactTotal: number;
  watch: WatchSuggestion[];
  watchIgnored: number;
  /** Companies being worked on through people, when the people pages are connected. */
  targets?: PeopleTarget[] | undefined;
  /** Busiest this week first, rather than best fit. */
  byFresh?: boolean | undefined;
  /** Every company with open jobs, not only the first ones. */
  all?: boolean | undefined;
}

const SHOWN = 50;
/** Suggestions shown before the rest is folded away. */
const WATCH_FIRST = 5;

/** The employer by itself, for signs that need no posting. */
const alone = (company: string) => ({ company, title: "", description: "", visa: { status: "unknown" as const, evidence: [], everify: false } });

function watchPanel(ctx: PageContext, watch: WatchSuggestion[], ignored: number, waiting: number): Raw | string {
  if (!watch.length && !ignored) return "";
  const row = (s: WatchSuggestion) => html`<div class="item"><div class="g"><strong>${s.company}</strong><div class="s">${watchReason(s)}</div></div><div class="both">${findBoard(s.company)}
      <form method="post" action="/companies/watch" class="inline">${csrfField(ctx)}<input type="hidden" name="key" value="${s.key}"><button class="small ghost">Not this one</button></form></div></div>`;
  const rest = watch.slice(WATCH_FIRST);
  return html`<section class="panel" id="watch">
  <h2>Worth following</h2>
  <p class="s">You applied, saved a job, know someone or have a strong match here, but the app doesn't check their own job board yet.${waiting ? html` <a href="#sponsors">Look for all their boards at once</a>` : ""}</p>
  ${watch.length
    ? html`${watch.slice(0, WATCH_FIRST).map(row)}${rest.length ? html`<details><summary>${rest.length} more</summary>${rest.map(row)}</details>` : ""}`
    : html`<p class="muted">Nothing to suggest.</p>`}
  ${ignored ? html`<form method="post" action="/companies/watch">${csrfField(ctx)}<input type="hidden" name="action" value="reset"><button class="small ghost">Offer turned-down employers again (${ignored})</button></form>` : ""}
</section>`;
}

/** Ticked ones are followed together; a board proved by its name alone, or with nothing that fits, starts unticked. */
function boardsPanel(ctx: PageContext, b: CompaniesData["boards"]): Raw | string {
  if (!b.found.length && !b.waiting && !b.looking) return "";
  const fitting = b.found.filter((f) => f.board.fits);
  const others = b.found.filter((f) => !f.board.fits);
  const rows = (list: FoundBoard[]) => list.map(
    ({ key, name, hires, board }) => html`<div class="item"><div class="g"><label class="check"><input type="checkbox" name="follow" value="${key}" ${raw(board.fits && board.proof !== "name" ? "checked" : "")}> <strong>${board.company}</strong></label>
      <div>${board.fits ? `${board.fits} of ${board.jobs.toLocaleString("en-US")} open jobs likely fit, best: ${board.bestTitle} (${board.bestScore})` : `${board.jobs.toLocaleString("en-US")} open jobs`}</div>
      <div class="s">${hires ? `${name} made ${hires.toLocaleString("en-US")} visa ${hires === 1 ? "filing" : "filings"} to hire for your titles. ` : ""}<a href="${boardPageUrl(board)}" target="_blank" rel="noreferrer">See the board</a>: ${PROOF_TEXT[board.proof]}.</div></div>
      <button class="small ghost" name="refuse" value="${key}" aria-label="Not ${name}'s board">Not them</button></div>`,
  );
  return html`<section class="panel" id="boards"><h2>Job boards you could follow${b.found.length ? html` <span class="count">${b.found.length}</span>` : ""}</h2>
  ${b.found.length
    ? html`<form method="post" action="/companies/boards">${csrfField(ctx)}
    <p class="s">These employers have a job board the app can read. Untick any you don't want; jobs come in only from boards you follow.</p>
    <p><button class="primary" name="go" value="1">Follow the ticked boards</button></p>
    ${rows(fitting)}
    ${others.length ? html`<details><summary>${others.length} with nothing for you right now</summary>${rows(others)}</details>` : ""}
    </form>`
    : ""}
  ${b.looking
    ? html`<p>Looking up employers: ${b.looking.done} of ${b.looking.of} done, ${b.looking.found} found. Reload to see more.</p>`
    : b.waiting
      ? html`<p class="s">${b.waiting.toLocaleString("en-US")} ${b.found.length ? "more " : ""}employers sponsor roles like yours or are worth following. Looking them up takes a minute or two and sends only their names, to Greenhouse, Lever, Ashby and SmartRecruiters.</p>
      <form method="post" action="/companies/boards/find">${csrfField(ctx)}<button>Look up ${b.waiting > FIND_LIMIT ? `the next ${FIND_LIMIT}` : "all of them"}</button></form>`
      : ""}
</section>`;
}

function visaCell(c: CompaniesData["companies"][number], loaded: boolean): Raw {
  if (!c.sponsor && !c.filings) return html`<span class="muted">${loaded ? "No record found" : "Not loaded"}</span>`;
  const old = c.sponsor ? html`<span title="H-1B approvals, ${c.sponsorName ?? ""}">Approved in FY${c.sponsor.year}: ${c.sponsor.initial} new, ${c.sponsor.continuing} continuing</span>` : "";
  if (!c.filings) return html`${old}`;
  return html`<span title="${filingText(c.filings)} (${c.filings.name})">${c.filings.hires ? `Filed to hire ${c.filings.hires.toLocaleString("en-US")} in FY${c.filings.year}` : `Filed in FY${c.filings.year}, not for new hires`}</span>${old ? html`<div class="muted small">${old}</div>` : ""}`;
}

function hiringTable(d: CompaniesData, rows: CompaniesData["companies"], mark: boolean, all = ""): Raw {
  const shown = all ? rows.slice(0, SHOWN) : rows;
  return html`<div class="scroll"><table class="list"><thead><tr><th>Company</th><th>Open jobs</th><th>New this week</th><th>Best fit</th><th>H-1B visas</th><th>You</th></tr></thead>
  ${shown.map((c) => {
    const known = d.knows(c.company);
    return html`<tr><td>${companyLink(c.company)}${mark ? capBadge(alone(c.company)) : ""}</td><td>${c.open}</td><td>${c.fresh || html`<span class="muted">0</span>`}</td><td>${c.best || html`<span class="muted">–</span>`}</td>
      <td>${visaCell(c, d.h1bLoaded || d.filers !== undefined)}</td>
      <td>${[known ? `You know ${known}` : "", c.tracked ? `${c.tracked} in Applications` : ""].filter(Boolean).join(", ")}</td></tr>`;
  })}</table></div>${rows.length > shown.length ? html`<p class="s">The first ${SHOWN} of ${rows.length}. <a href="${all}">Show all</a>, or type a name in Find.</p>` : ""}`;
}

export function companiesPage(ctx: PageContext, d: CompaniesData): string {
  const exempt = d.needsSponsorship ? d.companies.filter((c) => capExempt(alone(c.company))) : [];
  const body = html`<nav class="tabs" data-parts aria-label="Companies">
  ${d.targets?.length ? html`<a class="tab" href="#targets">Targets <span class="count">${d.targets.length}</span></a>` : ""}<a class="tab" href="#hiring">Hiring <span class="count">${d.companies.length}</span></a><a class="tab" href="#sponsors">H-1B sponsors${d.boards.found.length ? html` <span class="count">${d.boards.found.length}</span>` : ""}</a>${d.needsSponsorship ? html`<a class="tab" href="#exempt">No lottery <span class="count">${exempt.length}</span></a>` : ""}<a class="tab" href="#contacts">Contacts <span class="count">${d.contactTotal}</span></a>
</nav>
${d.targets?.length
    ? html`<div class="part" id="targets"><section class="panel"><h2>Companies you are working on</h2><div class="scroll"><table class="list"><thead><tr><th>Company</th><th>Steps done</th><th>Next</th><th></th></tr></thead>
  ${d.targets.map((t) => html`<tr><td>${companyLink(t.company)}</td><td>${t.done} of ${t.of}</td><td>${t.next || html`<span class="muted">Nothing left</span>`}</td><td><a class="small" href="/people/${t.href}">Open in People</a></td></tr>`)}</table></div></section></div>`
    : ""}
<div class="part" id="hiring">
  ${watchPanel(ctx, d.watch, d.watchIgnored, d.boards.waiting)}
  <section class="panel" id="hiring-list"><h2>Companies with open jobs <span class="count">${d.companies.length}</span></h2>${d.companies.length ? html`<p class="s">${d.byFresh ? html`Most new jobs this week first. <a href="/companies#hiring-list">Best fit first</a>` : html`Best fit first. <a href="/companies?sort=new#hiring-list">Most new jobs this week first</a>`}</p>` : ""}${d.companies.length ? hiringTable(d, d.companies, d.needsSponsorship, d.all ? "" : `/companies?all=1${d.byFresh ? "&sort=new" : ""}#hiring-list`) : html`<p class="muted">None yet. <a href="/sources">Add a job source</a> first.</p>`}</section>
</div>
<div class="part" id="sponsors">${boardsPanel(ctx, d.boards)}${d.filers
    ? html`<section class="panel"><h2>Sponsoring roles like yours <span class="count">${d.filers.length}</span></h2>
  ${d.filers.length
    ? html`<p class="muted small">Employers whose ${d.filers[0] ? `FY${d.filers[0].year}` : "newest"} visa filings bring someone in for one of your target titles, and that you see no jobs from. Follow their board to change that.</p>
    <table class="list compact"><thead><tr><th>Employer</th><th>To hire</th><th>All</th><th></th></tr></thead>${d.filers.map(
      (f) => html`<tr><td>${f.name}${placesStaff(f) ? html`<div class="muted small">Mostly places staff at other companies</div>` : ""}</td><td>${f.hires.toLocaleString("en-US")}</td><td>${f.n.toLocaleString("en-US")}</td>
        <td>${d.boards.found.some((b) => b.key === f.key) ? html`<span class="muted small">Board found, above</span>` : d.boards.none.has(f.key) ? html`<span class="muted small">No board found</span>` : findBoard(f.key)}</td></tr>`,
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
  ${ctx.people
    ? html`<p>${d.contactTotal ? "The people in your LinkedIn data, matched to the companies in your jobs." : "Nobody yet. The list fills itself once People has your LinkedIn data."}</p>
  <p class="muted small">It fills itself from <a href="/people/#people">People</a> and follows what you change there. Someone you mute is left out, and your notes stay there. For newer connections, <a href="/people/#data">bring in a fresh LinkedIn export</a>.</p>`
    : contactForms(ctx, d.contactTotal)}
</section></div>`;
  return layout(ctx, "Companies", body, { sub: "Who is hiring, and where you stand with them", actions: html`<a class="button" href="/sources">Follow a company</a>` });
}

/** For an app without the people pages: contacts pasted in by hand. */
function contactForms(ctx: PageContext, total: number): Raw {
  return html`
  <p class="muted small">Paste a CSV of people you know to see them on matching jobs, with a referral note to copy. From LinkedIn: Settings, Data privacy, Get a copy of your data, Connections; then paste the contents of <code>Connections.csv</code>. Any CSV with name and company columns works, as does a <code>job-autopilot-contacts/1</code> JSON export from a local networking tool: it puts people with recorded activity first, and replaces the whole list so anyone the tool leaves out is removed here too. Contacts stay in this computer's database and are never sent anywhere.</p>
  <form method="post" action="/contacts/import" class="stack">
    ${csrfField(ctx)}
    <label>CSV or JSON <textarea name="csv" rows="6" required placeholder="First Name,Last Name,URL,Email Address,Company,Position,Connected On"></textarea></label>
    <label class="small"><input type="checkbox" name="replace" value="yes"> Replace all contacts (otherwise a CSV adds to them)</label>
    <button>Import contacts</button>
  </form>
  ${total
    ? html`<form method="post" action="/contacts/remove" class="inline">${csrfField(ctx)}<label class="small"><input type="checkbox" name="confirm" value="yes" required> Remove all ${total} imported contacts</label> <button class="small ghost">Remove</button></form>`
    : ""}`;
}
