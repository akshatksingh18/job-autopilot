// The Guide page and the checklist on Today, both from the user's own guide file.

import type { CheckItem, Guide, GuideSection } from "../core/guide.ts";
import { html, raw, safeUrl, type Raw } from "./html.ts";
import { csrfField, icon, layout, type PageContext } from "./layout.ts";
import { markdown } from "./markdown.ts";

export interface GuideData {
  guide: Guide | undefined;
  /** The sections that match the search, all of them without one. */
  shown: GuideSection[];
  section: GuideSection | undefined;
  query: string;
}

export function guidePage(ctx: PageContext, d: GuideData): string {
  const link = (s: GuideSection) => `/guide?${new URLSearchParams({ section: s.id, ...(d.query ? { q: d.query } : {}) })}`;
  const body = !d.guide
    ? html`<p class="empty">The guide file can't be read. Check <kbd>guide.files</kbd> in the app's config.json.</p>`
    : html`<form class="filters" method="get" action="/guide"><input type="search" name="q" value="${d.query}" placeholder="Search the guide" aria-label="Search the guide" maxlength="80"><button>Search</button></form>
${d.section
        ? html`<div class="guide"><nav class="toc" aria-label="Guide sections">${d.shown.map((s) => html`<a href="${link(s)}" class="${s === d.section ? "on" : ""}" ${raw(s === d.section ? 'aria-current="true"' : "")}>${s.name}</a>`)}</nav>
<section class="panel doc" data-mark="${d.query}"><h2>${d.section.name}</h2>${markdown(d.section.text, { links: "web" })}</section></div>`
        : html`<p class="empty">Nothing in the guide matches that. <a href="/guide">Show all of it</a>.</p>`}`;
  return layout(ctx, "Guide", body, { sub: "Read from your own guide file. Change the file and this page changes too." });
}

const items = (ctx: PageContext, list: CheckItem[], kind: "daily" | "once") =>
  list.map(
    (i) => html`<form method="post" action="/checklist" data-swap="#checklist">${csrfField(ctx)}<input type="hidden" name="kind" value="${kind}"><input type="hidden" name="key" value="${i.key}"><input type="hidden" name="on" value="${i.done ? "" : "1"}">
<button class="todo ${i.done ? "done" : ""}" role="checkbox" aria-checked="${i.done ? "true" : "false"}"><span class="tick">${i.done ? icon("ok") : ""}</span><span>${plainWords(i.text)}</span></button></form>
${i.sites.length && !i.done ? html`<p class="sites">${i.sites.map((s) => html`<a href="${safeUrl(s.url)}" target="_blank" rel="noopener noreferrer">${s.name}</a>`)}</p>` : ""}`,
  );

/** An item is one button, so links and marks in it become plain words. */
const plainWords = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`]/g, "");

export function checklist(ctx: PageContext, guide: Guide, open = false): Raw {
  const done = (list: CheckItem[]) => list.filter((i) => i.done).length;
  const { daily, once } = guide;
  if (!daily.length && !once.length) return html``;
  return html`<section class="panel" id="checklist" data-hue="progress"><h2>${daily.length ? "Daily checklist" : "Setup list"}</h2>
${daily.length ? html`<p class="s">${done(daily)} of ${daily.length} done today</p><div class="meter" aria-hidden="true"><i style="width:${Math.round((done(daily) / daily.length) * 100)}%"></i></div>${items(ctx, daily, "daily")}` : ""}
${once.length ? html`<details ${raw(open || !daily.length ? "open" : "")}><summary>One-time setup, ${done(once)} of ${once.length} done</summary>${items(ctx, once, "once")}</details>` : ""}
<p class="small"><a href="/guide">Open the guide</a></p></section>`;
}
