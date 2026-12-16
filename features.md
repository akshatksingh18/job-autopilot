# Features

What Job Autopilot does now, and its accepted scope. Claude drafts, materials and the form filler
are in [applying.md](applying.md); planned work lives in `todo.md`.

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
  or from the text (ranges, k-suffixes, hourly, monthly). A number after the job noun ("Engineer 2",
  "SDE 3") reads like I, II and III, and years are read from "N+ years of software development" as
  well as "years of experience".
- **Application deadlines:** a date the posting states right after words like "apply by" or
  "applications close" (the latest, if several) is shown on the job page with its quote and, within
  14 days or once past, as an inbox badge and a before-you-apply check. A saved or started job
  closing within 14 days is listed on Today at once, ahead of the rest, and the calendar export adds
  an "Apply by" day for saved and started jobs. Dates without such words are ignored.
- **Work-authorisation signals:** quoted evidence for "no sponsorship" (including OPT, CPT and
  F-1 exclusions and "without current or future sponsorship"), "sponsors visas", "citizenship
  required" (including ITAR and US-person rules) and "clearance required", plus E-Verify
  mentions, which matter for STEM OPT. The bare word "sponsorship" is ignored, to avoid false
  hits.
- **Sponsorship history:** each company is matched to a USCIS petitioner (alias from config, then
  the exact normalised name, then the busiest petitioner whose name is it plus corporate words
  such as Labs or Technologies, so "Cohere" never matches "Cohere Health", and "DBA" trade names). When a posting says nothing about sponsorship, recent new-employment approvals
  raise the work-authorisation part and no match lowers it, with the numbers in its detail line.
  The job page says how the employer was matched and, for prefix matches or no match, offers a
  field to set the company's USCIS name, which is saved to `employerAliases` and re-scores.
- **Explainable fit score (0–100):** title, skills, seniority, location, freshness, salary and
  work authorisation, each with its points and a sentence of detail, minus avoid-keyword
  penalties. Titles are compared with abbreviations and spellings written one way (ML, SWE, Sr,
  back-end). Partial title credit comes from the words that name the work, not "engineer" or
  "senior"; sharing only a field such as AI or data with an engineering target earns half unless
  the title is an engineering or research one; "Member of Technical Staff" counts as an engineering
  title and not as staff level; and a title naming another function (sales, marketing, docs, recruiting and similar)
  earns at most 5 unless a target title names it. A long skill list reaches full skill points at
  half its weight, since a posting names only a handful of tools. Hard mismatches cap the total
  and show as a "Hard mismatch" line: two or more levels off target, a years ask three or more
  above the profile's, onsite outside the chosen countries, or not remote when remote-only. Jobs that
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
  send), follow-ups due, new untriaged matches at or above `alertScore` (with Save and Dismiss), open jobs
  saved for 3+ days or started 1+ day and not yet applied to (below), saved or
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
- **Saved, not applied yet (on Today):** best score first, blocked ones last, each with the days
  waiting, the posting's age and one next step: finish a started application, ask a known contact
  for a referral, apply after having asked, apply or let go a posting up 30+ days, or apply while
  it is recent (a repost is called out). Buttons open the apply page, mark it applied, dismiss it
  or snooze it. A follow-up date still ahead hides the job; once due it returns here rather than
  under follow-ups. Imported records are left out, having no posting known to be open.
- **Inbox:** stat tiles (open, new in 24 hours, companies, applied, interviewing, duplicates
  merged), tabs per saved search with counts, a New / All open / Dismissed view, a text filter,
  one-click Save or Dismiss, an "H-1B n new" badge, and "New" markers on jobs first seen since
  the last "Mark all seen", and an "Applied here ×n" badge on untracked jobs at an employer where
  you already track n other applications (reposts of the same job excluded).
- **Saved searches:** standing filters (keywords, title keywords, exclusions, remote-only, maximum
  age, minimum score, hide blocked, sponsorship evidence, closing soon, sources), seeded from
  `config.json` and edited in the UI. "Sponsorship evidence" keeps jobs whose posting says it
  sponsors or whose employer had new-employment H-1B approvals; "closing soon" keeps jobs whose
  stated application deadline is within 14 days and not past.
- **Days and weeks** are the computer's local calendar: follow-up dates, snoozes, "today", the
  weekly count (from Monday) and shown or exported dates do not move a day early in the evening.
- **Suggested exclusions (Searches page):** a title word or two-word phrase found in three or more
  distinct dismissed roles (company and title) and in nothing saved or applied to, never one from the
  target titles, skills or preferred cities. Each shows how many untriaged jobs it touches, with
  examples, and is applied only by its own button: add it to the profile's avoid keywords (lowers
  the score and re-scores), exclude it from one saved search, or mark it not useful (undone for all
  at once). Terms already avoided, or excluded by every enabled search, are not offered.
- **Job page:** the score breakdown with bars, visa evidence quotes, the employer's H-1B history
  by fiscal year, its pay on file, facts, other postings of the same role, links to the posting and apply page,
  interviews, your history with the company, people you know there, and the description as plain text.
- **Before you apply:** until an application is sent, the job page and the form filler list what to
  look at first, most serious first: already applied through another posting, posting closed,
  work authorisation blocked (with the quote), dismissed earlier, hard mismatch and score cautions,
  the company-history cautions, reposts, a posting 30+ days old, and contacts not yet asked for a
  referral. Advice only; nothing is blocked.
- **Changed since you applied:** the posting's text is kept when an application is marked applied
  or later. If the employer then edits the title, location, workplace, pay or description, or lists
  the role again as a new posting, the job page shows what differs (sentences added and removed,
  work authorisation and years asked, the kept text), and Today and the digest list live
  applications until marked "Seen". Reformatting is ignored. An application already sent when
  its posting was first kept is compared from that day, which the page states.
- **Interviews, offers and negotiation:** rounds with outcomes, offer comparison and a reasoned
  counter; see [interviews-offers.md](interviews-offers.md).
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
- **Company page:** one employer (name or alias), opened from the Companies list or a job page:
  open roles by fit, your tracked applications there (closed and imported ones too) with the focus
  and reapply cautions, interviews, people you know, H-1B history, whether its board is watched,
  and its posting pattern from company boards: how long closed roles had been listed (median, from
  five or more), new roles in the past 30 days and reposts. Roles already listed when a board was
  first read are left out of the first two.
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
  by score band, sponsorship signal, source and, once sent records name one, resume version, and
  by how long after the source's posting date you applied (within 2, 3–7, 8–30 or over 30 days;
  shown once any application has a posting date). It
  also lists likely-ghosted applications
  (applied, unchanged for `staleDays`, default 21, with no follow-up ahead), each with a
  one-click "Mark no response". `insights` prints the pipeline figures in the CLI.
- **Source yield (Insights page and `insights`):** for each watched board and enabled feed, the
  jobs ever seen (closed ones too), those no other source is showing instead, how many of those
  score at least `alertScore`, and how many were saved, dismissed, applied to, answered and
  interviewed for. Once a source has been seen for 21 days with nothing saved or applied to, it
  says why it may not be worth watching: everything repeats another source, five or more of its
  jobs were dismissed, or none scored high enough. Removing it stays the user's choice.
- **Skill gaps (Insights page):** skills that two or more roles Claude has read ask for and neither
  the profile nor the master resume mentions, must-haves first, with how many roles ask and linked
  examples. Dismissed jobs are left out and the same role from two sources counts once; nothing new
  is sent to Claude.
- **Exports:** follow-up dates, interviews and application deadlines as an `.ics` calendar file (stable event ids, so
  re-importing updates events; interviews are timed events in local time, and a cancelled one is
  exported as cancelled so calendars drop it) and applications as CSV, with cells that start like a formula neutralised.
  `jobs-export <file>` writes open matches as `job-autopilot-jobs/1` JSON (job facts, score, visa
  signal, stage and a link back to the app; no profile data) for a local networking tool to show
  next to the people it knows; the user picks the path, outside the repository.
- **Imported applications:** applications tracked elsewhere (a spreadsheet, or this app's own CSV
  export) are pasted on Pipeline or loaded with `applications-import`. Company and job title
  columns are required; status, date applied, last update, link, location and notes are used when
  present. Anything past "applying" needs a date applied, and a row with an unreadable date or an
  unknown status is skipped and reported. A preview (`--dry-run`) shows the result before anything
  is saved. A row for a stored posting (same link, or same company and title in a compatible
  location) tracks that posting, and applications already in the pipeline are never changed. The
  rest count in Pipeline, company history, Today and Insights but are not open postings: they are
  not scored or listed in the inbox. A matching posting that a board or feed returns later takes
  over the record and its history.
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
  `h1b-download`, `h1b-import`, `lca-import`, `contacts-import`, `applications-import`, `jobs-export`, `digest`, `insights`, `ai-check`, `ai-read` (requirement reads, which re-score, for the best
  matches, one at a time), `list` and `stats`.

## Privacy and safety

- Everything is stored in `data/` on the computer, which Git ignores.
- The web UI listens on this computer only; its protections are in
  [architecture.md](architecture.md#security).
