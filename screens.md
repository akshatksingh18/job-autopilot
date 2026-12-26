# Screens

What each page of the app shows and does. The rules behind them are in [features.md](features.md)
and the files it links. A side menu (a bottom bar on a phone) holds Today, Jobs, Applications,
People (only when a people folder is set), Companies, Progress and Guide, with Settings apart (on a phone
Guide is reached from Today or Find). Every page has the Find box, **Ask Claude** and "Employer calling" in one
row above its heading (icons only on a phone).

- **Light and dark:** the button at the bottom of the menu switches between them, and Settings, You also offers
  "Same as my computer", which is the start. The choice is kept in the browser and covers the people pages.
  Each section has its own colour (menu, heading mark, open tab), and so has each stage and level of fit;
  a colour never says anything the words beside it don't.

- **Today:** one thing at a time from one list of jobs and people, most urgent first, one entry per
  job: interviews, offers to decide, outcomes to record, follow-ups, closing dates, at most five
  strong new jobs and five saved ones still to apply to. Each entry says why it is there and has one
  main button; an interview also links to its practice questions. A job not decided on yet also shows its place, pay, age, fit and reasons, with **Save**,
  **Not for me** (and why) and **Leave it in Jobs** beside it. **Done** records what it stands for (a follow-up, an application sent, no response) or
  takes it off the list; **Later** brings it back in three days. After the last entry it says how many jobs
  that may fit are still undecided, new or not, and links to going through them one by one. **Everything on Today, as full
  lists** holds the whole digest for the past day, three days or week. Until a source has answered for the first
  time it offers **Look for jobs now** instead, and while a check runs with nothing new yet it says so. Beside it: applications this
  week against the weekly goal (`weeklyGoal`, default 10, 0 hides it), the weeks in a row that
  reached it and the best run, a button to apply to the saved jobs one by one, the people pages' own week, and what is left
  to set up (contact details the resume already has are copied in from there). With a guide set, the
  **Daily checklist** is above those: its daily items with their links, unticked again each morning, and the
  one-time items folded below.
- **Jobs:** tabs For you (untriaged jobs that score 50 or more and are not ruled out, with a line that
  counts the weaker ones, links to them in All open and says what holds them back, the most common reason first), I know someone and Likely sponsors (these three wait with jobs outside your countries until you pick one), one per saved search, All open
  and Not for me; a country and a sort choice; a filter box that reads plain words, with one-tap filters below and a way to keep the filter as a tab. The list sits beside a reading pane
  with the fit in reasons (what counts most first; your skills and anything against it always shown), the start of
  the posting, the full posting and the score table; on a phone a job opens its own page. Rows show
  the fit, other places the role is open in, sponsorship, E-Verify, contacts, "Applied here", office days or hybrid / in the office, deadlines and warnings. Keys:
  `j` / `k` move, `o` opens, `s` saves, `d` passes, `u` undoes, and the place in the list is kept. The list starts with the first 100 and
  **Show more** adds 100 at a time, up to 500.
  In best-fit order on For you, jobs you cannot take (a clearance, no sponsorship) come last. On a phone the tabs are one row that slides.
- **Filter box:** reads "ml engineer, remote, over 150k, this week, not senior" as filters and says how
  it read them. It knows remote and not remote, hybrid, "remote or hybrid", pay ("over 150k", only jobs that state it in US
  dollars; "under 150k" and "100k-150k" go by the lower figure), "pay stated", age ("today", "last 3 days", "2 days ago"),
  sponsorship, E-Verify, "closing soon", "fit over 60", entry or mid level, "up to 3 years", "no degree", "no clearance",
  internship, contract, part time or full time, `company:"Name"` and quoted words the posting must contain. A place can be a
  country, a US state or a city ("nyc", "bay area", "texas", "dallas tx"); two joined by "or" take either, as do
  "remote or boston" and "backend or data". "Not", "no" or "-word" leaves out a title word, a company, a place
  or a job type; a job in several places stays when one of them is fine. A question asked the way people talk works too
  ("what are the best jobs for me this week?", "latest jobs at Globex", "ML jobs that pay well"): the asking words
  are left out, "new", "latest" and "recent" mean the last 7 days, and "best paying" means pay stated. Every other word must be in the title,
  company or place; when nothing is, the empty list says how many postings mention the word and links to them. The
  one-tap filters (Posted this week, Remote, Hybrid, Pay stated, Signs of sponsorship, Worth a stretch) write into the box and
  take their words out again. Worth a stretch lists good matches held back only because they ask for up
  to four more years than yours, best first by the score they would have without that.
- **New jobs:** the number beside Jobs and the line under its heading count only new likely fits, one per
  role. A saved search tab shows everything its own rules let through.
- **Cut-short checks:** when the last check of the sources never finished (the computer slept or
  restarted), Jobs and Job sources say so; the next check scores and announces what it had fetched.
- **Not for me:** asks what put you off, one tap (too senior, wrong kind of work, location, pay, visa,
  this company, just no). The reason is kept on the timeline; one given often enough suggests a
  setting to change. A tick passes on the same role in its other places too. Passed jobs stay in their tab and can be brought back.
- **Countries:** a posting is filed under every country its location names. Choosing one other than
  the United States shows a common visa route there with a link to the official page: general facts,
  not advice, and not whether that employer sponsors.
- **Go through new jobs:** the likely fits you have not decided on, one at a time in rounds of ten, best first, with the
  reasons, what you would do and what they ask for. **Save**, **Not for me** (with why) or **Later** (back in 3 days)
  brings the next; the keys are `s`, `d`, `→`, `o` and `u`. A round says how far along it is and is kept for the day; until your first choice it picks up better jobs that arrive.
  At its end: what you saved, a button to apply to it, ten more, and up to three words from jobs you keep
  passing on, each lowering the score only when you press its button. Opened from Jobs, Today, Applications or Find.
- **Paste a job:** a job found anywhere else, from its link and text, and who offered a [referral](companies.md) for it, if anyone. It is scored and saved like the
  rest; one already listed (same link, or same role, company and place) is saved, not added twice.
- **Job page:** a line of stages, then Overview (reasons, posting, facts, visa evidence, filings and
  H-1B history, the UK register for UK jobs, permits for Irish ones, pay on file, people you know, other postings of the role, whether it is still open, the same job under another company name or title, similar
  jobs), Apply, Interviews, and Notes
  and history. **Apply** is four steps: check it, fit your resume, prepare your answers, send it
  yourself. **Is it still open?** gathers the signs already stored: when the company's own board last
  listed it, its age against how long roles there stay up, reposts and the posting's own words.
  **Similar jobs** names the same work at other companies (two each at most, the ones that fit you first, then the recent ones) and
  the best others at this one. Without JavaScript the parts follow each other on the page.
- **Applications:** everything under way grouped by stage, closest to an offer first, each with its
  next step (compare an offer, prepare, add a missing interview date, write a check-in, apply), the ones waiting on you first within a stage and the silent ones after them.
  An application quiet long enough for Today to mention offers the check-in here too, and one with no answer
  likely (or two check-ins sent) offers **Mark no response**. **Board** shows the same in a column per
  stage: drag a card to another column or use its Move to; either can be undone. With nothing under way it offers
  the five best fits to save. Below: ended applications, offer
  comparison, references, import and exports. **Update from an email** opens the pasted-email reader.
- **Apply one by one:** the saved and started jobs in turn: started ones first, then those closing within a week, then best
  fit, with ones that rule you out last. Each shows what to check, the resume tailored to it (or a button for Claude to do
  it, and your usual PDF when one sits beside the resume file), the form's link with your contact details and saved answers to copy beside it, and **I sent it**, **Later** or
  **Not for me**, which go on to the next one. One button tailors the resumes of up to ten in the background; the page
  follows along. After **I sent it**, the next page says when it comes back on Today and whom you could still ask for a
  referral. Opened from "To apply", Today or Find. See [applying.md](applying.md).
- **Practise questions:** one interview question at a time; see [interviews-offers.md](interviews-offers.md). Opened from a
  job's Interviews part, Progress, the stories in Settings or Find.
- **Compare:** up to four saved or started jobs side by side (fit, pay, place, office, level, visa,
  people you know, age, still open or not, closing date, benefits, who it reports to, funding, interview steps, an in-person round, commission in the pay, for and against), opened from "To apply" once two are saved.
- **People:** the pages of a separate people folder on this computer (`people.folder` in
  `config.json`), shown inside this app's own menu; see [security.md](security.md). Tabs: To do,
  Follow-ups, Find someone, Target companies, Roles and referrals. That folder's settings are the
  Settings tab "People and LinkedIn data", and its search also finds jobs and the app's other pages.
  Stages picked there are this app's own, with the same Undo. Its waiting replies,
  follow-ups and target companies join Today and Companies when the folder offers them, with the
  time they were worked out when that is not today.
- **Companies:** target companies from the people pages when there are any, companies with open jobs,
  job boards of sponsors to follow in one go, employers sponsoring roles like yours, H-1B sponsors, employers that may hire outside the lottery, and contacts; see
  [companies.md](companies.md).
- **Progress:** what employers ask for, titles you may be missing and who is hiring most (until you apply
  somewhere, only these and the skills your resume leaves unsaid), the funnel, applications per week, what to change (once rejections share a pattern or enough applications have
  been answered to compare), quiet applications, and every table folded below; see
  [insights.md](insights.md).
- **Guide:** the user's own notes, read from their files each time (`guide.files`): a section at a time, with
  search across all of them and a Copy button on every text block meant for pasting. Empty sections are left out.
- **Ask Claude:** a question in plain words, in a drawer over the current page, answered from the app's jobs,
  applications, people, guide and resume. Opened on a job page, "this job" means that one. A change it suggests
  (save a job, move its stage, add a note) waits behind **Do it**, and can be undone. Changes made from Claude
  Code are listed there too. The chat is gone when the app stops. Needs Claude drafts turned on.
- **Settings:** You (what you're looking for, your skills, permission to work and contact details for forms, all kept by
  any of its Save buttons; light or dark), Resume and answers, Searches, Job sources, People and LinkedIn data,
  and Backup (copies on this computer, and the second copy in another folder). Job sources lists twelve boards,
  those that failed or were just added first, with the rest one click below.
- **Find** (`Ctrl+K`): jobs, companies, contacts and pages by name, as you type. Parts of pages are also found by everyday words
  ("dark mode", "hide a company", "cover letter", "export"), and a job by its title and company together.
  When nothing has that name, a link looks for the same words in Jobs.
- **Employer calling:** the [call sheet](interviews-offers.md) in a drawer over the current page.
- **Ages:** the days since something happened read as yesterday, 12 days ago, 8 months ago or over a year ago.
- **Messages** after a button stay in sight at the top while the page scrolls.
- **A form that was not saved** says why and keeps what was typed (held in the
  browser tab until the next page, never stored by the app), on the page it was sent from. A page opened
  before the app restarted does the same.
- **Undo:** the message after a stage change, snooze or "I followed up" has an Undo button that puts
  the application back exactly as it was, timeline, follow-up date, rejection reason and kept posting
  included. Saving or deleting a search, removing a board and hiding a company or showing it again work the
  same way, and a saved search also says how many jobs it matches now and matched before. Only the latest change can be
  undone, and not once the same thing has changed again or the app has restarted.
- **Addresses:** `/jobs`, `/applications`, `/progress`, `/settings` and `/job-sources` open the page of that name.
