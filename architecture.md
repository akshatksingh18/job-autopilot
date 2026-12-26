# Architecture

How Job Autopilot works now, and why it is built this way.

## Shape

One Node process and one SQLite file. Data flows in one direction:

```
sources/ (ATS boards, feeds) --RawJob--> db/store.ts upsertListing --enrich--> jobs table
refresh.ts: fetch all listings (bounded concurrency) -> upsert -> close missing -> rescoreInTurns(profile, H-1B history, visa filings)
employers.ts: USCIS H-1B files (hub CSV or data/h1b/) -> sources/h1b.ts read row by row -> h1b table
employers.ts: DOL LCA workbooks (download or data/lca/) -> sources/xlsx.ts stream -> sources/lca.ts rows -> LcaAggregate -> lca table
web/server.ts and cli.ts: read the store, change pipeline / searches / profile / config
```

| Module | Role |
|---|---|
| `core/types.ts` | Shared types and constants (sources, levels, stages, records). |
| `core/text.ts` | HTML to text (including Greenhouse's entity-escaped HTML), normalisation, word-boundary term matching that copes with `c++` and `.net`. |
| `core/visa.ts` | Work-authorisation detection with evidence excerpts; precision first. |
| `core/years.ts` | The minimum years a posting asks for: the highest that applies to everybody, the lowest among choices, preferred years only when none are required. |
| `core/enrich.ts` | Seniority, country, workplace, salary; `ENRICH_VERSION`. |
| `core/workplace.ts` | Where the work happens in the posting's own words (hybrid, in the office, remote), precision first with the quote; `enrich.ts` stores it when the source and place say nothing. |
| `core/score.ts` | Explainable 0–100 fit score with parts, flags, hard-mismatch caps and a blocked bit. |
| `core/duplicates.ts` | Which stored postings are the same opening and which one stands for it; `Store.linkDuplicates` writes the answer to `duplicate_of`. Also finds nearly the same text under another company name, which is only warned about. |
| `core/search.ts` | Saved-search matching with a reject reason, sort orders on Jobs and dedupe keys. |
| `core/tuning.ts` | Exclusion suggestions from dismissed titles against kept ones, computed on each view of Searches; only the ignored terms are stored (meta `tuning_ignored`). |
| `core/insights.ts` | Analytics over application histories: funnel, segments, response time, stale list. |
| `core/day.ts` | Calendar-day helpers: the local day of a time, a day as written in a letter, how long ago in words, day arithmetic, the Monday of a week, and working days (weekends and US holidays left out). |
| `core/deadline.ts` | The application deadline a posting states (cue words then a date, precision first); computed from the text on each view, nothing stored. |
| `core/requirements.ts` | Degree asked, office days a week and relocation statements, precision first; computed from the text on each view and score, nothing stored. |
| `core/applylimits.ts` | An employer's cap on applications and its wait before applying again, and how much of the cap your own applications used; computed on each view, nothing stored. |
| `core/reviewing.ts` | Whether applications are read as they arrive, how soon they reply, hiring at several levels, required hours, whether an interview is in person, and whether the shown pay counts commission; computed on each view, nothing stored. |
| `core/interviewsteps.ts` | The interview stages a posting lists under its own heading, and whether they include work on your own time; computed on each view, nothing stored. |
| `core/benefits.ts` | Benefits a posting offers, with stated amounts and its words; duties and refusals are left out; computed on each view, nothing stored. |
| `core/airules.ts` | What an employer says about using AI to apply (no, limits, yes, guide) and about AI reading applications, precision first with the sentence; computed per job page, nothing stored. |
| `core/success.ts` | The goals a posting lists under its own "what success looks like" or first-months heading; computed on each view, nothing stored. |
| `core/team.ts` | Who the role reports to and the size of its team, told apart from the company's size (also read) and past experience; computed on each view, nothing stored. |
| `core/funding.ts` | How the employer says it is funded (listed, raised, its own money, investors it names), with the sentence; computed on each view, nothing stored. |
| `core/hirechecks.ts` | Background, drug, driving and credit checks an offer depends on; computed on each view, nothing stored. |
| `core/residency.ts` | Places a posting says you must live (states, cities, time zones), states it will not hire in, and whether a remote job leaves yours out; a must-live list is judged only when every place is recognised, nothing stored. |
| `core/conditions.ts` | Share of travel, on-call duty and night, weekend or shift work a posting states, with the sentence; computed on each view and search, nothing stored. |
| `core/jobtype.ts` | Job type (source field, title, sentences about this job) and unpaid or unusual-pay wording, precision first with quotes; computed on each view and score, nothing stored. |
| `core/opening.ts` | Whether a posting is closed, a talent pool or evergreen, from its title and sentences, precision first; computed on each view and score, nothing stored. |
| `core/asks.ts` | What a posting asks applicants to send (cover letter, samples, transcript, wording and its short token, email address), precision first with the sentence, and the wording it aims at AI software; computed on each view, nothing stored. |
| `core/sourceyield.ts` | What each watched board and enabled feed has led to (jobs seen, matches, tracked, replies) and when to question one; computed on each view of Progress, nothing stored. |
| `core/boardmatch.ts` | Names to try for an employer's board, and what proves a board that answered is theirs. |
| `core/watch.ts` | Employers with no watched board that are worth watching (pipeline, contacts, strong feed matches), the watched-name matching and the ranking; only turned-down employers are stored (meta `watch_ignored`). |
| `core/review.ts` | Last four calendar weeks side by side (applied, first answers, interviews, offers, rejections) and a short reading against the weekly goal; computed on each view of Progress and by `insights`, nothing stored. |
| `core/skillgaps.ts` | Skills that stored requirement reads keep asking for and the profile and resume do not show, computed on each view of Progress. |
| `core/todayqueue.ts` | Today's one list: every digest entry and any from the people pages, by urgency, one per job; what was set aside is kept in meta `today_aside`. |
| `core/fitwords.ts` | The score as a word, what counts as a likely fit, the stretch note and the few reasons that count most, from the stored parts. |
| `core/streak.ts` | Weeks in a row at the weekly goal, and the best run. |
| `core/excerpt.ts` | The start of a posting, cut at a sentence. |
| `core/passreasons.ts` | The one-tap reasons for passing on a job (kept as the timeline note) and the setting a repeated one suggests. |
| `core/plainsearch.ts` | The Jobs filter box: plain words read as filters by rules, what was understood in words, taking one filter out again, and what to offer when nothing matches; runs in memory over the open list, nothing stored. |
| `core/places.ts` | One table of countries, states and cities behind both the US-or-elsewhere split and the country filter. |
| `core/placewords.ts` | States and cities as people type them in the filter box, and which locations each one covers. |
| `core/roles.ts` | Groups one role posted once per city: same employer, title and visa status with matching text; computed per request, stored nowhere. |
| `core/similar.ts` | Similar open jobs elsewhere (likely fits first, then weighted title words, level, place, recency) and the best others at the same company; computed per job page. |
| `core/stillopen.ts` | Whether a posting still looks open, from its last sighting, age, the company's posting pattern, reposts and `core/opening.ts`; computed per view. |
| `core/market.ts` | What open jobs that fit ask for, who is hiring now and titles worth adding; computed per view of Progress, only the titles turned down are stored (meta `titles_ignored`). |
| `core/keypoints.ts` | What a posting says you would do and what it asks for, from its own lists: stated requirements first, then who would suit, or what is preferred when neither is given; travel, desk-work and age lines are left out. The posting's text from "About the role" on when it has no lists. |
| `core/aimedatai.ts` | Finds a line written for AI tools and strips invisible characters before Claude reads a posting. |
| `core/marketpay.ts` | Stated yearly pay of open jobs that fit, by country and currency, with a minimum sample; computed per view of Progress. |
| `core/countries.ts` | Every country a posting's location names (each place in a list read by itself), and a common visa route per country with its official page; computed per request. |
| `core/setup.ts` | What is left to set up, in order. |
| `core/find.ts` | The Find box: jobs, companies, contacts and pages by name; the everyday words for pages and their parts sit with the menu in `web/layout.ts`. |
| `core/whattochange.ts` | What the user's own results suggest changing, silent on thin evidence. |
| `core/guide.ts` | Splits the guide's Markdown into sections, finds its checklists, and changes one checkbox in the text; ticks of an earlier day don't count. |
| `guidefile.ts` | Reads the files in `guide.files` on each view, and writes one-time ticks back. |
| `today.ts` | Today's entries and the application rows, shared by the pages and Claude's tools. |
| `core/peopletoday.ts` | Checks what the people pages offer for Today and turns it into queue entries under hashed keys; nothing stored. |
| `core/export.ts` | iCalendar (RFC 5545 escaping and folding) and CSV (formula-safe) exports. |
| `core/pauses.ts` | How long a job service that answered "too many requests" is left alone: 50 minutes, doubled each time it refuses again up to a day, or as long as it asks. Kept in meta `pauses`. |
| `core/refreshstate.ts` | How the last full refresh went, and the line shown when many sources did not answer or the check never finished; whether the app should check by itself. |
| `sources/http.ts` | `fetch` with a limit on each wait and on the whole download, retry on 429/5xx (sitting out a Retry-After of up to 30 s; a longer one is reported at once, not cut short), network errors and stalled bodies, version tags (`fetchTextIfChanged`), a swappable fetcher for tests, and `mapLimit`. |
| `sources/ats.ts` | Parsers for seven ATSs, per-ATS token rules, board URLs, listing keys, SmartRecruiters paging and detail calls (`BoardContext`), unchanged boards (`BOARD_READING` goes up when a parser reads differently), slug discovery. |
| `sources/h1b.ts` | Format-tolerant H-1B Employer Data Hub reader (delimiter, encoding and column-name detection; a column or a row per count), employer-name keys, download URLs. |
| `sources/uksponsors.ts` | UK register of licensed sponsors: finding the current file, parsing it by employer name, and how well a name fits a company. |
| `sources/xlsx.ts` | Dependency-free streaming `.xlsx` reader: zip central directory, raw inflate, shared strings, rows as string arrays; no zip64. |
| `sources/lca.ts` | The files linked from the DOL page and which are newest, LCA disclosure rows (certified, full-time, annualised wages, new hire or not, placed elsewhere or not), title cores, US-state detection, `LcaAggregate`. |
| `sources/iepermits.ts` | Irish employment permits by employer: finding the year's file (that host and file name only), reading its rows and the months covered; name fit is shared with `sources/uksponsors.ts`. |
| `core/filings.ts` | What an employer's filings say about sponsorship: per year, main titles and states, whether it mostly places staff, their wording, and whether a newer quarter is due. |
| `core/legalnames.ts` | The legal names well-known brands file under, checked by hand against the files; a listed brand is never matched any other way. |
| `core/pay.ts` | Pay benchmark for a job from an employer's LCA groups. |
| `boardfinder.ts` | Looking up many employers' boards in one go: who to ask, how their jobs would score, saving finds and following them; shared by the CLI and web UI. |
| `employers.ts` | Downloading and importing H-1B files, downloading the UK register and the Irish permits, and downloading or importing LCA workbooks, shared by the CLI and web UI. |
| `notify.ts` | Desktop notifications per platform, with text passed as data. |
| `core/history.ts` | Other applications at the same employer (read by `Store.companyApplications`, matched like contacts) and the focus, reapply and rejection-reason cautions with their thresholds. |
| `core/company.ts` | One employer's view: open roles, tracked applications, cautions and the posting pattern (from `Store.employerJobs`, keyed like company history), computed per request. |
| `core/debrief.ts` | Questions recorded on interviews: reading the lines, the ranked list and what to read before the next round; computed on each view. |
| `core/stories.ts` | Interview stories: validation, themes read from questions and (more strictly) postings by fixed phrases, and matching stories to a posting and a question; only the stories and their ticked themes are stored. |
| `core/outcomes.ts` | Rejection reasons read from a message by ordered precision-first phrases, and where applications end (by round reached and reason) with the pattern notes and their thresholds; only the reason and its sentence are stored. |
| `core/mail.ts` | A pasted employer email: its kind, an assessment's due time and an interview's day, time, length, kind and link, or that it was moved or cancelled, by precision-first phrases, and which tracked application it names; nothing is stored until the user confirms, and never the message. |
| `core/scam.ts` | Signs of a fake job in a pasted email (payment, cheque or equipment, paid tasks, parcels or money passed on, chat-app hiring, identity, bank or login details, remote control, free-mail sender, no interview, too much pay) with quotes; each looks for the thing asked for, because whole-phrase rules missed nearly every reworded message; computed on the preview, nothing stored. |
| `core/contacts.ts` | Contacts from a CSV (RFC 4180 reader; LinkedIn's export has notes above the header) or the `job-autopilot-contacts/1` JSON, validated and clamped, and the referral-note text. |
| `core/applications.ts` | Applications tracked elsewhere from a CSV or copied cells (commas, tabs or semicolons): column, status and date reading (unclear rows are skipped, never guessed), link and role matching keys. `Store.importApplications` matches and writes them; a dry run is the same work rolled back, so the preview cannot differ. Records without a stored posting use source `import`, which is never scored, listed as open or alerted, and `upsertListing` turns one into the real posting when a listing returns it, keeping its id and history. |
| `core/keywords.ts` | Profile skills a posting names against the resume text (not said at all, or only under another alias), for one job or counted across the roles being gone for; computed per request. |
| `core/capexempt.ts` | Whether an employer may be exempt from the H-1B cap, from the posting's words or an unmistakable employer name (precision first); computed per view, nothing stored or scored. |
| `core/preapply.ts` | The checks shown before applying (job page and fill pack), from the job, its own and related applications, company history and contacts; computed on request, nothing stored. |
| `core/cadence.ts` | Quiet-application nudges by stage, days unchanged and follow-ups already recorded (applied jobs past `staleDays` are left to the ghosted list; a booked round needs none), follow-up note text and `firstNudgeDays` (own stage waits can only lengthen the first wait, to at most 14 days; a reply time in the posting replaces it). |
| `core/closeout.ts` | Live applications to withdraw after a recent acceptance, and their notes. |
| `core/decision.ts` | An offer's decision date against other live processes: the date to ask for, the two notes and their timeline markers. |
| `core/newjob.ts` | Dated checklist for starting an accepted job, from the offer's start date; computed per request. |
| `core/startby.ts` | A posting's stated start date and the plan against the latest day you can start; computed per request. |
| `core/muted.ts` | Hidden companies (by employer key and alias), applied to untriaged jobs only. |
| `core/decide.ts` | Rounds of new jobs to decide on. A round is a list of ids (meta `decide_round`, for the day); what became of each is read from the job, so Undo needs nothing more. Jobs put off are in meta `decide_later`. |
| `core/practice.ts` | Interview practice: the questions by line of work, where questions come from, their order, when one comes back, and what can be told about an answer by fixed rules. |
| `core/applylist.ts` | The order of Apply one by one; computed per request. |
| `core/tailorqueue.ts` | The list of resumes to tailor in the background as pure steps (add within the limit, stop, pick up after a restart); the server runs it one at a time and keeps it in meta `tailor_queue`. |
| `core/staffing.ts` | Whether a posting is a staffing agency's, by precision-first phrases or the company name, or a feed's posting names another employer, with the quote; computed on request, nothing stored or scored. |
| `core/piecework.ts` | Whether the work is rating or writing samples to train AI, by firm, title or wording, with the quote; used by the feed filter, the title score and the checks before applying. |
| `core/queue.ts` | Saved and started jobs still unapplied: waiting threshold, next step and order (a follow-up date ahead hides one). |
| `core/snapshot.ts` | Compares the posting kept at applying with the job now (facts and added or removed sentences, ignoring case, punctuation and spacing; both sides enriched by the same rules) and signs each version so "Seen" holds until the next edit. |
| `core/digest.ts` | The daily digest (edited postings, the unapplied queue, quiet applications, offer deadlines, interviews this week and outcomes to record, new matches, follow-ups due, closed saved jobs, likely ghosted, boards to check, weekly goal), its notice and text, its window and once-a-day rule. |
| `core/boardhealth.ts` | Whether a watched board is failing or empty, from the streaks at the end of its fetch log (`Store.runStreak`), with the thresholds. |
| `core/offers.ts` | Offer amounts and form validation, first-year and usual-year pay, the forward-only stage move, the check of a base salary against the employer's LCA filings, and the counter plan (anchors, ask, other asks) with the figures a counter-offer draft may use. |
| `core/callsheet.ts` | The call sheet's application search and the questions to ask, from what the posting leaves out; computed per request (call notes are timeline events). |
| `core/referees.ts` | References: form validation, order, warnings and the heads-up note; computed per request. |
| `core/availability.ts` | Free times to offer around recorded interviews and overlapping rounds, computed per request. |
| `core/interviews.ts` | Interview kinds and outcomes, form validation, the forward-only stage move, whether a round has ended, local time stamps and the Monday-start week. |
| `core/zones.ts` | The zones offered for interview times, wall-clock conversion through `Intl` (no dependency) and the zone an email states. Times are stored local; the given zone is kept only to show theirs. |
| `sources/feeds.ts` | Feed parsers (JSON, RSS and Atom), with per-feed minimum intervals. |
| `db/store.ts` | Schema migrations, listing upserts, dedupe and repost logic, queries, pipeline, searches, fetch log, and the job checkpoints behind Undo (refused if the job changed since; the server keeps only the latest, in memory). Job lists are complete (no default limit) and sorted in JavaScript, since ordering in SQL copies every description through SQLite's sorter. Visa-filing and H-1B totals are counted once and kept in memory until the database changes; `stamp()` tells when it did, and the server keeps Progress's slower figures by it. |
| `backup.ts` | `VACUUM INTO` copy of the database plus settings, profile and tailored resumes into a new or empty folder, never inside the repository outside `data/`. |
| `personalcopy.ts` | The second copy: a small `jobs.db` with only what the user recorded and the jobs it belongs to, written to `backup.folder` when something changed, read back, newest seven kept. An empty list never replaces a copy that has applications. |
| `refresh.ts` | One refresh cycle, version tags kept per board, the second turn for network failures, the detail-call prefilter, new-match alerts and saved-search seeding. |
| `config.ts` | `data/` paths, config and profile loading with validation, saving without ever leaving half a file, `init`. |
| `ai/practice.ts` | Claude's feedback on a practised answer: the prompt, reading the reply, and figures it cannot have read. |
| `ai/claude.ts` | Runs `claude -p` (Claude Code print mode) with structured output for drafts and reads, no tools, no MCP, no settings, no saved session, and an environment without `ANTHROPIC_*` variables. |
| `ai/jobtools.ts` | The tools Claude gets over the store, guide, resume and contacts, and what each answers. |
| `ai/changes.ts` | The three changes Claude may make: checked, made and undone (meta `claude_changes`). |
| `ai/chat.ts` | The Ask Claude panel's question: runs `claude -p` with only `ai/jobtools.ts`, reads the answer and the changes it suggested. |
| `mcp.ts` | The `mcp` command: the Model Context Protocol over standard input and output, written by hand for the few messages it needs. |
| `ai/evidence.ts` | Verbatim quote matching (typography-tolerant) and the numbers-must-be-in-the-quote rule. |
| `ai/wording.ts` | Wording checks on drafts: a bigger part than the original gives, stock cover-note phrases, blanks left in, and sentences already sent to another employer. |
| `core/resume-doc.ts` | Master resume parsing (`.tex` with comments and `excludecomment` environments masked, or text/Markdown) into bullet groups and skill lists with source offsets, and the tailored rendering: only those spans change, unchanged bullets keep their raw source, new text is LaTeX-escaped. |
| `core/tailor-build.ts` | Writes a tailored resume to `data/tailored/<job id>/`, compiles a `.tex` one with `-no-shell-escape` (build folder first on `TEXINPUTS`, then the master's folder) and trims bullets until it has no more pages than the master. |
| `ai/kit.ts` | Kit prompts, JSON schemas, reply validation (tailored resume, cover note, answers, interview prep brief, thank-you note, counter-offer email), requirement coverage and input hashes (`KIT_VERSION`). |
| `core/apply.ts` | The fill pack for the extension: application-page URL to stored job, the answers allowed into forms. |
| `core/formquestions.ts` | Questions forms asked without a saved answer: which wordings are kept and which still lack one (matched by the extension's own classifier). |
| `core/formread.ts` | A form's published questions sorted by what is saved, what is missing and what only the applicant should answer. |
| `core/commonquestions.ts` | Common form questions offered as a start for the answer bank. |
| `core/resumecontact.ts` | Contact details read from the top of the resume and the highest degree from its education section, for empty profile fields; scoring uses that degree and its month directly. |
| `sources/jobform.ts` | A job's form questions from Greenhouse's public API, on request. |
| `open.ts` | For `serve --open` (`start.cmd`): whether the app already runs at its address, and opening it in the browser. |
| `people.ts` | Passes `/people/` through to the people folder's own local server: refuses other sites, finds or starts that server, forwards. The opening page can be changed on its way through, which is how it gets the menu. The app also reads that server's Today summary and contacts itself; `/people/stages` is answered by this app, never passed on. |
| `web/` | HTTP server, escaped HTML templates (`html.ts`), the page shell (`layout.ts`), one file per screen (`today`, `jobs`, `job`, `applications`, `compare`, `decide`, `applyrun`, `practice`, `companies`, `progress`, `settings`, `guide`, `ask`), Markdown as escaped HTML (`markdown.ts`), the forms and panels they share (`views.ts`) and static CSS/JS. `shell.css` and `menu.js` (menu, tabs, menu size) are also loaded by the people pages. |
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
  list. Only complete listings close missing jobs. One read partially closes, through `expireDays`,
  untracked jobs that left it and are older than that. Every month's Hacker News thread shares the
  `hn` key, so a new thread retires the last one's posts. The current thread is read whole, so `wholeSince`
  (when it opened) also closes its untracked posts that were taken down.
- **Dedupe is precision first,** since a wrong match hides a real job. The key is normalised company
  (suffixes and a trailing "AI" dropped) + normalised title (sr→senior, ml→machine learning and similar; what
  brackets say stays unless it is a gender, place or work mode) + location bucket (remote, or the
  first location segment). Two postings of one board are copies only with the same key words, place and
  text; copies from different sources need the same company, a place in common and the same title, or else
  the same level and at least 80% of the text (shared runs of eight words; neither text over twice the other's length). The
  copy shown is the tracked one, else the best source (any ATS 3, Remotive and We Work Remotely 2,
  HN 0 and Jobfound 0 since it rewrites postings shorter, other feeds 1), else the oldest. Links are worked out again for the companies a listing touches
  and for every open posting in each refresh, so a closing copy hands over by itself.
- **Reposts.** A new job whose key matches a closed job links to it with `repost_of` and an
  incremented `repost_count`; scoring flags it as a ghost-job signal.
- **Enrichment is versioned.** Raw source fields (`source_workplace`, `source_salary`) are stored
  so that bumping `ENRICH_VERSION` re-derives every row on the next open. A rules fix therefore
  reaches old jobs without refetching. Dedupe keys are recomputed with it, so a new title spelling
  rule also matches old rows, and duplicate links are worked out again; repost links stay.
- **Scores are stored, not computed per view.** Saving the profile or resume scores every job again, and
  the JSON breakdown is kept for the job page. That, a refresh and the first start after new scoring rules
  score a few jobs at a time (`rescoreInTurns`): all of them in one go took over ten seconds, in which
  the app answered nobody. The latest save takes over from one still being scored, a profile saved during
  a refresh is scored again at its end, and scoring cut short goes on at the next start.
- **Visa detection favours precision.** A false "blocked" would hide real options, so patterns
  need explicit phrasing. Ranking: clearance > citizenship > no sponsorship > sponsors > unknown.
  "Sponsors" is ignored when a negation appears just before it or the line is about another
  country (a refusal for a US job when the line asks for the right to work everywhere else), and a clearance or citizenship that is only preferred does not block.
- **Hard caps instead of weights for deal-breakers.** Keyword overlap could otherwise lift a Staff
  role or a London onsite role to the top for an early-career, US-based profile. Caps (45 for a
  level two or more steps off, 40 for outside the countries, 50 for not remote when remote-only)
  are shown as their own line so the score stays explainable.
- **Paged sources keep stored descriptions.** SmartRecruiters needs one detail call per job, so
  the store passes the ids it already has text for and upserts keep a stored description when
  the incoming copy has none; the content hash is computed on the kept text, so nothing churns.
  A list cut short by the page limit is partial and closes nothing.
- **The hub CSV is read as it arrives and not kept.** The dashboard USCIS embeds on its hub page serves
  one fiscal year as plain CSV, twelve rows an employer. The separate FY2023 file stops part-way through
  the year, so files of their own are used only up to FY2022. A reply for another year than the one
  asked for, or with no approvals in it, replaces nothing.
- **H-1B history is a scoring input, not a filter by default.** USCIS counts first decisions per
  petitioner and fiscal year, which cannot show whether a given team sponsors, so it only fills
  the work-authorisation part when the posting is silent (4 for 10+ new-employment approvals in
  the newest of the last three loaded years with any, 3 for 1–9, 2 for continuing only, 1 when nothing recent; no match drops it to
  1 and flags it). An explicit "no sponsorship" in the posting still blocks. Sponsorship evidence
  becomes a filter only when a saved search asks for it.
- **Employer matching prefers false negatives.** Names normalise to keys without legal suffixes;
  a job's company matches its alias, then its checked legal name, then the exact key with its initials joined or spaced ("usa", "u s a";
  the spelling with the newest year is used), then the petitioner with the most
  approvals whose key starts with the company key plus a space (keys of three or more
  characters), then, for a one-word name of seven or more letters, the key that is the same without its
  spaces ("hexagrid", "hexa grid"). Each fiscal year a file contains replaces that year, so re-imports are safe. H-1B keys
  leave out "and", because newer files write it for "&". Approvals under the business's other names (a
  checked legal name, a trade name on the same record, or corporate words added in the same state) are
  added up, except a record with the same name and year, which is one employer stored under two keys. Other
  states are tried only when nothing is found for the newest year. The
  match type is shown, and a wrong or missing match is fixed with an alias from the job page.
- **Figures over a whole government file are counted once.** Reading one takes seconds when it is not in
  memory, so the loaded years and the employers sponsoring the user's titles are kept in `meta` and
  dropped when a file is loaded.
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
- **LCA files are downloaded only on request.** A year is four files of about 80 MB, each holding a
  worksheet of some 500 MB, so the reader streams the sheet and the import folds rows into per-group
  wage lists as they arrive. The groups are written in batches, so a refresh running beside it never
  waits past its lock timeout. A year is replaced whole, because the stored lists do not say which quarter a
  wage came from. The app asks under its own name; if the site ever refuses that, the files are
  saved by hand instead of working around it.
- **Filings are read beside approvals, not instead.** H-1B files count petitions decided; filings come
  before the petition and cover jobs not decided yet. The work-authorisation part takes the
  stronger (4 for 10+ filings for new hires, 3 for 1–9, 2 for others) and only an employer in neither
  is flagged.
- **LCA wages inform, they do not decide.** Filings show attested base pay for H-1B workers, not
  the posting's band, and titles vary, so groups are (employer key, fiscal year, title core,
  state) with sorted wage lists for exact percentiles. Matching needs two shared title words and a
  Jaccard of 0.6, and the score uses it only with three or more filings: up to 4 of 5 salary
  points for unstated pay, never more than stated pay can earn. Employers match like H-1B history
  (`employerIn`),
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

- **Contacts come from the user's own export.** LinkedIn is never scraped or called. With a people
  folder, its server gives the list whenever it changed; without one the user loads a CSV or a
  `job-autopilot-contacts/1` file (name and company required; url, title, activity 0–100, tier,
  lastContact, connected, referral and alumni optional; other fields ignored, notes never read).
  Either is the whole list, so mutes in the people pages carry over by omission; people are
  matched by profile URL, then by name at the same company.
- **One owner for each shared fact.** Stages and fit scores live here; people, notes and messages in the
  people folder. The people pages change a stage through `/people/stages`, with the same checks, history
  and Undo as this app's own buttons, and their folder reads jobs and scores from this database, read-only.
  "Asked for a referral" is a mark on the job and the person, not a stage.
- **Every job gets its real score.** A job outside the profile's countries is marked `abroad` instead of
  capped, and the default lists, Today, alerts and counts leave it out until a country is picked.
- **People pages are passed through, not copied in.** A separate tool on the same computer owns the
  people, notes and messages. This app shows that tool's pages at its own address so both feel like
  one app. Notes, messages and muted people stay in that tool's folder and never enter this database;
  nothing of it enters the repository. It reads one summary for Today, holds it in memory and treats it as untrusted input.
- **One menu, drawn here.** The people page marks four places with `<!--shell:NAME-->…<!--/shell-->`:
  `menu`, `mark` (the heading's icon), `actions` (Ask Claude, Employer calling) and `settings` (the Settings tabs). `withShell` in
  `web/layout.ts` replaces what is between them as the page passes. A page without the marks keeps its
  own menu, and the marked page opened as a plain file does too, so either side can be updated alone.
  Links carry `data-section` so the page can show which one is open.
- **The list of open jobs is read again only when a job changed.** Reading it takes about a second, so
  the store keeps it until a minute after its last use. Triggers on `jobs` count this process's writes
  to it, and any write by another process drops it. Stages are read fresh each time, so saving or
  applying never reloads it. A question about a few jobs (one company, a least score, tracked
  stages) is looked up directly while no list is kept, which is why Today opens fast after a start.
- **Suggest in the panel, do from Claude Code.** Both run the same tools. The panel starts them with `--suggest`,
  where a change does nothing; the app reads from Claude's own tool calls what it wanted, checks it, and shows a
  button. In Claude Code the user is already in a conversation that can ask, so a change is made at once and can
  be undone there or in the app.
- **Each colour is written once, for both looks.** `shell.css` gives every colour as `light-dark(…)`; `menu.js`
  puts the choice on the page as `data-theme`. A section, stage or level of fit sets `data-hue`, and shared
  parts use the `--c` and `--csoft` that follow. `look.test.ts` holds every pair of text and background to 4.5:1 and
  requires a label or an `aria-label` on every field (a placeholder is not a name).
- **Every screen works without JavaScript.** The script adds the reading pane, tabs inside a job, the
  drawer, Find as you type and the parts that refresh while resumes are tailored (`data-watch`); without it each is an ordinary page or link.
- **Several commands can use one database.** A scheduled refresh, the app and the Claude Code connection may run at
  once, so a transaction takes the write lock at its start and waits up to a minute for another's, and scores are
  worked out before the write that saves them.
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

Each source's endpoint and the terms kept are in [sources.md](sources.md).

## Security

The server's and extension's protections are in [security.md](security.md).
