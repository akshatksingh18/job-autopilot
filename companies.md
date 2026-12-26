# Companies, people and boards

What the app knows about employers, the people the user knows there and the boards and feeds it
watches. The rest of the feature set is in [features.md](features.md).

- **Someone offered a referral:** Paste a job takes the name and link of a person who offered one in public (a LinkedIn or
  X post, or a list of such posts like techreferrals.in, which the app never reads: its terms do not allow it). The
  job's page has a first message to copy, and "I wrote to them" notes it and sets a follow-up in 5 days (or the next working day). The checks before applying mention
  it until you have.
- **Referral helper:** contacts fill themselves from the people pages when a people folder is set.
  Without one they come from a CSV the user exports (a LinkedIn `Connections.csv` or
  any sheet with name and company columns) or a `job-autopilot-contacts/1` JSON file a local
  networking tool writes, pasted on Companies, Contacts or loaded with `contacts-import`. They match job
  companies by normalised employer name and aliases. The job page lists them, strongest recorded
  relationship first, with tier, alumni and referral-status badges, "Write to …", which opens the
  person and a draft for this job in the people pages (without a people folder, a referral note to
  copy and send yourself), and "I asked …", which notes the ask on the timeline and sets a follow-up
  in five days (or the next working day) if none is set. It says to ask before applying, since some employers cannot add a
  referral afterwards; once you asked, to give it a few days; and once the application is sent, that
  asking may still help. Jobs shows a contact count per job and Companies a People
  column. A JSON import is the whole list (people it leaves out are removed); after one, a CSV
  replaces the list only when asked. "Remove all" needs a ticked box. The app never contacts anyone.
- **Company history:** the job page lists your other applications at the same employer (name or
  alias; saved and dismissed jobs and duplicates of this role left out) with stage and applied date.
  It warns when two or more other roles were applied to in the last 30 days (pick the best fit) and
  when one was rejected in the last 90 days (some employers ask candidates to wait before
  reapplying). A recorded [rejection reason](interviews-offers.md) that carries over adds what to
  check, with its sentence: work authorisation at any age; experience, qualifications, location or
  pay for a year; the latest one per reason. Deterministic; nothing is sent anywhere.
- **Target companies:** first on Companies when the people pages list any: how many of the five steps
  are done for each and the next one. They belong to the people pages and are never stored here.
- **Companies page:** every company with open jobs (the first 50, the rest behind Show all), how many
  were posted in the last week (the list can be ordered by that instead of fit), its best score, pipeline count and visa
  record (newest filings, then latest H-1B year); with filings loaded, employers whose newest ones
  bring someone in for one of the user's target titles and that no job comes from, those that mostly
  place staff elsewhere last; and the busiest tech and professional-services sponsors (NAICS 51 and 54) not yet
  seen in the jobs, each with a "Find board" link into discovery.
- **Job boards you could follow (Companies, H-1B sponsors):** one click looks up to 120 employers at a
  time on Greenhouse, Lever, Ashby and SmartRecruiters: first those worth following below (people
  known there is no reason here, so contacts' employers are never sent), then those filing most for
  the user's titles, staffing firms aside. It runs behind the page and tries the full name and its
  first word. A board counts as theirs when it or its postings carry the full name, when it lists a
  job already seen from them, or when it hires in a state they file visas for; a match by name alone
  is shown only when it has a likely fit, and starts unticked. Each find says how many of its jobs
  are a likely fit (scored by the same rules, before anything is stored) and the best one. The user
  follows the ticked ones together, or says "Not them", which is remembered. A board that calls
  itself something shorter than the filing is tied to it with an employer alias. Employers are looked
  up again after 60 days. `find-boards` does the lookup from the command line; it follows nothing.
- **Company page:** one employer (name or alias), opened from the Companies list or a job page:
  the ten best open roles (those in your countries first, a role posted in several places once), the
  rest behind "Show all roles", your tracked applications there (closed and imported ones too) with the focus
  and reapply cautions, interviews, people you know, visa filings and H-1B history, the UK register when it has UK openings, Irish permits when it has Irish ones, how it says it is funded, whether its board is watched,
  and its posting pattern from company boards: how long closed roles had been listed (median, from
  five or more), new roles in the past 30 days and reposts. Roles already listed when a board was
  first read are left out of the first two.
- **Boards worth watching (Companies page):** up to 25 employers whose own job board is not watched
  but who are in the pipeline (dismissed jobs aside), have an untriaged feed match at or above
  `alertScore`, or employ a contact, ranked by applications, feed match, saved jobs and people
  known; the first five show and the rest fold. A watched board covers its company name or token and the names its jobs carry, allowing
  for aliases and shorter or unspaced forms. Each has "Find board" and "Not this one" (undone for
  all at once), and a job that came from a feed says so on its page with the same link. Adding the
  board stays the user's click.
- **Source yield (Progress and `insights`):** for each watched board and enabled feed, the
  jobs ever seen (closed ones too), those no other source is showing instead, how many of those
  score at least `alertScore`, and how many were saved, dismissed, applied to, answered and
  interviewed for. Sources with nothing scored that high, saved or applied to are folded. Once a source has been seen for 21 days with nothing saved or applied to, it
  says why it may not be worth watching: everything repeats another source, five or more of its
  jobs were dismissed, or none scored high enough. Removing it stays the user's choice.
- **Board health:** a watched board is flagged when its last three or more fetches all failed over
  at least a day (a service turning away too many requests is not counted), or when it has listed no open job on three or more fetches for two weeks. The
  flag shows on Job sources and Today (and in the digest and its notification) with a "Find board" link
  that searches for the company's new board; removing the old one stays the user's click.
- **Job sources (Settings):** any service left alone because it asked for fewer requests, and until when; each board's open count and last fetch result (failures shown with their
  error), feed status, board discovery, adding or removing boards, the notification switch and a
  test button, the loaded H-1B years with a button for newer ones and one to import saved files, the UK register and the Irish permits with their dates and download buttons, and the loaded years and quarters
  of visa filings with download and import buttons.
