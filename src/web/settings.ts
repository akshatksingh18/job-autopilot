// Small pages of Settings, and the results page behind the Find box.

import { DAILY_KEPT } from "../backup.ts";
import { PERSONAL_KEPT } from "../personalcopy.ts";
import type { Hit } from "../core/find.ts";
import { html, raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";

export function findPage(ctx: PageContext, query: string, hits: Hit[]): string {
  const body = hits.length
    ? html`<section class="panel">${hits.map((h) => html`<div class="item"><div class="g"><a class="title" href="${h.href}">${h.label}</a><div class="s">${h.note}</div></div><span class="badge">${h.kind}</span></div>`)}</section>`
    : html`<p class="empty">${query ? `Nothing is called "${query}".` : "Type a job title, a company, a person or a page name in the Find box."}</p>`;
  return layout(ctx, "Find", body, { heading: query ? `Results for "${query}"` : "Find" });
}

export interface BackupData {
  /** False while the app runs without its own data folder, as in tests. */
  available: boolean;
  folder: string;
  /** Copies already made, newest first. */
  copies: string[];
  /** The resume file kept outside the data folder, which a copy leaves out. */
  resumeFile: string | null;
  /** The folder for the small second copy, and the copies in it, newest first. */
  second: { folder: string; copies: string[] } | undefined;
}

/** "2026-01-31-093000" as a date and time, "daily-2026-01-31" as a date. */
export function copyLabel(name: string): string {
  if (name.startsWith("daily-")) return `${name.slice(6)}, automatic`;
  const m = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\d{2}$/.exec(name);
  return m ? `${m[1]}, ${m[2]}:${m[3]}` : name;
}

export function backupPage(ctx: PageContext, d: BackupData): string {
  const body = html`<section class="panel">
  <h2>Copy everything now</h2>
  <p>Copies your jobs, applications, notes, profile, settings and tailored resumes to a new folder on this computer. Nothing is overwritten and nothing is sent anywhere.</p>
  <p>The app also makes one copy a day by itself and keeps the last ${DAILY_KEPT}.</p>
  <form method="post" action="/settings/backup" class="acts">${csrfField(ctx)}<button class="primary" ${raw(d.available ? "" : "disabled")}>Back up now</button></form>
  ${d.resumeFile ? html`<p class="muted small">Your master resume stays where it is, at ${d.resumeFile}. It is not part of the copy.</p>` : ""}
</section>
${d.second
    ? html`<section class="panel">
  <h2>Second copy of your applications</h2>
  <p>${d.second.copies[0] ? `Last changed ${d.second.copies[0].slice(13, 23)}.` : "None yet. It is made at the next check for jobs."} A small copy of your applications, notes, interviews, answers and saved searches goes to ${d.second.folder} whenever they change. The last ${PERSONAL_KEPT} days with changes are kept.</p>
  <details><summary>How to go back to it</summary><ol><li>Close the app.</li><li>Copy the newest <kbd>applications-….db</kbd> from that folder to ${d.folder.replace(/backups$/, "jobs.db")}. If a file is there already, move it aside first, with <kbd>jobs.db-wal</kbd> and <kbd>jobs.db-shm</kbd> if they exist.</li><li>Start the app and press Refresh now, which brings the other jobs back.</li></ol></details>
</section>`
    : ""}
<section class="panel">
  <h2>Copies <span class="count">${d.copies.length}</span></h2>
  ${d.copies.length ? html`<ul class="related">${d.copies.slice(0, 20).map((c) => html`<li>${copyLabel(c)}</li>`)}</ul>` : html`<p class="muted small">None yet.</p>`}
  <p class="muted small">They are in ${d.folder}. A copy on the same disk doesn't help if the disk fails, so keep one somewhere else too.</p>
  <details><summary>How to go back to a copy</summary><ol><li>Close the app.</li><li>Back up first if the app still works, so nothing newer is lost.</li><li>Copy the files from the dated folder over the ones in the folder above it.</li><li>Delete <kbd>jobs.db-wal</kbd> and <kbd>jobs.db-shm</kbd> there, if they exist.</li><li>Start the app again.</li></ol></details>
</section>`;
  return layout(ctx, "Backup", body);
}

export interface PeopleSettings {
  folder: string | null;
  /** Whether the folder holds the people pages. */
  found: boolean;
  contacts: number;
}

export function peopleSettingsPage(ctx: PageContext, d: PeopleSettings): string {
  const body = html`<section class="panel">
  <h2>People pages</h2>
  ${d.folder
    ? d.found
      ? html`<p><span class="badge good">Connected</span> Replies, follow-ups, targets and roles open under <a href="/people/">People</a>. Their goals, message style, backup and LinkedIn data are under <a href="/people/#data">People and LinkedIn data</a>.</p><p class="muted small">Their data stays in its own folder, ${d.folder}. This app only passes the pages through and keeps no copy.</p>`
      : html`<p><span class="badge warn">Not found</span> There are no people pages in ${d.folder}. Check <kbd>people.folder</kbd> in the app's config.json.</p>`
    : html`<p>Not connected. The app works without them.</p><p class="muted small">To connect a people folder, set <kbd>"people": { "folder": "…" }</kbd> in the app's config.json and restart. It can't be set here, because the app starts a program from that folder.</p>`}
</section>
<section class="panel">
  <h2>Contacts for referrals</h2>
  <p>${d.contacts ? `${d.contacts} contact${d.contacts === 1 ? "" : "s"} are matched to the companies in your jobs.` : "No contacts yet. Add them to see who you know at each employer."}</p>
  ${d.folder
    ? html`<p class="muted small">The list fills itself from <a href="/people/#people">People</a>. Mute someone there to leave them out here.</p>`
    : html`<div class="acts"><a class="button" href="/companies#contacts">${d.contacts ? "Update contacts" : "Add contacts"}</a></div>`}
</section>`;
  return layout(ctx, "People and LinkedIn data", body);
}
