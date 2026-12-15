# Features

What Job Autopilot does now, and its accepted scope. Planned work lives in `todo.md`.

## Purpose and scope

A personal radar for a job search that values speed, fit and honesty about work authorisation over
volume. It finds new roles within hours of posting, explains why each one fits, hides roles the
user cannot legally take, and keeps one pipeline of everything applied to. It runs on one
computer, and the user's data stays there.

Out of scope: unattended mass applying, scraping sites that forbid it (LinkedIn, Indeed),
signing in to job sites for the user, and solving captchas.

## Sources

- **Company ATS boards:** Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee and Workable public
  job-board APIs. Each board returns the company's complete open list, so a job missing on the
  next fetch is marked closed. SmartRecruiters lists come without descriptions, so its
  descriptions are fetched only for new jobs whose title shares a word with a target title and
  whose location is not clearly outside the profile's countries (at most 40 a fetch). Boards are
  added from the Sources page, `add-board`, or `discover`, which probes likely slugs on all six
  ATSs.
- **Employer H-1B history:** USCIS H-1B Employer Data Hub files, downloaded for the newest years
  USCIS serves directly (FY2021–FY2023) or imported from a hub download saved in `data/h1b/`
  (any year; comma or tab separated, UTF-8 or UTF-16, renamed columns tolerated).
- **Employer LCA wages:** DOL Labor Condition Application disclosure workbooks (H-1B, H-1B1 and
  E-3), saved by hand in `data/lca/` because the DOL site refuses scripted downloads. Only the
  latest quarter per fiscal year is read (quarters are cumulative), keeping certified full-time
  filings with annualised offered and prevailing wages and the wage level.
- **Feeds:** Remotive (remote jobs; fetched at most every 6 hours per its terms, with a link back
  to Remotive), Arbeitnow (first pages only), and the current Hacker News "Who is hiring?" thread
  through the Algolia HN API. The pipe-separated headers of HN comments are parsed into company,
  role and location.

## Understanding each job

- **Enrichment:** seniority from the title (intern to director, including L3–L7 codes), minimum
  years asked, remote / hybrid / onsite, US or other country, and salary from structured fields
  or from the text (ranges, k-suffixes, hourly, monthly).
- **Work-authorisation signals:** quoted evidence for "no sponsorship" (including OPT, CPT and
  F-1 exclusions and "without current or future sponsorship"), "sponsors visas", "citizenship
  required" (including ITAR and US-person rules) and "clearance required", plus E-Verify
  mentions, which matter for STEM OPT. The bare word "sponsorship" is ignored, to avoid false
  hits.
- **Sponsorship history:** each company is matched to a USCIS petitioner (alias from config, then
  the exact normalised name, then the busiest petitioner whose name starts with it, and "DBA"
  trade names). When a posting says nothing about sponsorship, recent new-employment approvals
  raise the work-authorisation part and no match lowers it, with the numbers in its detail line.
  The job page says how the employer was matched and, for prefix matches or no match, offers a
  field to set the company's USCIS name, which is saved to `employerAliases` and re-scores.
- **Explainable fit score (0–100):** title, skills, seniority, location, freshness, salary and
  work authorisation, each with its points and a sentence of detail, minus avoid-keyword
  penalties. Hard mismatches cap the total and show as a "Hard mismatch" line: two or more levels
  off target, onsite outside the chosen countries, or not remote when remote-only. Jobs that
  need sponsorship the posting rules out are marked blocked and hidden by default. Once Claude
  has read a job's requirements, the skills part counts the posting's own must-have skills (75%)
  and nice-to-have skills (25%) that the profile or master resume covers, and names the missing
  must-haves; a read that finds no sponsorship on an otherwise silent posting caps the total at 40
  for someone who needs it. Unread jobs keep the keyword score. With LCA wages loaded and at
  least three similar filings, a posting without pay is scored on the employer's filed median
  against the profile minimum, and posted pay below the middle half of the filings is flagged.
- **Pay on file:** the employer's certified LCA filings from its two latest loaded years for
  similar titles (level words ignored), narrowed to the posting's state when it has three or more:
  offered-wage 25th percentile, median and 75th percentile, the median prevailing wage and usual
  level, the most-filed titles, and whether the posted range is below, within or above them.
- **Duplicates and reposts:** the same role from several sources is merged, preferring the ATS
  copy. When that copy closes, the next one takes over. A role that closes and reappears is
  linked to its earlier posting and flagged "Reposted Nx", a ghost-job signal.

## Working the search

- **Today page (daily digest):** what needs attention, for the past day, three days or week:
  offer deadlines in the coming week, interviews from today to a week ahead, past interviews from
  the last two weeks with no outcome yet (with a reminder that a thank-you note is the user's to
  send), follow-ups due, new untriaged matches at or above `alertScore` (with Save and Dismiss), saved or
  in-progress jobs whose posting closed, quiet applications that merit a nudge (applied 7+ days,
  screening 7+, interviewing 5+ days unchanged, with a one-line suggestion each: first or second
  check-in, ask for status or timeline, or a last ask when quiet for `staleDays`; hidden while a
  follow-up date is ahead), applications that look ghosted, and boards that need a look (below). Follow-up and quiet rows can be
  snoozed 3, 7 or 14 days, and at the applied, screening and interviewing stages marked "I
  followed up", which notes it on the timeline and hides the row for `followUpDays` (7 when 0)
  without restarting the quiet count; two unanswered follow-ups change the advice to letting it
  rest. Each quiet row has a short note for its stage to copy and send yourself. The same digest
  comes as one desktop notification a day after `digestHour` while `serve` runs (Sources page
  setting; needs `notify`), or from `digest --notify`, which an OS scheduler can run; it covers
  the time since the last digest, at most a week. A weekly goal (`weeklyGoal`, default 10, edited
  on Today; 0 hides it) shows applications since Monday as a tile and progress bar, and in the
  digest text.
- **Inbox:** stat tiles (open, new in 24 hours, companies, applied, interviewing, duplicates
  merged), tabs per saved search with counts, a New / All open / Dismissed view, a text filter,
  one-click Save or Dismiss, an "H-1B n new" badge, and "New" markers on jobs first seen since
  the last "Mark all seen", and an "Applied here ×n" badge on untracked jobs at an employer where
  you already track n other applications (reposts of the same job excluded).
- **Saved searches:** standing filters (keywords, title keywords, exclusions, remote-only, maximum
  age, minimum score, hide blocked, sponsorship evidence, sources), seeded from `config.json` and
  edited in the UI. "Sponsorship evidence" keeps jobs whose posting says it sponsors or whose
  employer had new-employment H-1B approvals.
- **Suggested exclusions (Searches page):** a title word or two-word phrase found in three or more
  distinct dismissed roles (company and title) and in nothing saved or applied to, never one from the
  target titles, skills or preferred cities. Each shows how many untriaged jobs it touches, with
  examples, and is applied only by its own button: add it to the profile's avoid keywords (lowers
  the score and re-scores), exclude it from one saved search, or mark it not useful (undone for all
  at once). Terms already avoided, or excluded by every enabled search, are not offered.
- **Job page:** the score breakdown with bars, visa evidence quotes, the employer's H-1B history
  by fiscal year, its pay on file, facts, other postings of the same role, links to the posting and apply page,
  interviews, your history with the company, people you know there, and the description as plain text.
- **Interviews:** each job keeps its rounds (local date and time, length, kind: recruiter screen,
  hiring manager, technical, onsite, final or other; who, where, prep notes) with an outcome of
  passed, not moving on or cancelled. Adding one notes it on the timeline and moves the job
  forward (a screen to Screening, any other round to Interviewing), never backwards. A video link
  shows as "join link".
- **Offers:** a job's offer (base, target bonus, equity a year, sign-on, relocation, paid days off,
  start date, decision deadline, notes; amounts like `150k` or `$150,000`). Recording one moves the
  job to Offer from any earlier stage. The job page shows first-year and usual-year pay, and, with
  LCA filings loaded, where the base falls among the employer's similar certified filings and a
  warning when it is under their median prevailing wage (an H-1B petition must pay at least the
  prevailing wage). Pipeline compares every offer side by side with days left to decide.
- **Negotiation helper:** each offer gets a reasoned counter built only from facts the app holds:
  the employer's similar certified filings (median prevailing wage, median, top of the middle half)
  and the user's other offers with a higher base. The ask is the highest of those, rounded up to
  $1,000; with none above the base there is no ask. It also lists other things worth asking for
  (sign-on, equity, relocation, more days off, more time to decide). With Claude on, it drafts a
  polite counter-offer email that may use only the offer, those figures and the user's stated
  priorities; other numbers, or a draft that leaves out the ask, are flagged. It needs no resume,
  never names another employer and is never sent by the app.
- **Referral helper:** contacts come from a CSV the user exports (a LinkedIn `Connections.csv` or
  any sheet with name and company columns) or from a `job-autopilot-contacts/1` JSON file a local
  networking tool writes, pasted on Companies or loaded with `contacts-import`. They match job
  companies by normalised employer name and aliases. The job page lists them, strongest recorded
  relationship first, with the tool's tier, alumni and referral-status badges, a referral note to
  copy and send yourself, and "I asked …", which notes the ask on the timeline and sets a follow-up
  in five days if none is set. The inbox shows a contact count per job and Companies a People
  column. A JSON import is the whole list (people it leaves out are removed); after one, a CSV
  replaces the list only when asked. "Remove all" needs a ticked box. The app never contacts anyone.
- **Company history:** the job page lists your other applications at the same employer (name or
  alias; saved and dismissed jobs and duplicates of this role left out) with stage and applied date.
  It warns when two or more other roles were applied to in the last 30 days (pick the best fit) and
  when one was rejected in the last 90 days (some employers ask candidates to wait before
  reapplying). Deterministic; nothing is sent anywhere.
- **Companies page:** every company with open jobs, its best score, pipeline count and latest
  H-1B year; and the busiest tech and professional-services sponsors (NAICS 51 and 54) not yet
  seen in the jobs, each with a "Find board" link into discovery.
- **Boards worth watching (Companies page):** up to 25 employers whose own job board is not watched
  but who are in the pipeline (dismissed jobs aside), have an untriaged feed match at or above
  `alertScore`, or employ a contact, ranked by applications, feed match, saved jobs and people
  known. A watched board covers its company name or token and the names its jobs carry, allowing
  for aliases and shorter or unspaced forms. Each has "Find board" and "Not this one" (undone for
  all at once), and a job that came from a feed says so on its page with the same link. Adding the
  board stays the user's click.
- **Pipeline:** stages saved → applying → applied → screening → interviewing → offer, plus outcomes
  (accepted, rejected, withdrawn, no response, dismissed). Each change is a timeline event with an
  optional note. The first "applied" date is kept, and the job keeps notes and a follow-up date.
  The Pipeline page shows a board per stage and the follow-ups that are due. Moving a job to
  "applied" sets a follow-up date `followUpDays` later (default 7) unless one is already ahead.
- **Insights page:** the funnel (applied, heard back, screened, interviewed, offer) with rates,
  median days to the first response, applications per week, and heard-back and interview rates
  by score band, sponsorship signal, source and, once sent records name one, resume version. It
  also lists likely-ghosted applications
  (applied, unchanged for `staleDays`, default 21, with no follow-up ahead), each with a
  one-click "Mark no response". `insights` prints the pipeline figures in the CLI.
- **Skill gaps (Insights page):** skills that two or more roles Claude has read ask for and neither
  the profile nor the master resume mentions, must-haves first, with how many roles ask and linked
  examples. Dismissed jobs are left out and the same role from two sources counts once; nothing new
  is sent to Claude.
- **Exports:** follow-up dates and interviews as an `.ics` calendar file (stable event ids, so
  re-importing updates events; interviews are timed events in local time, and a cancelled one is
  exported as cancelled so calendars drop it) and applications as CSV, with cells that start like a formula neutralised.
  `jobs-export <file>` writes open matches as `job-autopilot-jobs/1` JSON (job facts, score, visa
  signal, stage and a link back to the app; no profile data) for a local networking tool to show
  next to the people it knows; the user picks the path, outside the repository.
- **Application kit (opt-in, Claude):** on each job page, Claude reads the posting into
  must-haves and nice-to-haves (plus years, degree, sponsorship, clearance, travel, on-call and a
  two-line summary) and marks each one "have" or "gap" against the profile skills and resume. It
  also drafts up to six resume bullets, a short cover note, and answers to pasted application
  questions. Every claim must quote the master resume or the answer bank, and a local check
  rejects quotes that are not found and numbers that are not in the quote. Bullets list the
  requirements the resume has no evidence for. Salary, demographic and criminal-history
  questions are always left blank for the user. Drafts note when the resume, answer bank or
  posting changed since they were made.
- **Interview prep and thank-you notes (Claude):** a prep brief tuned to the next scheduled round
  (topics they will probe; likely questions, each with the posting phrase behind it and flagged
  when that phrase is not in the posting; talking points that must quote the resume; honest
  handling of gaps; questions to ask). After an interview, a short thank-you note from that
  interview's own notes and the resume, with invented numbers and unmatched claims flagged; it is
  shown for copying, and the app never sends it. Today links each interview awaiting an outcome
  to it.
- **What was sent:** an edited draft (or anything else) can be recorded as sent, optionally
  marking the job applied and naming the resume version used. Records are permanent (the database
  refuses edits) and show their time and content hash.
- **Materials page:** the master resume (`data/resume.md`; saving it re-scores), named resume
  versions (a new one starts from the master), the answer bank, and the Claude
  switch and model (Sonnet, Opus or Haiku). Claude runs through the Claude Code CLI on the
  subscription login, never an API key.
- **Profile page:** edits the targeting profile and re-scores every open job on save. It also
  holds the contact details (name, email, phone, location, LinkedIn, GitHub, website) and the
  "authorised to work today" answer used only for form filling.
- **Form filler (browser extension, review before submit):** an unpacked Chrome or Edge extension
  in `extension/` adds a **Fill from Job Autopilot** button to Greenhouse, Lever and Ashby
  application pages. Pressing it fills empty fields only, highlights each one, and lists the
  required fields left for the user. It fills contact details, the sponsorship and
  work-authorisation questions, and questions that match the answer bank or this job's checked
  Claude answers. It handles text fields, native selects, yes/no radios, toggle-button yes/no
  questions (Ashby) and searchable dropdowns (React Select on Greenhouse's job boards), where it
  opens the menu, picks the one matching option and types the city to search location
  suggestions. A dropdown whose options do not clearly match (for example several "Yes, <visa>"
  choices) is left for the user. On multi-step forms the button stays, and each press fills the
  step on screen. It never presses submit and never touches
  file uploads, captchas, passwords, signatures, consent boxes or voluntary self-identification
  questions (gender, race, veteran, disability and similar). The Materials page shows the pairing
  token it needs. After a fill on a job the app knows, a new or saved job moves to "Applying",
  with a timeline note saying the form was filled and not submitted by the app.
- **Board health:** a watched board is flagged when its last three or more fetches all failed over
  at least a day, or when it has listed no open job on three or more fetches for two weeks. The
  flag shows on Sources and Today (and in the digest and its notification) with a "Find board" link
  that searches for the company's new board; removing the old one stays the user's click.
- **Sources page:** each board's open count and last fetch result (failures shown with their
  error), feed status, board discovery, adding or removing boards, the notification switch and a
  test button, the loaded H-1B years with download and import buttons, and the loaded LCA years
  with an import button.
- **New-match alerts:** each refresh reports new jobs scoring at least `alertScore` (default 70)
  in its CLI output and the UI's refresh message. With `notify` on, it also shows a desktop
  notification (Windows toast, macOS Notification Center, Linux `notify-send`) listing the top
  three; clicking the Windows toast opens the inbox.
- **CLI:** `init`, `fetch`, `serve` (with optional periodic refresh), `discover`, `add-board`,
  `h1b-download`, `h1b-import`, `lca-import`, `contacts-import`, `jobs-export`, `digest`, `insights`, `ai-check`, `ai-read` (requirement reads, which re-score, for the best
  matches, one at a time), `list` and `stats`.

## Privacy and safety

- Everything is stored in `data/` on the computer, which Git ignores.
- The web UI listens on this computer only; its protections are in
  [architecture.md](architecture.md#security).
