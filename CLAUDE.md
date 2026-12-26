# Job Autopilot

A local-first job-search autopilot for one person's own search. It watches companies' public applicant-tracking-system (ATS) job boards and a few free
feeds. It scores each job against a local profile with an explanation, flags work-authorisation
signals (sponsorship, OPT, citizenship, clearance, E-Verify), merges duplicates, spots reposts and
tracks applications. An opt-in application kit drafts evidence-checked interview prep briefs, thank-you notes, a tailored resume (PDF in the user's LaTeX template), cover
notes and answers through the local Claude Code CLI on the user's subscription. It never applies
to a job on its own. Repository: public `akshatksingh18/job-autopilot`.

**Status:** Active; what `features.md` describes passes local checks and GitHub CI; next is the first
open goal in `todo.md`.

## Files

- `README.md` — what the app does and a quick start, for GitHub readers.
- `setup.md` — install, run, configure and test; read before running or changing the toolchain.
- `features.md` — what the app does now and its accepted scope; read before adding a feature.
- `screens.md` — what each page of the app shows and does; read before changing a page.
- `posting-facts.md` — what is read from a posting's own words (deadlines, degree, graduation,
  languages, remote or hybrid, office days,
  relocation, where you may live, travel and on call, job type, pay warnings, closed or talent-pool
  postings, what to send) and what each one affects; read before changing those rules.
- `applying.md` — the same for Claude drafts, materials and the form filler; read before changing
  them.
- `interviews-offers.md` — the same for employer emails, assessments, interview rounds, offers,
  negotiation and why applications end; read before changing them.
- `companies.md` — the same for employer pages, referral contacts, the Job sources page and how boards
  and feeds are judged; read before changing them.
- `insights.md` — the same for the Progress page's figures and skill lists.
- `architecture.md` — modules and the decisions with their reasons; read before changing structure.
- `sources.md` — each source's endpoint and terms; read before changing a connector.
- `security.md` — protections of the local server, fill API and extension; read before changing
  routes, forms or the extension.
- `data-model.md` — the SQLite tables; read before changing storage.
- `todo.md` — the iteration roadmap and open work, highest priority first.
- `start.cmd`, `start.ico` — double-click start on Windows, and the icon for a shortcut to it.
- `package.json`, `package-lock.json`, `tsconfig.json`, `.nvmrc` — Node 24 TypeScript toolchain
  (type stripping, no build step, no runtime dependencies).
- `src/` — the app: `core/` (types, text, visa, enrichment, years asked, calendar days, deadlines, scoring, search, digest, apply queue, cadence, interview questions and stories, availability times, time zones, rejection outcomes, employer emails, fake-job signs, visa filings, legal names, contacts, history, application import, tuning, board health, boards to watch, source yield, skill gaps, posting snapshot, company view, resume keywords, H-1B cap exemption, pay to name, call sheet, posting requirements, graduation and language eligibility, places to live, working conditions, job type, live openings, what to send, references, what the employer told you, closing out after acceptance, offer deadline against other processes, latest start date, hidden companies, week by week review, Today's one list, fit in words, goal streak, posting excerpt, reasons for passing, countries and visa routes, setup steps, Find, what to change, people entries for Today, the guide and its checklists, how the last refresh went, plain-words filter, places as typed, similar jobs, still open or not, stated pay by country, interview steps, benefits, rules on using AI, success goals, team, funding, checks before starting, places, one role in several cities, key points, text written for AI tools, what employers ask for, titles to add, the order to apply in, resumes tailored in the background, staffing agencies, AI-training piecework, rounds of new jobs and interview practice), `sources/`
  (HTTP, ATS boards, form questions, feeds, USCIS H-1B files, UK sponsor register, Irish permits, xlsx reader, DOL LCA files and rows), `db/store.ts`
  (SQLite), `core/apply.ts` (fill pack), `core/formquestions.ts` (unanswered form questions), `core/formread.ts` (a form read ahead), `core/commonquestions.ts`, `core/resumecontact.ts`, `core/preapply.ts` (checks before applying), `refresh.ts`, `employers.ts` (H-1B, UK register, Irish permits and LCA loading), `backup.ts`, `personalcopy.ts` (small second copy), `notify.ts`, `people.ts` (people pages passed through), `open.ts` (open in the browser), `guidefile.ts` (the guide's files), `today.ts` (Today's entries), `mcp.ts` (connection for Claude Code), `ai/` (Claude Code
  runner, evidence and wording checks, kit, practice feedback, Ask Claude, its tools and changes), `config.ts`, `web/` (server, page shell, one file per screen, shared views, static assets) and `cli.ts`.
- `extension/` — the unpacked Manifest V3 form-filler extension (classifier, content script,
  background worker, options page); see `setup.md` to load it.
- `test/` — `node --test` suites with synthetic fixtures only.
- `examples/` — the example config and profile that `init` copies into `data/`.
- `.github/workflows/ci.yml` — typecheck and tests on Ubuntu.
- `data/` — Git-ignored, local-only: the real profile, config, master resume text (`resume.md`; a `.tex`
  master stays where it is, read through `resume.file`), tailored resumes (`tailored/`), job
  database (with drafts, answer bank and sent records), H-1B files (`data/h1b/`) and LCA
  workbooks (`data/lca/`). It is backed up outside Git, never to GitHub.
- `handoff.md` — Git-ignored running notes for long sessions.

## Working agreement

- The repository is public. Never commit anything from `data/`, and never put a real profile,
  resume, contact detail, application record, work-authorisation status or other personal detail
  in code, fixtures, examples, docs, commit messages, logs or screenshots. Tests use made-up data.
- Read sources only through official public APIs, keep within each provider's stated limits and
  attribution terms, and never scrape LinkedIn or Indeed or sign in on the user's behalf. Any new
  source or network request is recorded in `sources.md` with its terms.
- Applying stays human-in-the-loop: the app and its extension prepare and fill forms only on the
  user's click, the user reviews and presses submit, and captchas and self-identification
  questions are left to them.
- Typecheck and tests run on GitHub Actions; run only targeted checks locally.
- Visible UI changes need a mockup the owner approves first, except fixes that keep the current look.
- Look: flat surfaces, standard fonts and plain labels, with one colour per section, stage and level of fit. No
  themed decoration, glow or gradients. A new colour goes in `shell.css` for both looks and passes `look.test.ts`.
- Claude's tools never send, apply or delete, and every change they make can be undone.
- Index each new working file or routed subfolder under `## Files` in the same edit.
