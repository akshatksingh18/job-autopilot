# Architecture

How Job Autopilot works now, and why it is built this way.

## Shape

One Node process and one SQLite file. Data flows in one direction:

```
sources/ (ATS boards, feeds) --RawJob--> db/store.ts upsertListing --enrich--> jobs table
refresh.ts: fetch all listings (bounded concurrency) -> upsert -> close missing -> rescoreAll(profile, H-1B history)
employers.ts: USCIS H-1B files (download or data/h1b/) -> sources/h1b.ts parse -> h1b table
employers.ts: DOL LCA workbooks (data/lca/) -> sources/xlsx.ts stream -> sources/lca.ts rows -> LcaAggregate -> lca table
web/server.ts and cli.ts: read the store, change pipeline / searches / profile / config
```

| Module | Role |
|---|---|
| `core/types.ts` | Shared types and constants (sources, levels, stages, records). |
| `core/text.ts` | HTML to text (including Greenhouse's entity-escaped HTML), normalisation, word-boundary term matching that copes with `c++` and `.net`. |
| `core/visa.ts` | Work-authorisation detection with evidence excerpts; precision first. |
| `core/enrich.ts` | Seniority, minimum years, country, workplace, salary; `ENRICH_VERSION`. |
| `core/score.ts` | Explainable 0–100 fit score with parts, flags, hard-mismatch caps and a blocked bit. |
| `core/search.ts` | Saved-search matching with a reject reason, inbox sort orders and dedupe keys. |
| `core/tuning.ts` | Exclusion suggestions from dismissed titles against kept ones, computed on each view of the Searches page; only the ignored terms are stored (meta `tuning_ignored`). |
| `core/insights.ts` | Pipeline analytics over application histories: funnel, segments, response time, stale list. |
| `core/day.ts` | Calendar-day helpers: the local day of a time, day arithmetic and the Monday of a week. |
| `core/deadline.ts` | The application deadline a posting states (cue words then a date, precision first); computed from the text on each view, nothing stored. |
| `core/requirements.ts` | Degree asked, office days a week and relocation statements, precision first; computed from the text on each view and score, nothing stored. |
| `core/residency.ts` | Places a posting says you must live (states, cities, time zones), states it will not hire in, and whether a remote job leaves yours out; a must-live list is judged only when every place is recognised, nothing stored. |
| `core/conditions.ts` | Share of travel, on-call duty and night, weekend or shift work a posting states, with the sentence; computed on each view and search, nothing stored. |
| `core/jobtype.ts` | Job type (source field, title, sentences about this job) and unpaid or unusual-pay wording, precision first with quotes; computed on each view and score, nothing stored. |
| `core/opening.ts` | Whether a posting is closed, a talent pool or evergreen, from its title and sentences, precision first; computed on each view and score, nothing stored. |
| `core/asks.ts` | What a posting asks applicants to send (cover letter, samples, transcript, wording and its short token, email address), precision first with the sentence, and the wording it aims at AI software; computed on each view, nothing stored. |
| `core/sourceyield.ts` | What each watched board and enabled feed has led to (jobs seen, matches, tracked, replies) and when to question one; computed on each view of Insights, nothing stored. |
| `core/watch.ts` | Employers with no watched board that are worth watching (pipeline, contacts, strong feed matches), the watched-name matching and the ranking; only turned-down employers are stored (meta `watch_ignored`). |
| `core/skillgaps.ts` | Skills that stored requirement reads keep asking for and the profile and resume do not show, computed on each view of Insights. |
| `core/export.ts` | iCalendar (RFC 5545 escaping and folding) and CSV (formula-safe) exports. |
| `sources/http.ts` | `fetch` with timeout, retry on 429/5xx (honouring Retry-After, capped at 30 s), a swappable fetcher for tests, and `mapLimit`. |
| `sources/ats.ts` | Parsers for six ATSs, per-ATS token rules, board URLs, listing keys, SmartRecruiters paging and detail calls (`BoardContext`), slug discovery. |
| `sources/h1b.ts` | Format-tolerant H-1B Employer Data Hub parser (delimiter, encoding and column-name detection), employer-name keys, direct-download URLs. |
| `sources/xlsx.ts` | Dependency-free streaming `.xlsx` reader: zip central directory, raw inflate, shared strings, rows as string arrays; no zip64. |
| `sources/lca.ts` | LCA disclosure rows (certified, full-time, annualised wages), title cores, US-state detection, `LcaAggregate`. |
| `core/pay.ts` | Pay benchmark for a job from an employer's LCA groups. |
| `employers.ts` | Downloading and importing H-1B files, and importing LCA workbooks, shared by the CLI and web UI. |
| `notify.ts` | Desktop notifications per platform, with text passed as data. |
| `core/history.ts` | Other applications at the same employer (read by `Store.companyApplications`, matched like contacts) and the focus, reapply and rejection-reason cautions with their thresholds. |
| `core/company.ts` | One employer's view: open roles, tracked applications, cautions and the posting pattern (from `Store.employerJobs`, keyed like company history), computed per request. |
| `core/debrief.ts` | Questions recorded on interviews: reading the lines, the ranked list and what to read before the next round; computed on each view. |
| `core/stories.ts` | Interview stories: validation, themes read from questions and (more strictly) postings by fixed phrases, and matching stories to a posting and a question; only the stories and their ticked themes are stored. |
| `core/outcomes.ts` | Rejection reasons read from a message by ordered precision-first phrases, and where applications end (by round reached and reason) with the pattern notes and their thresholds; only the reason and its sentence are stored. |
| `core/mail.ts` | A pasted employer email: its kind and an assessment's due time by precision-first phrases, and which tracked application it names; nothing is stored until the user confirms, and never the message. |
| `core/scam.ts` | Signs of a fake job in a pasted email (payment, cheque or equipment, chat-app hiring, identity or bank details, free-mail sender, no interview) by precision-first phrases with quotes; computed on the preview, nothing stored. |
| `core/contacts.ts` | Contacts from a CSV (RFC 4180 reader; LinkedIn's export has notes above the header) or the `job-autopilot-contacts/1` JSON, validated and clamped, and the referral-note text. |
| `core/applications.ts` | Applications tracked elsewhere from a CSV: column, status and date reading (unclear rows are skipped, never guessed), link and role matching keys. `Store.importApplications` matches and writes them; a dry run is the same work rolled back, so the preview cannot differ. Records without a stored posting use source `import`, which is never scored, listed as open or alerted, and `upsertListing` turns one into the real posting when a listing returns it, keeping its id and history. |
| `core/keywords.ts` | Profile skills a posting names against the resume text (not said at all, or only under another alias), for one job or counted across the roles being gone for; computed per request. |
| `core/capexempt.ts` | Whether an employer may be exempt from the H-1B cap, from the posting's words or an unmistakable employer name (precision first); computed per view, nothing stored or scored. |
| `core/preapply.ts` | The checks shown before applying (job page and fill pack), from the job, its own and related applications, company history and contacts; computed on request, nothing stored. |
| `core/cadence.ts` | Quiet-application nudges by stage, days unchanged and follow-ups already recorded (applied jobs past `staleDays` are left to the ghosted list), and the follow-up note text. |
| `core/closeout.ts` | Live applications to withdraw after a recent acceptance, and their notes. |
| `core/decision.ts` | An offer's decision date against other live processes: the date to ask for, the two notes and their timeline markers. |
| `core/muted.ts` | Hidden companies (by employer key and alias), applied to untriaged jobs only. |
| `core/queue.ts` | Saved and started jobs still unapplied: waiting threshold, next step and order (a follow-up date ahead hides one). |
| `core/snapshot.ts` | Compares the posting kept at applying with the job now (facts and added or removed sentences, ignoring case, punctuation and spacing; both sides enriched by the same rules) and signs each version so "Seen" holds until the next edit. |
| `core/digest.ts` | The daily digest (edited postings, the unapplied queue, quiet applications, offer deadlines, interviews this week and outcomes to record, new matches, follow-ups due, closed saved jobs, likely ghosted, boards to check, weekly goal), its notice and text, its window and once-a-day rule. |
| `core/boardhealth.ts` | Whether a watched board is failing or empty, from the streaks at the end of its fetch log (`Store.runStreak`), with the thresholds. |
| `core/offers.ts` | Offer amounts and form validation, first-year and usual-year pay, the forward-only stage move, the check of a base salary against the employer's LCA filings, and the counter plan (anchors, ask, other asks) with the figures a counter-offer draft may use. |
| `core/callsheet.ts` | The call sheet's application search and the questions to ask, from what the posting leaves out; computed per request (call notes are timeline events). |
| `core/referees.ts` | References: form validation, order, warnings and the heads-up note; computed per request. |
| `core/availability.ts` | Free times to offer around recorded interviews and overlapping rounds, computed per request. |
| `core/interviews.ts` | Interview kinds and outcomes, form validation, the forward-only stage move, local time stamps and the Monday-start week. |
| `core/zones.ts` | The zones offered for interview times, wall-clock conversion through `Intl` (no dependency) and the zone an email states. Times are stored local; the given zone is kept only to show theirs. |
| `sources/feeds.ts` | Remotive, Arbeitnow and HN parsers, with per-feed minimum intervals. |
| `db/store.ts` | Schema migrations, listing upserts, dedupe and repost logic, queries, pipeline, searches, fetch log, and the job checkpoints behind Undo (refused if the job changed since; the server keeps only the latest, in memory). |
| `backup.ts` | `VACUUM INTO` copy of the database plus settings, profile and tailored resumes into a new or empty folder, never inside the repository outside `data/`. |
| `refresh.ts` | One refresh cycle, the detail-call prefilter, new-match alerts and saved-search seeding. |
| `config.ts` | `data/` paths, config and profile loading with validation, `init`. |
| `ai/claude.ts` | Runs `claude -p` (Claude Code print mode) with structured output, no tools, no MCP, no settings, no saved session, and an environment without `ANTHROPIC_*` variables. |
| `ai/evidence.ts` | Verbatim quote matching (typography-tolerant) and the numbers-must-be-in-the-quote rule. |
| `core/resume-doc.ts` | Master resume parsing (`.tex` with comments and `excludecomment` environments masked, or text/Markdown) into bullet groups and skill lists with source offsets, and the tailored rendering: only those spans change, unchanged bullets keep their raw source, new text is LaTeX-escaped. |
| `core/tailor-build.ts` | Writes a tailored resume to `data/tailored/<job id>/`, compiles a `.tex` one with `-no-shell-escape` (build folder first on `TEXINPUTS`, then the master's folder) and trims bullets until it has no more pages than the master. |
| `ai/kit.ts` | Kit prompts, JSON schemas, reply validation (tailored resume, cover note, answers, interview prep brief, thank-you note, counter-offer email), requirement coverage and input hashes (`KIT_VERSION`). |
| `core/apply.ts` | The fill pack for the extension: application-page URL to stored job, the answers allowed into forms. |
| `core/formquestions.ts` | Questions forms asked without a saved answer: which wordings are kept and which still lack one (matched by the extension's own classifier). |
| `web/` | HTTP server, escaped HTML templates (`html.ts`), page views and static CSS/JS. |
| `extension/` (outside `src/`) | Manifest V3 browser extension: `classify.js` (pure field classifier, also loaded by the tests), `content.js` (button, filling, panel in a closed shadow root), `background.js` (the only part that calls the app), `options.*`. |

## Decisions

- **TypeScript on Node 24 with type stripping and no runtime dependencies.** It runs the same on
  Windows on ARM, macOS and Linux CI with no native builds (`node:sqlite` is built in) and no
  compile step. Only erasable syntax is allowed (no enums or parameter properties), and imports
  carry `.ts` extensions. `tsc` only typechecks.
- **SQLite file over a server database.** One user and one machine, so it is easy to back up
  (copy `data/`) and needs zero administration. Migrations are an append-only list keyed by
  `pragma user_version`.
- **Official public board APIs before scraping.** ATS job-board APIs are unauthenticated, stable
  and complete per company, which makes closing and repost detection exact. Aggregators are
  secondary feeds with their terms honoured.
- **Complete versus partial listings.** A `ListingResult` says whether it is a company's full
  list. Only complete listings close missing jobs; feeds that are read partially (Arbeitnow pages,
  HN) never close anything.
- **Cross-source dedupe.** The key is normalised company (suffixes dropped) + normalised title
  (sr→senior, ml→machine learning and similar) + location bucket (remote, or the first location
  segment). Source priority is any ATS 3, Remotive 2, Arbeitnow 1, HN 0: a higher-priority newcomer
  demotes the open copy. When a primary closes, its oldest open duplicate is promoted and the
  others point at it.
- **Reposts.** A new job whose key matches a closed job links to it with `repost_of` and an
  incremented `repost_count`; scoring flags it as a ghost-job signal.
- **Enrichment is versioned.** Raw source fields (`source_workplace`, `source_salary`) are stored
  so that bumping `ENRICH_VERSION` re-derives every row on the next open. A rules fix therefore
  reaches old jobs without refetching. Dedupe keys are recomputed with it, so a new title spelling
  rule also matches old rows; existing duplicate and repost links stay.
- **Scores are stored, not computed per view.** `rescoreAll` runs after each refresh and profile
  save, and the JSON breakdown is kept for the job page.
- **Visa detection favours precision.** A false "blocked" would hide real options, so patterns
  need explicit phrasing. Ranking: clearance > citizenship > no sponsorship > sponsors > unknown.
  "Sponsors" is ignored when a negation appears just before it.
- **Hard caps instead of weights for deal-breakers.** Keyword overlap could otherwise lift a Staff
  role or a London onsite role to the top for an early-career, US-based profile. Caps (45 for a
  level two or more steps off, 40 for outside the countries, 50 for not remote when remote-only)
  are shown as their own line so the score stays explainable.
- **Paged sources keep stored descriptions.** SmartRecruiters needs one detail call per job, so
  the store passes the ids it already has text for and upserts keep a stored description when
  the incoming copy has none; the content hash is computed on the kept text, so nothing churns.
  A list cut short by the page limit is partial and closes nothing.
- **H-1B history is a scoring input, not a filter by default.** USCIS counts first decisions per
  petitioner and fiscal year, which cannot show whether a given team sponsors, so it only fills
  the work-authorisation part when the posting is silent (4 for 10+ new-employment approvals in
  a recent year, 3 for 1–9, 2 for continuing only, 1 when nothing recent; no match drops it to
  1 and flags it). An explicit "no sponsorship" in the posting still blocks. Sponsorship evidence
  becomes a filter only when a saved search asks for it.
- **Employer matching prefers false negatives.** Names normalise to keys without legal suffixes;
  a job's company matches its alias, then the exact key, then the petitioner with the most
  approvals whose key starts with the company key plus a space (keys of three or more
  characters). Each fiscal year a file contains replaces that year, so re-imports are safe. The
  match type is shown, and a wrong or missing match is fixed with an alias from the job page.
- **Analytics read the stage timeline.** A stage reached at any point counts, so a rejection
  after an interview still counts as an interview; "heard back" means screening, interviewing,
  offer, accepted or rejected. Dismissed jobs are excluded. Everything is computed per request
  from `applications` and `stage_events`; there is no separate analytics store.

- **Claude through Claude Code, not the API.** The app is meant for someone with a Claude
  subscription, not API credit. Print mode (`claude -p --output-format json --json-schema …`) runs on that login.
  `--bare` is never used because it reads only API keys, and `ANTHROPIC_*` and
  `CLAUDE_CODE_USE_*` variables are stripped from the child, so a stray key cannot switch billing.
  Calls are on demand and one at a time (`ai-read` stops after two failures) to respect plan
  limits. Sonnet is the default model; the reported `total_cost_usd` is an estimate, not a charge.
- **Evidence-locked drafts.** The model must return the quote each claim rests on. The app
  accepts a claim only if the quote is found in the user's own text and the claim adds no
  numbers, so an invented metric or employer is caught locally, after the model. Unverified
  claims stay visible but are marked and left out of the copy-ready text.
- **Postings are untrusted model input.** They are wrapped in `<posting>` with an instruction to
  ignore anything inside, and the child has no tools, so injected text can at most bend a draft,
  which the user reviews before anything is sent.
- **Requirement reads score through short skill names.** A read returns `mustSkills` and
  `niceSkills` (one to three words each) beside the requirement phrases; only those lists feed
  the score, since matching whole phrases against a profile misses most of them. Coverage is
  decided at re-score time from the stored read, the profile and the master resume, so editing
  either re-scores without calling Claude. Reads from before `KIT_VERSION` 2 lack the lists and
  leave the keyword score in place until read again. A read can only cap or flag a posting whose
  own text is silent; the regex visa signal still decides blocking.
- **LCA files are saved by hand.** dol.gov answers scripted requests with 403 (bot protection), so
  the app never downloads them; the user saves the yearly Q4 (or latest) workbook from the
  Performance Data page. A year's file is about 80 MB holding a 535 MB worksheet, so the reader
  streams the sheet and the import folds rows into per-group wage lists as they arrive.
- **LCA wages inform, they do not decide.** Filings show attested base pay for H-1B workers, not
  the posting's band, and titles vary, so groups are (employer key, fiscal year, title core,
  state) with sorted wage lists for exact percentiles. Matching needs two shared title words and a
  Jaccard of 0.6, and the score uses it only with three or more filings: up to 4 of 5 salary
  points for unstated pay, never more than stated pay can earn. Employers match like H-1B history
  (alias, exact key, then the busiest prefix key that adds only corporate words, `sameBusiness`),
  including trade names.
- **Notifications are opt-in and local.** `notify` defaults to off. Windows uses a toast under
  Windows PowerShell's registered app id; the script is fixed and encoded, and the title, body and
  click URL travel in environment variables and are XML-escaped inside it, so a job title cannot
  run code. Only a 127.0.0.1 or localhost URL is used as the click target.

- **Form filling is an extension, not page automation.** A browser extension runs in the
  user's own signed-in browser and only on their click, so there is no headless browser, no
  stored session and no risk of submitting by accident. It reads the fill pack from the local app
  with a pairing token instead of storing the profile in the extension, so there is one copy of
  the data. Labels are classified by plain rules (tested without a browser) rather than by Claude,
  so filling is instant, free and predictable; unmatched fields are listed for the user.

- **Contacts come from files the user supplies, and tools meet through files.** LinkedIn is never
  scraped or called: the user exports their own connections, or a local networking tool writes
  `job-autopilot-contacts/1` (name and company required; url, title, activity 0–100, tier,
  lastContact, connected, referral and alumni optional; other fields ignored, notes never read).
  That file is the whole list, so mutes in the other tool carry over by omission; people are
  matched by profile URL, then by name at the same company. `jobs-export` writes
  `job-autopilot-jobs/1` the other way (company raw and normalised, title, url, score, visa
  status, location, remote, first seen, stage, app link). Files rather than HTTP because a
  `file://` page cannot call the local server without loosening its Origin checks.
- **Interview times are local wall-clock text.** They are stored as `YYYY-MM-DDTHH:MM` with no
  zone and exported as iCalendar floating times, so an interview stays at the time the user typed
  even if the computer's zone changes; "upcoming" compares against local time. The app is
  single-user and local, so there is no other zone to reconcile.
- **Instants are stored in UTC, days are local.** Timestamps are ISO instants; every date shown,
  stored as a date (follow-up, snooze) or compared with "today" goes through `core/day.ts`, never
  through the first ten characters of a timestamp. Plain dates are never shifted, and imported
  application dates are kept at noon UTC so they read as the same day.
- **The digest is a page plus one notification, not email.** Mail to self would need SMTP
  credentials or a mail service (a new network endpoint and a stored secret). A local page and a
  once-a-day desktop notification cover the need with nothing leaving the computer; the
  `digest --notify` command lets an OS scheduler deliver it when the server is not running. The
  last delivery is kept in meta (`digest_last_at`, `digest_last_day`).

## Data model

The tables are described in [data-model.md](data-model.md).

## Sources and their terms

| Source | Endpoint | Terms kept |
|---|---|---|
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Public job-board API; read only. |
| Lever | `api.lever.co/v0/postings/{site}?mode=json` | Public postings API; read only. |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true` | Public posting API; board names are case-sensitive. |
| SmartRecruiters | `api.smartrecruiters.com/v1/companies/{id}/postings?limit=100&offset=n`, then `/postings/{id}` for descriptions | Public Posting API; read only; at most 20 list pages and 40 detail calls (4 at a time) per fetch. |
| Recruitee | `{company}.recruitee.com/api/offers/` | Public careers-site API; read only; tokens must be DNS labels. |
| Workable | `apply.workable.com/api/v1/widget/accounts/{account}?details=true` | Public widget API; read only. |
| USCIS | `www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-{year}.csv` (FY2009–FY2023) | Public government data; downloaded only on request, 120-second timeout; newer years come from a manual hub download. |
| DOL OFLC | LCA disclosure workbooks from `www.dol.gov/agencies/eta/foreign-labor/performance` | Public government data; never fetched by the app (the site blocks scripted access); the user saves files to `data/lca/`. |
| Claude (Anthropic) | Local `claude` CLI, print mode, subscription login | Opt-in (`ai.enabled`); sends the posting, master resume and answer bank per draft, plus interview notes (thank-you) or recorded questions (prep); on demand only. |
| LaTeX (`pdflatex`) | Local command, `resume.latexCommand` | Optional; compiles tailored `.tex` resumes offline, shell escape off. |
| Remotive | `remotive.com/api/remote-jobs` | At most a few calls a day (6-hour minimum here); credit and link back to Remotive. |
| Arbeitnow | `arbeitnow.com/api/job-board-api?page=n` | Free and keyless; first pages only. |
| Hacker News | `hn.algolia.com/api/v1` (search the `whoishiring` story, then read the item) | Public API; hourly minimum here. |

Every request carries the `job-autopilot/0.1` user agent, a timeout and bounded retries, and is
sent with bounded concurrency (6 by default).

## Security

The server's and extension's protections are in [security.md](security.md).
