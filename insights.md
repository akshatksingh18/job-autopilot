# Progress page

What the app says about the search as a whole. The rest of the feature set is in
[features.md](features.md). All of it is computed from what is stored, with no Claude; the slower figures are kept until
the database, settings, resume or day changes. Until the first application the page shows only what open jobs ask
for, the unsaid skills and the tables that already have something in them.

- **Funnel and rates:** the funnel (applied, heard back, screened, interviewed, offer) with rates,
  median days to the first response, applications per week, and heard-back and interview rates
  by score band, sponsorship signal, source and, once sent records name one, resume version, and
  by how long after the source's posting date you applied (within 2, 3–7, 8–30 or over 30 days;
  shown once any application has a posting date). It also lists likely-ghosted applications
  (applied, unchanged for `staleDays`, default 21, with no round booked and no follow-up date ahead or
  missed by less than a week), each with a one-click "Mark no response", and one button for all of them, undone as one change. `insights` prints the pipeline figures in the CLI.
- **What to change:** what most rejections have in common, the timing, score band or resume version that
  gets clearly more answers, the skill most asked for and missing, and up to three unsaid skills that three or
  more of the best-fitting jobs name. Under 50 applications it says a
  difference can still be chance.
- **Typical wait:** a line under the tiles with the median days from first applying to first
  screening, screening to interviewing and interviewing to offer in your own history, with the
  number of cases; a step nobody has completed in order is left out, as are imported records with
  no date. `insights` prints it too. With 3+ cases, a longer wait also delays the
  first quiet-application nudge for that stage (at most 14 days; never earlier than the usual wait).
- **Week by week:** the last four calendar weeks (Monday start), this week first: applications
  sent, first answers (a screen, interview, offer or rejection after applying), first interviews,
  offers and rejections, each counted in the week it happened (imported records with no date are
  skipped), with up to three plain sentences on last week against the weekly goal and the week
  before. `insights` prints the same.
- **What employers ask for:** over open jobs with a fit of 50 or more that you did not pass on, one role
  once, how many companies name each of your skills, and which common tools (a fixed list in
  `core/market.ts`) three or more name that the profile lacks. Add one only if you have used it.
- **Titles you may be missing:** titles used by three or more companies whose jobs cover at least 70% of the
  skill points but at most half of the title points. Levels, teams and places are dropped from the title;
  managers are left out unless the profile targets one. **Look for this too** adds it to the target titles and
  scores again; **Not for me** hides it until Show again.
- **Hiring most right now:** companies with two or more fitting roles posted in the last 14 days.
- **What jobs that fit you pay:** the lower quarter, middle and upper quarter of the yearly pay stated
  by open jobs with a fit of 50 or more, by country and currency, never converted, and how many
  reach the profile's minimum. It uses the middle of each range, counts a role posted in several
  cities once, and leaves out jobs open in several countries and groups under five.
- **Unsaid skills:** across the open roles saved, started or untriaged at `alertScore` or above
  (blocked ones left out, one role once), the profile skills that two or more postings name and the
  master resume never states, or states only under another name, with how many roles and linked
  examples. It needs a master resume.
- **Skill gaps:** skills that two or more roles Claude has read ask for and neither the profile nor
  the master resume mentions, must-haves first, with how many roles ask and linked examples.
  Dismissed jobs are left out and the same role from two sources counts once; nothing new is sent
  to Claude.

Other blocks on the page are owned by [companies.md](companies.md) (what each board and feed has
led to) and [interviews-offers.md](interviews-offers.md) (questions asked, where applications end).
