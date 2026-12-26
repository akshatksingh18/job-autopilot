// The page shell every screen shares: the menu, the page heading with Find and the call button, and small drawn parts.

import type { PageLink } from "../core/find.ts";
import { fitLevel } from "../core/fitwords.ts";
import { html, raw, type Raw } from "./html.ts";

export type Nav =
  | "today" | "inbox" | "job" | "pipeline" | "call" | "people" | "companies" | "insights" | "guide" | "find" | "ask"
  | "profile" | "materials" | "searches" | "sources" | "linkedin" | "backup";

export interface PageContext {
  csrf: string;
  nav: Nav;
  refreshing: boolean;
  flash?: string | undefined;
  /** The message is about a form that was not saved, so what was typed goes back into it. */
  refused?: boolean | undefined;
  /** The move an Undo button beside the message would take back. */
  undo?: number | undefined;
  /** Things waiting on each main page, shown beside its menu entry; 0 is left out. */
  counts?: Partial<Record<Section, number>> | undefined;
  /** Whether a people folder is connected, which adds the People page. */
  people?: boolean | undefined;
  /** Whether a guide file is set, which adds the Guide page. */
  guide?: boolean | undefined;
  /** Whether Claude is turned on, which adds the Ask Claude button. */
  ask?: boolean | undefined;
}

export type Section = "today" | "jobs" | "applications" | "people" | "companies" | "progress" | "guide" | "settings";

const MENU: [Section, string, string][] = [
  ["today", "Today", "/today"],
  ["jobs", "Jobs", "/"],
  ["applications", "Applications", "/pipeline"],
  ["people", "People", "/people"],
  ["companies", "Companies", "/companies"],
  ["progress", "Progress", "/insights"],
  ["guide", "Guide", "/guide"],
];

/** Words people look for a main page by. */
const ALSO: Partial<Record<Section, string>> = {
  today: "follow ups followups due reminders checklist weekly goal",
  jobs: "keyboard shortcuts keys filter",
  applications: "tracker pipeline applied interviews offers rejections follow ups followups",
  companies: "employers",
  progress: "statistics stats insights rates",
};

/** The main pages there are, given what is connected. */
const mainPages = (on: Pick<PageContext, "people" | "guide">) => MENU.filter(([key]) => (key !== "people" || on.people) && (key !== "guide" || on.guide));

const SECTION: Record<Nav, Section | undefined> = {
  today: "today",
  inbox: "jobs",
  job: "jobs",
  pipeline: "applications",
  call: undefined,
  find: undefined,
  ask: undefined,
  people: "people",
  companies: "companies",
  insights: "progress",
  guide: "guide",
  profile: "settings",
  materials: "settings",
  searches: "settings",
  sources: "settings",
  linkedin: "settings",
  backup: "settings",
};

const SETTINGS: [Nav, string, string][] = [
  ["profile", "You", "/profile"],
  ["materials", "Resume and answers", "/materials"],
  ["searches", "Searches", "/searches"],
  ["sources", "Job sources", "/sources"],
  ["linkedin", "People and LinkedIn data", "/settings/people"],
  ["backup", "Backup", "/settings/backup"],
];

/** Where the people pages keep their own settings, and their other parts, by the names their tabs carry. */
const PEOPLE_SETTINGS = "/people/#data";
const PEOPLE_PARTS: [string, string][] = [
  ["Follow-ups", "/people/#followups"],
  ["Find someone", "/people/#people"],
  ["Target companies", "/people/#companies"],
  ["Roles and referrals", "/people/#roles"],
];

/** The Settings tabs; with a people folder, its settings are one of them. */
const settingsLinks = (people: boolean | undefined): [Nav, string, string][] =>
  SETTINGS.map(([key, label, href]) => [key, label, key === "linkedin" && people ? PEOPLE_SETTINGS : href]);

/** Parts of pages, by their headings and the words people look for them by. */
const PARTS: PageLink[] = [
  { label: "What you're looking for", href: "/profile#wants", also: "job titles levels pay salary countries places remote preferences" },
  { label: "Your skills", href: "/profile#skills" },
  { label: "Permission to work", href: "/profile#permission", also: "visa sponsorship h1b opt start date" },
  { label: "Contact details for forms", href: "/profile#contact", also: "phone number email address links" },
  { label: "Light or dark", href: "/profile#appearance", also: "mode theme look colours colors appearance" },
  { label: "Master resume", href: "/materials#resume", also: "cv" },
  { label: "Your own cover letter", href: "/materials#letter" },
  { label: "Answer bank", href: "/materials#answers", also: "saved application answers questions" },
  { label: "Questions forms often ask", href: "/materials#common", also: "common application answers" },
  { label: "Interview stories", href: "/materials#stories", also: "star behavioural behavioral examples" },
  { label: "Hidden companies", href: "/searches#hidden", also: "hide mute block unhide" },
  { label: "Feeds", href: "/sources#feeds", also: "job sites websites" },
  { label: "Notifications", href: "/sources#notifications", also: "alerts" },
  { label: "Employer H-1B data", href: "/sources#h1b", also: "h1b sponsors sponsorship visa" },
  { label: "Employer visa filings", href: "/sources#visa-filings", also: "lca pay sponsorship h1b" },
  { label: "Update from an employer's email", href: "/pipeline#mail", also: "rejection reply paste message" },
  { label: "Import applications you tracked elsewhere", href: "/pipeline#import", also: "csv spreadsheet excel" },
  { label: "Take your applications with you", href: "/pipeline#take", also: "export download csv spreadsheet excel calendar" },
  { label: "Companies who may hire without the lottery", href: "/companies#exempt", also: "cap exempt h1b universities" },
  { label: "What employers ask for", href: "/insights#market", also: "skills demand market" },
  { label: "Skills postings ask that you lack", href: "/insights#gaps", also: "missing gaps learn" },
  { label: "Titles you may be missing", href: "/insights#titles" },
];

/** Every page, and part of one, a search can lead to. */
export function pageLinks(people: boolean, guide = false, ask = false): PageLink[] {
  return [
    ...mainPages({ people, guide }).map(([key, label, href]) => ({ label, href, ...(ALSO[key] ? { also: ALSO[key] } : {}) })),
    ...(ask ? [{ label: "Ask Claude", href: "/ask" }] : []),
    { label: "Go through new jobs", href: "/decide", also: "one by one" },
    { label: "Paste a job", href: "/jobs/add", also: "add new manually posting referral link" },
    { label: "Apply one by one", href: "/apply" },
    { label: "Practise interview questions", href: "/practice", also: "practice mock preparation prepare" },
    { label: "Compare offers", href: "/compare", also: "salary negotiation negotiate jobs side by side" },
    { label: "Employer calling", href: "/call" },
    { label: "References", href: "/references", also: "referees" },
    ...(people ? [...PEOPLE_PARTS.map(([label, href]) => ({ label: `People: ${label}`, href })), { label: "Settings: Contacts and people folder", href: "/settings/people" }] : []),
    ...settingsLinks(people).map(([, label, href]) => ({ label: `Settings: ${label}`, href })),
    ...PARTS,
  ];
}

const ICONS = {
  today: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>',
  jobs: '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>',
  applications: '<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M17 14c2.5.5 4 2.5 4 6"/>',
  companies: '<path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/>',
  progress: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  guide: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
  ask: '<path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  look: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  find: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
  call: '<path d="M5 4h4l2 5-3 2a11 11 0 005 5l2-3 5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z"/>',
  ok: '<path d="M5 12l5 5 9-10"/>',
  no: '<path d="M12 8v5M12 16.5v.1M12 3l9.5 17h-19z"/>',
} as const;

export const icon = (name: keyof typeof ICONS): Raw => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`);

export function csrfField(ctx: PageContext): Raw {
  return html`<input type="hidden" name="csrf" value="${ctx.csrf}">`;
}

/** A row of links that switch what the page shows. */
export function tabs(items: { label: string; href: string; on: boolean; count?: number | undefined }[], label: string): Raw {
  return html`<nav class="tabs" aria-label="${label}">${items.map(
    (t) => html`<a class="tab ${t.on ? "on" : ""}" href="${t.href}" ${raw(t.on ? 'aria-current="true"' : "")}>${t.label}${t.count === undefined ? "" : html` <span class="count">${t.count}</span>`}</a>`,
  )}</nav>`;
}

const arc = (r: number, share: number) => `${(Math.max(0, Math.min(1, share)) * 2 * Math.PI * r).toFixed(1)} 999`;

/** The fit score as a ring with its number, coloured by how good it is. */
export function fitRing(score: { total: number; blocked: boolean } | null, size = 44): Raw {
  if (!score) return html`<span class="badge">Not scored</span>`;
  return raw(
    `<svg class="fit ${fitLevel(score)}" width="${size}" height="${size}" viewBox="0 0 44 44" role="img" aria-label="Fit ${score.total} of 100"><circle class="track" cx="22" cy="22" r="18" fill="none" stroke-width="4"/><circle class="value" cx="22" cy="22" r="18" fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray="${arc(18, score.total / 100)}" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle">${score.total}</text></svg>`,
  );
}

/** Progress toward a number, as a ring. */
export function goalRing(n: number, goal: number): Raw {
  return raw(
    `<svg class="ring" width="84" height="84" viewBox="0 0 84 84" role="img" aria-label="${n} of ${goal}"><circle class="track" cx="42" cy="42" r="35" fill="none" stroke-width="8"/>${n ? `<circle class="value" cx="42" cy="42" r="35" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="${arc(35, n / goal)}" transform="rotate(-90 42 42)"/>` : ""}<text x="42" y="47" text-anchor="middle">${n}/${goal}</text></svg>`,
  );
}

export interface HeadOptions {
  /** The heading, when it differs from the window title. */
  heading?: string | undefined;
  /** One line under the heading. */
  sub?: string | Raw | undefined;
  /** Buttons for the page, before Find. */
  actions?: Raw | undefined;
}

/** The menu down the left side. */
function menu(ctx: PageContext): Raw {
  const section = SECTION[ctx.nav];
  const link = ([key, label, href]: [Section, string, string]) => {
    const n = ctx.counts?.[key] ?? 0;
    return html`<a href="${href}" title="${label}" data-section="${key}" data-hue="${key}" class="${key === section ? "on" : ""}" ${raw(key === section ? 'aria-current="page"' : "")}>${icon(key)}<span class="lbl">${label}</span>${n ? html`<span class="n">${n}</span>` : ""}</a>`;
  };
  return html`<nav class="menu" aria-label="Pages">
  <div class="brand"><button type="button" id="menusize" title="Smaller or larger menu" aria-label="Show menu names" aria-expanded="true">${icon("menu")}</button><a href="/today">Job Autopilot</a></div>
  ${mainPages(ctx).map(link)}
  <span class="gap"></span>
  <button type="button" id="look" title="Switch between light and dark">${icon("look")}<span class="lbl">Dark mode</span></button>
  ${link(["settings", "Settings", "/profile"])}
</nav>`;
}

const settingsTabs = (ctx: PageContext): Raw => tabs(settingsLinks(ctx.people).map(([key, label, href]) => ({ label, href, on: key === ctx.nav })), "Settings");

const SLOT = /<!--shell:([a-z]+)-->[\s\S]*?<!--\/shell-->/g;

/**
 * Puts this app's menu into the people pages, which mark the places for it. What stands between the marks is what
 * those pages show when opened on their own, and stays when this app has nothing for that place.
 */
export function withShell(page: string, ctx: PageContext): string {
  const slots: Record<string, Raw> = {
    menu: html`<link rel="stylesheet" href="/static/shell.css"><script src="/static/menu.js"></script>${menu(ctx)}`,
    settings: html`<div id="settingstabs" data-hue="settings" hidden>${settingsTabs({ ...ctx, nav: "linkedin" })}</div>`,
    mark: html`<span class="mark">${icon("people")}</span>`,
    actions: html`${ctx.ask ? html`<a class="button" href="/ask" title="Ask Claude"><span class="hued" data-hue="claude">${icon("ask")}</span><span class="lbl">Ask Claude</span></a> ` : ""}<a class="button" href="/call" title="Employer calling">${icon("call")}<span class="lbl">Employer calling</span></a>`,
  };
  return page.replace(SLOT, (own, name: string) => (Object.hasOwn(slots, name) ? slots[name]!.value : own));
}

export function layout(ctx: PageContext, title: string, body: Raw, head: HeadOptions = {}): string {
  const section = SECTION[ctx.nav];
  const settings = section === "settings";
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Job Autopilot</title>
<link rel="stylesheet" href="/static/app.css">
<link rel="stylesheet" href="/static/shell.css">
<script src="/static/menu.js"></script>
<script src="/static/app.js" defer></script>
</head>
<body>
<div class="app">
${menu(ctx)}
<main data-hue="${section ?? (ctx.nav === "ask" ? "claude" : "today")}">
<div class="tools">
  <form class="find" method="get" action="/find" role="search">${icon("find")}<input name="q" type="search" placeholder="Find a job, ${ctx.people ? "person " : "company "}or page" aria-label="Find" autocomplete="off" maxlength="80" data-find><div class="hits" hidden></div></form>
  ${ctx.ask && ctx.nav !== "ask" ? html`<a class="button" href="/ask" data-drawer="ask" title="Ask Claude"><span class="hued" data-hue="claude">${icon("ask")}</span><span class="lbl">Ask Claude</span></a>` : ""}
  <a class="button" href="/call" data-drawer title="Employer calling">${icon("call")}<span class="lbl">Employer calling</span></a>
</div>
<div class="head">
  <div class="g"><span class="mark">${icon(section ?? (ctx.nav === "call" ? "call" : ctx.nav === "ask" ? "ask" : "find"))}</span><div class="g"><h1>${head.heading ?? (settings ? "Settings" : title)}</h1>${head.sub ? html`<p>${head.sub}</p>` : ""}</div></div>
  ${head.actions ? html`<div class="does">${head.actions}</div>` : ""}
</div>
${ctx.flash ? html`<div class="flash" role="status"${raw(ctx.refused ? " data-refused" : "")}>${ctx.flash}${ctx.undo ? html` <form method="post" action="/undo" class="inline" id="undo">${csrfField(ctx)}<input type="hidden" name="move" value="${ctx.undo}"><button class="small">Undo</button></form>` : ""}</div>` : ""}
${settings ? settingsTabs(ctx) : ""}
<div id="content">${body}</div>
</main>
</div>
<aside class="drawer" id="drawer" data-hue="claude" role="dialog" aria-label="Details" hidden></aside>
</body>
</html>`.value;
}
