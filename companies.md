# Companies and people

What the app knows about employers and the people the user knows there. The rest of the feature
set is in [features.md](features.md).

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
  reapplying). A recorded [rejection reason](interviews-offers.md) that carries over adds what to
  check, with its sentence: work authorisation at any age; experience, qualifications, location or
  pay for a year; the latest one per reason. Deterministic; nothing is sent anywhere.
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
