// Small pages of Settings, and the results page behind the Find box.

import { DAILY_KEPT } from "../backup.ts";
import { PERSONAL_KEPT } from "../personalcopy.ts";
import type { Hit } from "../core/find.ts";
import { LEVELS, type Contact, type Profile } from "../core/types.ts";
import { html, raw } from "./html.ts";
import { csrfField, layout, type PageContext } from "./layout.ts";

export function findPage(ctx: PageContext, query: string, hits: Hit[]): string {
  const body = hits.length
    ? html`<section class="panel">${hits.map((h) => html`<div class="item"><div class="g"><a class="title" href="${h.href}">${h.label}</a><div class="s">${h.note}</div></div><span class="badge">${h.kind}</span></div>`)}</section>`
    : html`<p class="empty">${query ? html`Nothing is called "${query}". <a href="/?${new URLSearchParams({ view: "all", q: query }).toString()}">Look for it in Jobs</a>` : "Type a job title, a company, a person or a page name in the Find box."}</p>`;
  return layout(ctx, "Find", body, { heading: query ? `Results for "${query}"` : "Find" });
}

/** Light, dark or the computer's choice; menu.js fills in and keeps the answer, and without it the page follows the computer. */
const lookPanel = html`<section class="panel narrow" id="appearance"><h2>Light or dark</h2>
  <div class="row">${[["light", "Light"], ["dark", "Dark"], ["system", "Same as my computer"]].map(([v, l]) => html`<label class="check"><input type="radio" name="look" value="${v}"> ${l}</label>`)}</div>
  <p class="muted small">Kept in this browser. The button at the bottom of the menu switches it too.</p></section>`;

const skillLine = (s: Profile["skills"][number]) => `${s.name}${s.aliases?.length ? ` | ${s.aliases.join(" | ")}` : ""}${s.weight && s.weight !== 1 ? ` *${s.weight}` : ""}`;

/** What the user wants and who they are. One form in four parts, and every Save button keeps all of it. */
export function profilePage(ctx: PageContext, p: Profile, inResume: string[] = []): string {
  const save = html`<div><button class="primary">Save</button></div>`;
  const on = (yes: boolean | undefined) => raw(yes ? "checked" : "");
  const pick = (yes: boolean) => raw(yes ? "selected" : "");
  const text = (key: keyof Contact, label: string, more: { type?: string; example?: string } = {}) =>
    html`<label>${label} <input type="${more.type ?? "text"}" name="c_${key}" value="${p.contact?.[key] ?? ""}" maxlength="200" placeholder="${more.example ?? ""}" autocomplete="off"></label>`;
  const body = html`<p class="muted small">Kept only on this computer. Saving works out the fit of every open job again.</p>
<form method="post" action="/profile">${csrfField(ctx)}
<section class="panel narrow stack" id="wants">
  <h2>What you're looking for</h2>
  <label>Job titles, one per line <textarea name="targetTitles" rows="6">${p.targetTitles.join("\n")}</textarea></label>
  <fieldset><legend>Levels</legend><div class="row">${LEVELS.filter((l) => l !== "unknown").map((l) => html`<label class="check"><input type="checkbox" name="seniority" value="${l}" ${on(p.seniority.includes(l))}> ${l.charAt(0).toUpperCase() + l.slice(1)}</label>`)}</div></fieldset>
  <div class="row">
    <label>Countries, with commas between <input name="countries" value="${p.countries.join(", ")}"></label>
    <label>Cities or states you prefer <input name="locations" value="${p.locations.join(", ")}" placeholder="Any"></label>
    <label>Remote or on site <select name="remote">${([["ok", "Either"], ["only", "Remote only"], ["no", "On site only"]] as const).map(([r, l]) => html`<option value="${r}" ${pick(p.remote === r)}>${l}</option>`)}</select></label>
  </div>
  <div class="row">
    <label>Lowest pay, US dollars a year <input type="number" min="0" step="any" name="minSalary" value="${p.minSalary ?? ""}" placeholder="Any"></label>
    <label>Latest date you can start <input type="date" name="startBy" value="${p.startBy ?? ""}"></label>
  </div>
  <label>Words you don't want in a job, with commas between <input name="avoidKeywords" value="${p.avoidKeywords.join(", ")}"></label>
  ${save}
</section>
<section class="panel narrow stack" id="skills">
  <h2>Your skills</h2>
  <label class="narrow">Years of experience <input type="number" min="0" max="50" step="any" name="yearsExperience" value="${p.yearsExperience ?? ""}"></label>
  <label>Skills, one per line <textarea name="skills" rows="12" aria-describedby="skills-help">${p.skills.map(skillLine).join("\n")}</textarea></label>
  <p class="muted small" id="skills-help">Postings use different names for one skill, so put the others after a bar: <kbd>Kubernetes | k8s</kbd>. End a line with <kbd>*2</kbd> or <kbd>*3</kbd> to make that skill count more.</p>
  ${save}
</section>
<section class="panel narrow stack" id="permission">
  <h2>Permission to work</h2>
  <label class="check"><input type="checkbox" name="needsSponsorship" ${on(p.needsSponsorship)}> I need visa sponsorship, now or later</label>
  <label class="check"><input type="checkbox" name="prefersEVerify" ${on(p.prefersEVerify)}> Prefer employers in E-Verify, which STEM OPT needs</label>
  <label>Allowed to work in the job's country today <select name="authorizedToWork">
    <option value="" ${pick(p.authorizedToWork === undefined)}>Leave the question to me</option>
    <option value="yes" ${pick(p.authorizedToWork === true)}>Yes</option>
    <option value="no" ${pick(p.authorizedToWork === false)}>No</option></select></label>
  ${save}
</section>
<section class="panel narrow stack" id="contact">
  <h2>Contact details for forms</h2>
  <p class="muted small">The browser extension fills application forms with these. Where you live, your degree, graduation month and languages also count towards which jobs fit. Without a degree here, your resume's counts.</p>
  ${inResume.length ? html`<p class="small">Your resume has details that are empty here: ${inResume.join(", ")}. <button class="small" form="from-resume">Copy them in</button></p>` : ""}
  <div class="row">${text("firstName", "First name")}${text("lastName", "Last name")}${text("preferredName", "Preferred name")}</div>
  <div class="row">${text("email", "Email", { type: "email" })}${text("phone", "Phone")}${text("location", "Where you live", { example: "City, State" })}</div>
  <div class="row">${text("linkedin", "LinkedIn URL")}${text("github", "GitHub URL")}${text("website", "Website")}</div>
  <div class="row">${text("country", "Country")}${text("currentCompany", "Current company")}${text("currentTitle", "Current title")}</div>
  <div class="row">${text("school", "School")}${text("degree", "Degree", { example: "Master's" })}${text("major", "Field of study")}${text("graduationDate", "Graduation month", { example: "May 2026" })}</div>
  <div class="row">${text("languages", "Languages you speak", { example: "English, German" })}${text("startDate", "Earliest start date", { example: "YYYY-MM-DD, or in words" })}${text("noticePeriod", "Notice period", { example: "Two weeks" })}</div>
  ${save}
</section>
</form>
${inResume.length ? html`<form method="post" action="/profile/from-resume" id="from-resume">${csrfField(ctx)}</form>` : ""}
${lookPanel}`;
  return layout(ctx, "Settings", body);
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
