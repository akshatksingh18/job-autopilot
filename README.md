# Job Autopilot

A personal, local-first job-search radar. It watches companies' public job boards (Greenhouse,
Lever, Ashby, SmartRecruiters, Recruitee, Workable, Personio) and free feeds (Remotive, Arbeitnow, We Work Remotely, MoAIJobs, Himalayas, Jobfound, Jobicy, Hacker News "Who is hiring?"). For each job it:

- scores the fit against your profile and explains every point;
- flags work-authorisation signals such as "no sponsorship", OPT exclusions, citizenship or
  clearance requirements, and E-Verify, quoting the posting;
- shows each employer's recent visa filings and H-1B approval history from public Labor Department
  and USCIS data and uses them when a posting says nothing about sponsorship, and whether a UK employer is on the UK register of licensed
  sponsors or an Irish one was issued employment permits;
- compares pay with the wages the employer filed on certified H-1B Labor Condition Applications
  for similar titles (public Labor Department data), and estimates it when a posting has none;
- optionally shows a desktop notification when a refresh finds new strong matches, and a Today
  page (plus one notification a day) with interviews this week, a weekly application goal,
  follow-ups due, new matches, saved jobs still to apply to, saved jobs that closed and
  applications that look ghosted;
- takes a job you found anywhere else by its link and text, groups jobs by country with a pointer to that
  country's official visa page, and learns from the reasons you pass on jobs;
- can show the pages of a separate local people tool in the same app, with one
  set of stages, scores and contacts, locked to this app;
- merges duplicates across sources, marks closed jobs and spots reposted roles;
- keeps each posting as it read when you applied, and shows what the employer has changed since;
- tracks your applications through a pipeline with notes and follow-ups, shows which kinds of
  applications get answers, suggests what pay to name and remembers what you said, keeps each interview round with its outcome and the questions asked, matches your own stories to postings and questions, compares offers, suggests a reasoned counter
  (with the employer's filed H-1B wages when loaded), and exports follow-ups
  and interviews to your calendar;
- puts one application on one screen when an employer phones: what to say about pay, what to ask
  and times to offer;
- reads a pasted employer email (rejection, online assessment and its due date, confirmation) and
  updates the right application once you confirm, warning when the message looks like a fake job;
- imports applications you tracked in a spreadsheet, with a preview before anything is saved;
- shows people you know at each company from your own contacts export, strongest first, with a
  referral note to copy, or a draft in the people pages when you use them;
- optionally, through your Claude Code login, reads each posting's requirements, tailors your resume
  to the posting (a one-page PDF in your own LaTeX template, with every changed bullet checked
  against the original) and drafts a cover note and answers, where every claim must quote your
  own resume;
- with its browser extension, fills Greenhouse, Lever and Ashby application forms from your
  profile and approved answers when you press a button, and leaves checking and submitting to you.

- shows your own job-search notes as a searchable guide, with a daily checklist beside the day's work;
- answers questions about your search through Claude, in the app or from Claude Code, and can save a job, move
  its stage or add a note when you say so;
- comes in light and dark.

Your data is kept on your computer; only what you ask Claude about goes to Claude. It never applies to a job by itself.

## Quick start

Requires Node 24 or later.

```sh
npm ci
node src/cli.ts init      # creates data/ with an example config and profile
# edit data/profile.json and data/config.json
node src/cli.ts serve     # open http://127.0.0.1:4517 and press "Refresh now"
```

See [setup.md](setup.md) for configuration and commands, [screens.md](screens.md) for the pages,
[features.md](features.md) and [applying.md](applying.md) for what it does, and [architecture.md](architecture.md) for how it works.

Feed jobs are provided by [Remotive](https://remotive.com), [Arbeitnow](https://www.arbeitnow.com),
[We Work Remotely](https://weworkremotely.com), [MoAIJobs](https://www.moaijobs.com),
[Himalayas](https://himalayas.app), [Jobfound](https://jobfound.org) and [Jobicy](https://jobicy.com); Hacker News data comes from
the [HN Algolia API](https://hn.algolia.com/api). Employer H-1B figures are public
[USCIS H-1B Employer Data Hub](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub)
data; wage filings are public
[DOL LCA disclosure data](https://www.dol.gov/agencies/eta/foreign-labor/performance). UK sponsors
come from the [register of licensed sponsors](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers):
contains public sector information licensed under the Open Government Licence v3.0. Irish permit
figures come from the [Department of Enterprise, Tourism and Employment](https://enterprise.gov.ie/en/publications/employment-permit-statistics-2026.html).
