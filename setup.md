# Setup

**Current:** version 0.1.0 on Node 24.22.1 (`.nvmrc`), TypeScript 7 for typechecking only; no
runtime dependencies. Node runs the `.ts` sources directly through type stripping and uses its
built-in `node:sqlite`.

## Install

```powershell
npm ci
```

`npm ci` installs only the dev tools (`typescript`, `@types/node`). The app itself needs nothing
beyond Node 24 or later.

## First run

```powershell
node src/cli.ts init
```

`init` creates `data/config.json` and `data/profile.json` from `examples/`. Edit both:

- `profile.json`: fill in target titles, skills (with aliases and weights), avoid keywords,
  preferred cities, remote preference, countries, levels, years of experience, minimum salary and
  `needsSponsorship` / `prefersEVerify`. **You** in Settings edits the same file.
- `config.json`: list the company boards to watch (`ats` is `greenhouse`, `lever`, `ashby`,
  `smartrecruiters`, `recruitee`, `workable` or `personio`, and `token` is the board name from the company's
  careers URL), set what each feed asks for (Job sources switches them on and off), seed saved searches, and set `server.port` (default 4517),
  `server.refreshHours` (0 = only when you press Refresh now), `alertScore` (default 70), `followUpDays` (default 7; 0
  turns automatic follow-up dates off), `staleDays` (default 21), `weeklyGoal` (default 10 applications from Monday; 0 hides it) and `employerAliases` (job
  company name → USCIS employer name; the job page edits it) and `mutedCompanies` (hidden
  company names; the app edits it).
- `people.folder` in `config.json` (optional): the full path of a local people tool that serves its pages
  through its own `bridge.py` and writes `generated/bridge.js`. It adds People to the menu; Settings,
  **People and LinkedIn data** says whether it was found.

- `guide.files` in `config.json` (optional): full paths of your own Markdown notes, the main one first. It adds
  Guide to the menu. In the first file, checkboxes under a `###` heading with "daily" in it become the daily checklist on
  Today, and any others there the one-time list. A `###` heading with a link on the next line gives its site to
  the items that name it.

Find a company's board token with `node src/cli.ts discover "Company Name"`. It probes the usual
slugs on all seven ATSs. `node src/cli.ts find-boards [--limit n]` looks up the employers that sponsor
roles like yours, 120 at a time; follow the finds on Companies.

## Employer H-1B data

```powershell
node src/cli.ts h1b-download
```

This reads the newest fiscal year from the
[H-1B Employer Data Hub](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub), and
any of the three before it not loaded yet, then re-scores. Each is about 100 MB and is not kept. Run it
again for newer figures; add years (`h1b-download 2021 2022`) for older ones, whose small files stay in
`data/h1b/`. A CSV you saved from the hub works too: put it in `data/h1b/` with the fiscal year in its
name, then run `node src/cli.ts h1b-import`. **Job sources** in Settings does both; its import button
shows once a file is there.

## UK licensed sponsors

```powershell
node src/cli.ts uk-sponsors
```

This replaces the stored UK register with the current one from GOV.UK (about 11 MB). **Job sources**
in Settings has the same button. It is not refreshed on its own.

## Irish employment permits

```powershell
node src/cli.ts ie-permits
```

This replaces the stored figures with this year's from enterprise.gov.ie (about 0.5 MB), or last
year's while this year has none. **Job sources** in Settings has the same button. It is not
refreshed on its own.

## Employer visa filings

```powershell
node src/cli.ts lca-download
```

This loads the newest fiscal year of Labor Condition Applications (and the year before until the
newest has all four quarters), then re-scores. A year is about 350 MB to download. FY2026 took one
to two minutes to read after that, used about 700 MB of memory and added about 50 MB to the
database. Running it again does nothing until a newer quarter is out; quarters appear about two
months after they end. **Job sources** in Settings has the same button.

If the download fails, save every `LCA_Disclosure_Data_FY<year>_Q<quarter>.xlsx` of the year from
the [Performance Data](https://www.dol.gov/agencies/eta/foreign-labor/performance) page in
`data/lca/` and run `lca-import`. Give it all the quarters: importing a year replaces it.

## Daily use

```powershell
node src/cli.ts serve
```

Then open http://127.0.0.1:4517. On Windows, double-clicking `start.cmd` does both in one step (it runs
`serve --open`), and opens the page again when the app is already running. The window it opens is the
app: close it to stop. For a desktop shortcut, point one at `start.cmd` with `start.ico` as its icon. **Refresh now** fetches every board and feed; with
`server.refreshHours` above 0 the app also refreshes by itself once the last check is that old. Other
commands: `fetch [--only greenhouse:acme] [--force]` (`--force` skips the feeds' waiting times and reads unchanged boards in full; prints new matches at or above
`alertScore`), `list [--search name] [--all]`, `stats`, `find-boards [--limit n]`, `add-board <ats> <token> [company]`,
`h1b-download [year...]`, `h1b-import [file...]`, `uk-sponsors`, `ie-permits`, `lca-download`, `lca-import [file...]`, `contacts-import
<file> [--replace]`, `applications-import <file> [--dry-run]`, `digest [--days n]
[--notify]`, `insights` and `backup [folder]` (see Recovery). Keep exported contacts files outside the
repository; delete a contacts file once it is imported. Set `notify` to `true` in `data/config.json` (or tick it on Job sources)
for a desktop notification when a refresh finds new matches; **Send a test** there checks that
the system shows it. **Daily digest** on Job sources (`digestHour`, 0–23, `null` = off) adds one
notification a day after that hour while `serve` runs. Without the server, schedule
`node src/cli.ts digest --notify` with Windows Task Scheduler, cron or launchd instead. Applications links the
follow-up and interview calendar (`.ics`, importable into any calendar app) and the applications CSV. `node src/cli.ts help` prints them.

Claude drafts need Claude Code installed and signed in with the subscription (`claude auth
status` shows `"authMethod": "claude.ai"`). Then turn them on under **Resume and answers** in Settings (or set
`ai.enabled` in `data/config.json`; `ai.model` is `sonnet`, `opus` or `haiku`, and `ai.command`
can be the full path to `claude.exe`). `ai-check` makes one tiny call to confirm it works, and
`ai-read [--min-score 70] [--limit 10]` reads requirements for the best open matches.

**Ask Claude** uses the same switch. To use the app's jobs and applications from Claude Code itself, add its
connection once, with the full path to this folder:

```powershell
claude mcp add --scope user jobs -- node C:\path\to\job-autopilot\src\cli.ts mcp
```

It works whether or not the app is open. `claude mcp remove --scope user jobs` takes it out again.

Tailored resumes read the master from **Resume and answers**: text kept there, or the full path of a
`.tex`, `.md` or `.txt` file (`resume.file` in `data/config.json`; the file is read, never
changed). A `.tex` master is compiled to PDF only when a LaTeX distribution is installed (MiKTeX
on Windows, MacTeX or TeX Live elsewhere); `resume.latexCommand` (default `pdflatex`) can be its
full path. Files the resume includes are found next to it. Without LaTeX the tailored `.tex` is
still offered.

## Form filler extension

1. Fill in the contact details and the work-authorisation answer in Settings, **You**.
2. In Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on Developer mode,
   choose **Load unpacked** and pick the `extension` folder.
3. In the extension's options, enter the app address (`http://127.0.0.1:4517` by default) and the
   pairing token from **Resume and answers**. **Make a new token** there disconnects the old one.
4. With `serve` running, open a Greenhouse, Lever or Ashby application page and press **Fill from
   Job Autopilot**. Check every highlighted field, fill the listed ones, and submit yourself.

After pulling changes to `extension/`, press the reload button on the extension's card.

`JAP_DATA_DIR` points the app at another data folder, which is useful for a throwaway trial run.

## Checks

```powershell
npm run typecheck
```

```powershell
npm test
```

GitHub Actions runs both on every push to `main` and on pull requests
(`.github/workflows/ci.yml`). Locally, run only the suite you touched, for example
`node --test test/core.test.ts`.

## Recovery

Code comes back from GitHub. `data/` is never in Git, so back it up separately:

```powershell
node src/cli.ts backup
```

This copies the database (consistent even while the app runs), `config.json`, `profile.json`,
`resume.md` and `tailored/` into a new folder under `data/backups/`, or into the new or empty folder
you name; name one on another disk to survive losing this one. It never overwrites or deletes, so
those copies are yours to clear. `fetch` and `serve` also make one copy a day
(`data/backups/daily-<date>`) and keep the last three. **Backup** in Settings lists them all. A resume file kept elsewhere and the H-1B and LCA downloads are not
copied. To restore, stop the app, delete `data/jobs.db-wal` and `data/jobs.db-shm` if present, and
copy the backup's contents into `data/`.

Those copies share a disk with the original. For one that doesn't, set `"backup": { "folder": "..." }` in
`data/config.json` to a folder outside the repository that is synced or on another disk. `fetch` and
`serve` then write `applications-<date>.db` there (well under 1 MB) whenever something you recorded
changed, and keep the newest seven. To go back to one, stop the app, delete `data/jobs.db-wal` and
`data/jobs.db-shm`, copy the file over `data/jobs.db` and start again; open jobs refill on the next fetch.

When `config.json`, `profile.json` or the database is damaged, every command stops, names the file and
gives the newest copy that has it. An app that is already running goes on with the settings it has.

Without a backup, run `init` and re-enter the profile; jobs
refill on the next fetch, but everything you recorded is lost.
