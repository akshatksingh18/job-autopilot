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

- **Company ATS boards:** Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Workable and Personio public
  job-board APIs. Each board returns the company's complete open list, so a job missing on the
  next fetch is marked closed. SmartRecruiters lists come without descriptions, so its
  descriptions are fetched only for new jobs whose title shares a word with a target title and
  whose location is not clearly outside the profile's countries (at most 40 a fetch). Boards are
  added from the Sources page, `add-board`, or `discover`, which probes likely slugs on all seven
  ATSs and says when one asked for a pause instead of answering; boards of many sponsors at once come
  from [Companies](companies.md).
- **Employer H-1B history:** the USCIS H-1B Employer Data Hub, downloaded on request for the
  newest fiscal year and the three before it, or imported from a file saved in `data/h1b/` (any year;
  comma or tab separated, UTF-8 or UTF-16, renamed columns tolerated). Each year gives new-employment
  approvals, all others, how many of those moved someone from another employer, and denials. An
  employer that changed its spelling ("USA" or "U.S.A." too) or legal name keeps one history; one with nothing for two years
  is said to have stopped or renamed.
- **UK licensed sponsors:** the UK register of employers licensed to sponsor workers, downloaded
  from GOV.UK on request. UK jobs whose employer is on it for the Skilled Worker route get a badge;
  the job and company pages say which entry matched, its town and any other route or B rating. The
  same name, a trading name or one with only UK-arm words ("UK", "London", "Bank") is a match;
  other corporate words make it a similar name to check, with no badge. A licence is not a promise
  to sponsor, a missing name is not proof of none, and neither changes the score.
- **Irish employment permits:** the permits Ireland issued to each employer this year, downloaded
  from enterprise.gov.ie on request. Irish jobs whose employer was issued some get a badge; the job
  and company pages give the number, the months covered and the entry matched, by the same name
  rules as the UK register. It shows past permits, not a promise, and does not change the score.
- **Employer visa filings:** the Labor Department's Labor Condition Applications (LCAs: H-1B, H-1B1
  and E-3), downloaded on request for the newest fiscal year, or imported from workbooks saved in
  `data/lca/`. Each quarter's file holds only that quarter, so all of a year's are read. Certified
  full-time filings are kept with annualised offered and prevailing wages, the wage level, whether
  the filing brings someone in (a new job or a move from another employer, not an extension) and
  whether the person works at another company's site. Job sources lists the quarters loaded and says
  when a newer one has probably been published.
- **Sponsoring now:** the filings are years newer than the USCIS files, so they show employers too
  young for those. The job and company pages give filings per year, how many were to hire someone new,
  the main titles and states, and a warning when most place people at other companies; a posting
  that is silent on sponsorship is scored on the stronger of the two records. A filing shows the
  company sponsors, not that a visa was granted.
- **Legal names:** well-known brands that file under another name (ElevenLabs as Eleven Labs,
  Together AI as Together Computer) are matched to it from a small checked list, which also stops a
  namesake being taken for the brand. When nothing matches, the job page offers names on file that
  start the same; **This is them** saves the choice.
- **Feeds:** Remotive (remote jobs; fetched at most every 6 hours per its terms, with a link back
  to Remotive), Arbeitnow (first pages only), and the current Hacker News "Who is hiring?" thread
  through the Algolia HN API. The pipe-separated headers of HN comments are parsed into company,
  role and location, and a role missing there is read from the text. People looking for work there are left
  out, and a post taken down from the thread closes. Jobs that left another partly read
  feed close after 30 days. Five more are off until switched on under Job sources: We Work Remotely,
  MoAIJobs, Himalayas (with its own search words and levels), Jobfound and Jobicy (remote jobs of the
  last seven days, by industry and place). They carry every profession, so only titles that
  share a word with a target title are kept, and typing jobs and paid tasks that train AI are dropped.

## Understanding each job

- **Enrichment:** seniority from the title (intern to director, including L3–L7 codes), minimum
  years asked, remote / hybrid / in the office (the source's own field, then the place, then the
  posting's words; see [posting-facts.md](posting-facts.md)), US or other country, and salary from structured fields
  or from the text (ranges, also with a dropped zero such as "$143,00 to $210,000", a single base salary, a lowest figure such as "$220,000+", shown as "from $220,000", k-suffixes, hourly rates, monthly, Indian lakhs a year, other currencies; the US
  dollar range wins when several are given, and a US opening on Ashby takes its US tiers). A number after the job noun ("Engineer 2",
  "SDE 3") reads like I, II and III, and years are read from "N+ years of (or in) software development" as
  well as "years of experience"; number words and looser wording ("10+ years selling software", "Python: 3 years (Required)", "typically 5+ years", "engineers (8+ years)", "Exp: 3-5yrs", "10+ YoE", "at least 2 years leading a team", "4.5+ years", rounded down) count only when no plain figure is given.
  When a posting names several figures, the highest one that applies to everybody counts; between choices
  (a degree or more years, one level or another) the lowest does. Preferred years count only when none
  are required, a wish beside the figure ("5+ years with AWS (Azure is a plus)", ", preferably at a startup") does not make it one, and the employer's own years in business never do.
- **Stated conditions:** application deadlines, degree, graduation window, spoken languages, office days, relocation, where you may or
  may not live, travel, on-call and shift work, job type (contract, temporary, part-time,
  internship), unpaid or commission-only wording, whether it is a live opening, how often you may apply and what it asks you
  to send are read from the posting and shown with its words; see [posting-facts.md](posting-facts.md).
- **Work-authorisation signals:** quoted evidence for "no sponsorship" (including OPT, CPT and
  F-1 exclusions and "without current or future sponsorship"), "sponsors visas", "citizenship
  required" (including ITAR and US-person rules) and "clearance required" (including a federal Public Trust), plus E-Verify
  mentions, which matter for STEM OPT: a profile that prefers E-Verify employers gets the official employer
  lookup beside each US job, since the employer must be enrolled whatever the posting says. For a profile
  that needs sponsorship, each US job also has the official facts on the $100,000 H-1B payment, with
  the page they come from and when it was read. The bare word "sponsorship" is ignored, to avoid false
  hits, and so are refusals that cover only some jobs or visa types. A clearance or citizenship that is only preferred is
  left out. "We sponsor for Germany; elsewhere you need the right to work" counts as a refusal for a US job. "Not guaranteed",
  "case by case" and a refusal only for roles outside engineering are quoted on the job page and block nothing. Export-licence
  sentences do not change the status. The job page quotes one that lists who may do the work (citizens, green card holders, refugees)
  or makes the job or offer depend on a licence. For a profile that needs sponsorship, the checks before applying
  warn about a list and suggest asking about the rest.
- **Sponsorship history:** each company is matched to a USCIS petitioner (alias from config, then
  the exact normalised name, then the busiest petitioner whose name is it plus corporate words
  such as Labs or Technologies, so "Cohere" never matches "Cohere Health", then a brand of seven or more letters
  written as two words, and "DBA" trade names). When a posting says nothing about sponsorship, recent new-employment approvals
  raise the work-authorisation part and no match lowers it, with the numbers in its detail line. These are US
  files, so they count only for jobs that are not clearly in another country. Lists show one visa label a job:
  the posting's words, else the company's record or **No H-1B record**.
  The job page says how the employer was matched and, for prefix matches or no match, offers a
  field to set the name the company files under, which is saved to `employerAliases` and re-scores.
- **H-1B cap exemption (a lead to confirm):** for a profile that needs sponsorship, a job is
  badged "May be cap-exempt" on Jobs, with the reason on its page and on the company page, when
  the posting says so or the employer's name (which alone also badges the Companies list) is plainly a university, college, institute of technology or national
  laboratory (such employers can file at any time of year, without the lottery). A posting that
  says it is not, or that rules sponsorship out, is never badged. It does not change the score.
  Affiliated non-profits and research institutes that do not show this in their name or posting
  are missed.
- **Explainable fit score (0–100):** title, skills, seniority, location, freshness, salary and
  work authorisation, each with its points and a sentence of detail, minus avoid-keyword
  penalties. Titles are compared with abbreviations and spellings written one way (ML, SWE, Sr,
  infra, back-end). Partial title credit comes from the words that name the work, not "engineer" or
  "senior"; sharing only a field such as AI or data with an engineering target earns half unless
  the title is an engineering or research one; "Member of Technical Staff" counts as an engineering
  title (one naming a role beside it, as in "(Software Engineer, Privacy)", is read by that role) and not as staff level; "Architect" is read as staff only when no other level is named and the
  posting does not ask fewer than five years, and neither "Mid-Market" nor a research or programme
  "Fellow" is a level; and a title naming another function (sales, marketing, docs, recruiting, teaching and similar)
  or engineering of another kind (security, test, support, front end, mobile, firmware, hardware, network)
  earns at most 5 unless a target title names it. A long skill list reaches full skill points at
  half its weight, since a posting names only a handful of tools. Freshness falls to nothing after a month, and
  a posting up for over 180 days loses 6 points: in stored data those come down at about half the usual weekly rate,
  so many are no longer being filled. Hard mismatches cap the total
  and show as a "Hard mismatch" line: two or more levels off target, an internship when that is not a target level, a years ask three or more
  above the profile's, a required degree above the profile's, a graduation window or language the profile misses, a remote job limited to places you do not
  live, no wage (above), closed applications or a talent pool, or not remote when remote-only. A job outside the chosen countries keeps its real score and is flagged; For you, Today, alerts, the counts and saved searches that ask for a minimum score leave it out until a country is picked or named, and For you says how many wait there. When a years ask of up to four more is the only cap and the rest reaches 60, the
  score also keeps what the total would be without it ("Worth a stretch"). Jobs that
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
  For a profile that needs sponsorship it adds how many entries that level gets in the H-1B draw
  (one to four), with the USCIS page.
- **One role in several cities:** postings by one employer with the same title, visa status and nearly the
  same text are one line on Jobs, Today and in new-match alerts, showing the best-fitting place and
  "also in ...". The job page links each place, and Not for me can pass on all of them at once
  (undo brings them all back). Each posting stays its own record.
- **Duplicates and reposts:** the same role from several sources is merged, preferring the ATS
  copy. When that copy closes, the next one takes over. Roles whose titles differ in brackets
  ("Engineer (Payments)") and postings of one board with different text stay separate. A job two sources
  list under different titles is merged too when the company, level and place agree and at least 80% of the text is the same. A role that closes and reappears is
  linked to its earlier posting and flagged "Reposted Nx", a ghost-job signal.

## Working the search

- **Screens:** what each page shows and does is in [screens.md](screens.md).
- **Daily digest (Today's full lists):** what needs attention, for the past day, three days or week:
  offers to decide on within a week or already overdue, interviews up to a week ahead, gone from here once they have ended (with the
  [stories](interviews-offers.md) that fit each), past interviews from
  the last two weeks with no outcome yet, unless the application has ended (with a reminder that a thank-you note is the user's to
  send), follow-ups due, new untriaged matches at or above `alertScore` (with Save and Dismiss), older
  untriaged matches whose stated deadline is within 7 days (whatever the window, with the same
  buttons), open jobs
  saved for 3+ days or started 1+ day and not yet applied to (below), saved or
  in-progress jobs whose posting closed, quiet applications that merit a nudge (or sooner or later by a [hear-by day](interviews-offers.md) they gave or a reply time in the posting; applied 7+ days,
  screening 7+, interviewing 5+ days unchanged, or up to 14 when your own median wait to the next stage over 3+ cases is longer, with a one-line suggestion each: first or second
  check-in after a look in the spam folder, ask for status or timeline, or a last ask when quiet for `staleDays`; hidden while a
  follow-up date is ahead or a round is booked), applications that look ghosted (never also listed as due or quiet;
  more than three are one entry on Today, closed together), and boards that need a look (below). Follow-up and quiet rows can be
  snoozed 3, 7 or 14 days, and at the applied, screening and interviewing stages marked "I
  followed up", which notes it on the timeline and hides the row for `followUpDays` (7 when 0)
  without restarting the quiet count; two unanswered follow-ups change the advice to letting it
  rest. Each quiet row has a short note for its stage to copy and send yourself. The same digest
  comes as one desktop notification a day after `digestHour` while `serve` runs (a Job sources
  setting; needs `notify`), or from `digest --notify`, which an OS scheduler can run; it covers
  the time since the last digest, at most a week.
- **Saved, time to apply (on Today):** best score first, blocked ones last, each with the days
  waiting, the posting's age and one next step: finish a started application, ask a known contact
  for a referral, apply after having asked, apply or let go a posting up 30+ days, or apply while
  it is recent (a repost is called out). Buttons open the apply page, mark it applied, dismiss it
  or snooze it. A follow-up date still ahead hides the job; once due it returns here rather than
  under follow-ups. Imported records are left out, having no posting known to be open.
- **Deciding on new jobs:** one at a time in rounds of ten; see [screens.md](screens.md).
- **Saved searches:** standing filters (plain words read as in the Jobs filter box, a country, keywords, title keywords, exclusions, remote-only, maximum
  age, minimum score, minimum posted pay, most office days, most travel, hide on-call or shift work, hide blocked, hide hard mismatches,
  sponsorship evidence, closing soon, possibly cap-exempt, permanent paid jobs only, sources; the less common ones sit under More filters, open when one is in use), seeded from `config.json` and
  edited in the UI. **Keep this filter as a tab** on Jobs turns the words and country on screen into
  one, on top of the tab they were typed in. "Sponsorship evidence" keeps jobs whose posting says it
  sponsors or whose employer had H-1B approvals or visa filings for new hires; "closing soon" keeps jobs whose
  stated application deadline is within 14 days and not past. "Minimum pay" compares the top of a
  posted USD range, per year; "office days" counts the posting's figure, or five for a plainly
  onsite job, and none when remote. "Most travel" compares the stated share; "occasional" is over a
  limit of 0 only. All keep jobs that do not say. "Hard mismatches" are those the
  score caps, whether or not the cap lowered the total. "Permanent paid jobs only" hides every job
  type and pay warning above, and keeps jobs that say neither.
- **Days and weeks** are the computer's local calendar: follow-up dates, snoozes, "today", the
  weekly count (from Monday) and shown or exported dates do not move a day early in the evening.
- **Suggested exclusions (Settings, Searches):** a title word or two-word phrase found in three or more
  distinct dismissed roles (company and title) and in nothing saved or applied to, never one from the
  target titles, skills or preferred cities. Each shows how many untriaged jobs it touches, with
  examples, and is applied only by its own button: add it to the profile's avoid keywords (lowers
  the score and re-scores), exclude it from one saved search, or mark it not useful (undone for all
  at once). Terms already avoided, or excluded by every enabled search, are not offered.
- **Hidden companies:** a company can be hidden from its job or company page, or by name on
  Searches, where it is also shown again. Its untriaged postings are left out of Jobs and its tab
  counts, Today and the digest, new-match alerts, board suggestions, `list` and
  `ai-read`; Jobs says how many it left out. Saved, applied and dismissed jobs stay, and its
  boards are still fetched. Legal endings and the configured USCIS alias count as the same
  company; a longer name ("Globex Health" for "Globex") does not.
- **Before you apply:** until an application is sent, the job page and the form filler list what to
  look at first, most serious first: already applied through another posting, nearly the same text under another company name or title (two staffing agencies with one client, say), posting closed, the employer's cap on applications reached,
  work authorisation blocked (with the quote), no sign that they sponsor (for a profile that needs it), a posting that is not a live opening, what it asks
  you to send, dismissed earlier, pay warnings, contract,
  temporary or part-time work, a staffing agency's posting, a posting listed under another company, work that rates samples to train AI, an employer that mostly places people elsewhere, export rules that leave out a visa holder, hard mismatch and score cautions,
  the company-history cautions, reposts, a posting 30+ days old, travel of 25% or more, night, weekend or shift work, profile skills the posting names
  that the resume never says, and contacts, or someone who offered one, not yet asked for a referral. Advice only; nothing is
  blocked.
- **Changed since you applied:** the posting's text is kept when an application is marked applied
  or later. If the employer then edits the title, location, workplace, pay or description, or lists
  the role again as a new posting, the job page shows what differs (sentences added and removed,
  work authorisation and years asked, the kept text), and Today and the digest list live
  applications until marked "Seen". Reformatting is ignored. An application already sent when
  its posting was first kept is compared from that day, which the page states.
- **Calls, interviews, references, offers and rejections:** a one-screen call sheet for when an
  employer phones, a record of who is in touch and what they answered, updates read from a pasted employer email with fake-job warnings, online assessments and rounds with
  outcomes and the questions asked, stories to answer them with, practice for the questions, free times to offer and overlap
  warnings, a reference list, offer comparison, a reasoned counter, asking for time before an offer
  deadline, closing out other applications
  after accepting, and why applications end; see
  [interviews-offers.md](interviews-offers.md).
- **Companies and people:** referral contacts, your history with an employer, the Companies and
  company pages and boards worth watching; see [companies.md](companies.md).
- **Stages:** saved → applying → applied → screening → interviewing → offer, plus outcomes
  (accepted, rejected, withdrawn, no response, dismissed). Each change is a timeline event with an
  optional note. The people pages use these same stages. The first "applied" date is kept, and the job keeps notes and a follow-up date.
  Moving a job to
  "applied" sets a follow-up date `followUpDays` later (default 7), or the next working day when that falls on a weekend or US holiday, unless one is already ahead. Any later
  move clears a follow-up date that is due, and leaving "applied" clears it altogether: they answered.
- **Latest start date:** an optional day in Settings you must be able to start work by. Today and the
  digest show the days left, the last day to apply and be on time, and applications in progress,
  until an accepted offer starts in time. The last day to apply allows the median time from
  applying to an offer and from an offer to starting in your own history (two cases or more each),
  else an assumed 8 and 3 weeks, and says which. Offers that start later are flagged there and
  beside the offer, and postings that do in [posting-facts.md](posting-facts.md).
- **Starting the job:** for the latest accepted offer with a start date, Today and the digest list
  customary steps (notice, first-day details, identity documents, benefits enrolment), each dated
  from the start; late ones show until the first day, and it ends 30 days after.
- **Progress:** what employers ask for, titles to add, funnel, week by week, response rates, ghosted applications and skill gaps; see
  [insights.md](insights.md).
- **Exports:** follow-up dates, interviews, application deadlines and offer decision dates as an `.ics` calendar file (stable event ids, so
  re-importing updates events; interviews are timed events in local time, and a cancelled one is
  exported as cancelled so calendars drop it) and applications as CSV, with cells that start like a formula neutralised.
- **Imported applications:** applications tracked elsewhere (a CSV, cells copied from a spreadsheet, LinkedIn's
  `Job Applications.csv` data export or this app's own CSV) are pasted on Applications or loaded with `applications-import`. Company and job title
  columns are required; status, date applied, last update, link, location and notes are used when
  present. Anything past "applying" needs a date applied, and a row with an unreadable date or an
  unknown status is skipped and reported. A preview (`--dry-run`) shows the result before anything
  is saved. A row for a stored posting (same link, or same company and title in a compatible
  location) tracks that posting, and applications already tracked are never changed. The
  rest count in Applications, company history, Today and Progress but are not open postings: they are
  not scored or listed on Jobs. A matching posting that a board or feed returns later takes
  over the record and its history.
- **Boards and feeds:** what each has led to, board health and the Job sources page; see
  [companies.md](companies.md).
- **Checks by itself:** with `server.refreshHours` above 0, the app checks the sources when it opens, or
  while it runs, once the last check (from the app or the command line) is that many hours old. A check
  that failed for want of internet is tried again after half an hour. The first check is the user's.
- **Missed sources:** when a fifth or more of the job sources did not answer the last refresh, Jobs,
  Job sources and an empty Today say so, and say when the internet connection was the cause. "Checked"
  on Jobs is the last time a source answered.
- **New-match alerts:** each refresh reports new jobs scoring at least `alertScore` (default 70)
  in its CLI output and the UI's refresh message. With `notify` on, it also shows a desktop
  notification (Windows toast, macOS Notification Center, Linux `notify-send`) listing the top
  three; clicking the Windows toast opens Jobs.
- **Backup:** `backup` or Settings copies everything on demand, and `fetch` and `serve` make one copy
  a day, keeping the last three. With `backup.folder` set, a small second copy of applications, notes,
  interviews, answers, the user's own cover letter and saved searches goes there when they change; see [setup.md](setup.md#recovery).
- **Start by double-click:** `start.cmd` starts the app and opens Today in the browser, or only opens the
  page when the app is already running.
- **Guide and daily checklist:** the user's own notes stay in their files; the app reads them, never copies them.
  Daily ticks belong to the app and start empty each day; a one-time tick is written back to the file.
- **Ask Claude, and the connection for Claude Code:** the same tools behind both: find and read jobs, list
  applications, today's work, people known, the guide and the resume, plus three changes that can be undone.
  Limits: [security.md](security.md); setting it up: [setup.md](setup.md).
- **CLI:** `init`, `fetch`, `serve` (with optional periodic refresh), `discover`, `find-boards`, `add-board`,
  `h1b-download`, `h1b-import`, `uk-sponsors`, `ie-permits`, `lca-download`, `lca-import`, `contacts-import`, `applications-import`, `digest`, `insights`, `ai-check`, `ai-read` (requirement reads, which re-score, for the best
  matches, one at a time), `list`, `stats`, `backup` and `mcp` (the connection for Claude Code).

## Privacy and safety

- Everything is stored in `data/` on the computer, which Git ignores.
- The web UI listens on this computer only; its protections are in
  [security.md](security.md).
