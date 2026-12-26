# Data model

The SQLite tables; structure and the reasons for it are in [architecture.md](architecture.md).

- `jobs`: one row per (source, external id); posting fields, enrichment (`salary` and `visa` as
  JSON), `dedupe_key`, `duplicate_of`, `repost_of`, `repost_count`, `content_hash` (SHA-1 of
  title, location, description and workplace, so updates are only written on change), first and
  last seen, closed, `score` and `score_detail`. A partial index on the company of unclosed rows
  serves the Companies page, one on `repost_of` finds what replaced a closed posting, and
  `jobs_listing_since` holds all that Progress reads per listing, so it never reads the postings' text.
- `applications`: pipeline stage, applied and updated times, notes, next action date; one per job.
- `stage_events`: the timeline of stage changes with notes. A follow-up is an event at the current
  stage with a fixed note, and a call note one starting "Call: ", so each leaves `applications.updated_at` (the quiet clock) alone.
- `posting_snapshots`: one per sent application: title, location, description, source workplace
  and pay as they read when kept, when, and the signature last marked seen; removed if the job goes
  back to before applying.
- `employer_said`: one per job: who is in touch and their email or phone, the budget, sponsorship
  answer, office days and hear-by day they gave, and updated time.
- `rejections`: one per rejected job: the reason key, the sentence of the message that gave it
  (never the whole message) and updated time; dropped when the stage changes.
- `uk_sponsors`: the UK register by normalised employer name, with the name as listed, town, routes
  and whether every licence is B rated; replaced whole on each load, its date in `meta`.
- `ie_permits`: employment permits Ireland issued, by normalised employer name, with the name as
  listed and the count; replaced whole on each load, its date and the months covered in `meta`.
- `searches`: saved searches (spec as JSON).
- `fetch_runs`: one row per listing fetch with its outcome; drives feed rate limits, board health
  and the Job sources page. Board health is computed on each view; nothing extra is stored.
- `meta`: key/value settings such as `enrich_version`, `inbox_seen_at`, `titles_ignored` and `today_aside` (Today entries
  set aside, by key only; a person's key is a hash), `decide_round` and `decide_later` (the day's round of new jobs, and jobs put off until a day), `etag:<listing key>` (a board's version tag, when
  it was last read in full and by which reader version) `refresh_state` (how many listings the
  last full refresh missed) and `refresh_running` (when a full refresh began and its process number; empty once it ends)
  and `daily_ticks` (the checklist items ticked today), `claude_changes` (the last ten changes made through Claude,
  with the job before and after, for Undo), `tailor_queue` (the jobs whose resumes are being tailored in the background, each waiting, running, done or failed with why) `count_h1b`, `count_lca` and `count_filers` (figures counted once over the loaded H-1B and visa filing files, dropped on each load) and `pauses` (services that asked for fewer requests, until when, and the length of the last step).
- `ai_outputs`: the latest draft per (job, kind) with its model, time and input hash.
- `answers`: the answer bank.
- `form_questions`: questions application forms asked that no saved answer matched: normalised
  key, wording, the pages that asked (with the employer when the job is known), last seen and
  turned down; at most 200.
- `board_finds`: employers whose job board was looked for, when, the board found with how its jobs would
  score (JSON, or null for none), and whether the user said it is not theirs
- `job_forms`: the questions a job's own application form asks, as its board published them, and when
  they were read; at most one row per job.
- `sent_materials`: what was sent per job, with a SHA-256 and the resume version's name (a name,
  not a key, so deleting a version keeps history); an update trigger makes rows permanent.
- `resume_versions`: named resume copies for outcome tracking.
- `h1b`: one row per (employer key, fiscal year) with the busiest establishment's name, state and
  city, NAICS code, and summed new-employment and other approvals, how many of the others
  moved someone from another employer (null when the file does not say) and denials; "X DBA Y" rows are
  stored under both names, and keys leave out "and".
- `contacts`: people the user knows: name, company and its employer key, title, profile URL,
  email, connected date, strength (0–100), last contact, tier, referral status, alumni flag,
  source (`csv`, or `exchange` for the people pages or a JSON file) and added time.
- `interviews`: rounds per job: local start time, minutes, kind, with whom, location, notes,
  outcome (null, `done`, `passed`, `rejected` or `cancelled`), the questions asked (one a line), the
  zone the time was given in (empty for the computer's) and created time; deleted with the job. Kind `assessment` is an online assessment, whose time is when
  it is due.
- `stories`: the user's interview stories: title, body, ticked themes (JSON) and updated time.
- `practice`: one per interview question practised, added or hidden, by its normalised words: the question, the last answer,
  rating (`shaky`, `okay`, `solid`), times solid in a row, times practised, last day, day due, and Claude's feedback (JSON) on that answer.
- `referral_offers`: one per job: who offered a referral, their link and when it was noted; deleted with the job.
- `offers`: one per job: base, bonus, equity per year, sign-on, relocation, paid days off, start
  date, decision deadline, notes and updated time; deleted with the job.
- `stated_pay`: one per job: the base the user told the employer (low, optional high) and when;
  deleted with the job.
- `referees`: the user's references: name, relation, contact, status, the day last asked and notes.
- `referee_uses`: one per (reference, job) a name was given for, with the day; dropped with either.
- `lca`: one row per (employer key, fiscal year, title core, state) with an employer name, a
  sample title and SOC code, the filing count, how many bring someone in (`hires`) and how many
  place the person at another company (`placed`), sorted offered and prevailing wages (JSON) and
  wage-level counts; the quarters loaded per year are in `meta` (`lca_quarters`); legal and trade names both index a filing.
