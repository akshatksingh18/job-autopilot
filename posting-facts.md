# Posting facts

What the app reads from a posting's own words beyond skills, pay and work authorisation. The rest
of the feature set is in [features.md](features.md). All of it is deterministic and precision first:
unusual phrasing is missed rather than guessed.

- **Key points:** what you would do and what the posting asks for, a few lines each from its own lists, on Jobs
  and the job page, with the full posting one tap away. Without such lists the text starts at "About the role".
- **Written for AI tools:** a line addressed to an AI reader is shown on the job page and warned about beside the
  drafts. Characters no person can see are removed before Claude reads the posting.
- **Application deadlines:** a date the posting states right after words like "apply by" or
  "applications close" (the latest, if several) is shown on the job page with its quote and, within
  14 days or once past, as a badge on Jobs and a before-you-apply check. A saved or started job
  closing within 14 days is listed on Today at once, ahead of the rest, and the calendar export adds
  an "Apply by" day for saved and started jobs. Dates without such words are ignored.
- **Start date:** a month, season or day with its year that follows "start date", "able to start"
  or a role that starts then, shown on the job page with its words; with several choices the
  earliest counts, and "start by" or "no later than" wording is left alone. One after the Profile's
  latest start date is a badge on Jobs and a before-you-apply warning. It does not change the score.
- **Remote, hybrid or in the office:** the source's own field counts first, then the place ("Remote
  or hybrid" counts as remote) and title ("Distributed Systems" and "Remote Sensing" name the work, not the place), and only when neither says is it read from the posting's words: office
  days asked, `#LI-Hybrid` style tags, "this is a hybrid role", "Location: Austin (Hybrid)", "this role can be remote", "is hiring a full-time, in-office clerk". Wording
  that contradicts itself is left alone. Rows on Jobs, the job page, Compare and the call page show
  it. A job labelled remote whose own words ask for the office keeps its label, but the job page says
  so with the words and it is a before-you-apply warning; a company's general way of working does not count.
- **Degree, office days and relocation:** shown on the job page with the posting's words. The degree
  is the lowest one named where a requirement is stated, marked preferred when the posting only
  prefers it (by its wording or heading) and noted when experience is accepted instead. A wish beside it
  ("Master's (PhD preferred)", "a degree, preferably in maths") leaves it required. An "advanced degree" counts as a Master's. Office days
  are the fewest days a week the posting states at the workplace, also as "twice a week", as named weekdays
  ("Monday to Wednesday in office") or as a share of the time ("at least 25% of the time" shows as about 1 day). An employer's
  weekdays or share for all staff do not question a job labelled remote; visits, interviews and perks such
  as an office lunch are not counted. Relocation is offered or not
  offered; a refusal is a before-you-apply tip for a job that is not remote and not in a preferred
  city. A required degree above the profile's (or, while it names none, the resume's highest), with no
  experience alternative, caps the score.
  Sentences about colleagues, recruiting students or needing no degree are ignored.
- **Graduation window:** the months a posting says you must have graduated in, from "graduating
  between ... and ...", "by", "or later", "within the last N months", "Class of" and "New Grad
  2027" wording (seasons become months). A sentence with dates outranks a year in the title. A
  graduation month (the profile's, or the resume's while the profile names no degree) wholly outside a
  required window caps the score and is raised before applying.
- **Spoken languages:** languages other than English the posting asks you to speak, from fluency,
  proficiency and "must speak" wording or a "German Speaking" title; "A or B" is met by either,
  and preferred ones are marked so. When the Profile lists the languages you speak and a required
  one is missing, the score is capped and it is raised before applying. Without a
  graduation month or languages to go by, a job is not judged on them.
- **Where you must live:** US states, cities, metro areas or time zones a posting says you must
  reside, be based or work remotely within are shown on the job page with its words. A remote job
  that leaves out both the home state (from the Profile location) and every preferred location is
  flagged "Remote only from ...", capped as a hard mismatch and raised before applying. Nothing is
  judged when a listed place is not recognised, when moving there is accepted, or when the Profile
  location names no US state. Split states count in each of their zones. Preferences ("Pacific
  preferred"), where a team sits and where data must reside are ignored.
- **States it will not hire in:** wording such as "unable to hire in" or "not open to residents of"
  followed by state names or codes (cities are ignored, as they would rule out a whole state). A
  remote job that lists your home state, with no preferred location in a state it does not list, is
  flagged "Remote not open to ...", capped and raised before applying like a limit on where to live.
- **Travel, on call and shifts:** the highest share of time the posting says you will travel (or
  "occasional" or none), on-call duty, and night, weekend or shift work, each on the job page with
  its sentence. Paid or reimbursed travel, travel businesses, paging products and denials ("no
  on-call") are ignored. Travel of 25% or more and shift work are before-you-apply tips. These do
  not change the score.
- **Job type and pay warnings:** contract (including freelance), temporary or fixed-term, part-time
  and internship are read from the source's employment field, the title and sentences describing
  this job, with contract-to-hire noted and "Contract Manager"-style titles ignored. Contract,
  temporary and part-time work is badged on Jobs and is a before-you-apply caution. Unpaid,
  commission-only, equity-only and candidate-pays-a-fee wording is flagged, quoted on the job page
  and before applying, and caps the score when the profile names a minimum salary.
- **Not a live opening:** closed applications, a talent pool or expression of interest, and an
  evergreen listing, from the title or the posting's own sentence ("building a talent pipeline of
  engineers for upcoming projects" counts as a pool), shown as a badge on Jobs and a job
  page fact. Closed applications cap the score and are a before-you-apply stop; a talent pool caps
  it and is a caution; an evergreen listing does hire, so it is only a tip. Jobs about talent pools
  or evergreen content, and "once applications are closed" wording, are ignored.
- **Staffing agencies:** a posting that fills a job at another company, from sentences such as "our client is seeking",
  "W2 only" or "no C2C", an agency describing itself, or a company name with "staffing" or "recruitment". It is a
  before-you-apply caution to ask who you would work for and who would employ you. Employers that serve clients, work with
  recruiters or refuse agencies' candidates are ignored. For someone who needs sponsorship, an employer most of
  whose newest yearly visa filings place people elsewhere gets the same caution. The score does not change.
- **Listed under another company:** a feed's posting whose opening text says a company other than the listed one
  is hiring or seeking. The job page names it under "Who is hiring" with the sentence, and it is a before-you-apply
  caution to find the job on that company's own site. Jobs from an employer's own board are left out, since the
  text there may name a team or product. The score does not change.
- **Rating or writing samples to train AI:** read from the title, a few firms' names, or wording such as "evaluate
  AI-generated responses, documents, and artifacts". It earns 5 title points at most and a before-you-apply caution, and
  the feeds that carry every profession leave such jobs out. Reviewing AI-written code, or testing a product's
  own answers, is ordinary work and does not count.
- **What to send:** a cover letter (asked, optional or not wanted), work samples or links, a
  transcript, names of references (not ones asked for later or on request), particular wording (a
  subject line, a phrase or reference code to quote) and an email
  application address, each on the job page with its sentence. Asked items are before-you-apply
  tips and particular wording a caution; optional and unwanted ones are not listed there. Duties
  ("share code samples"), accommodation and question addresses, and traps written for software that
  applies by itself are ignored. These do not change the score. A short plain word or code that the
  wording names is also read on its own, with whether it belongs in a subject line, for the
  [cover note](applying.md).
- **Interview steps:** the stages a posting lists under its own heading ("Our interview process"),
  as a list, with arrows or in one sentence, shown on the job's Interviews tab and counted in
  Compare, with a note when they include work on your own time (a take-home, a case study). An
  interview that is or may be in person is quoted there too; arranging interviews as the job and a
  "virtual onsite" are ignored.
- **How often you may apply:** a cap on applications in a period ("up to 5 in 30 days") and a wait
  before applying again, on the job page and, for the cap, the company page with how many you sent
  there. Reaching a cap is a before-you-apply stop with the day the next one fits (a caution when it
  is only advice), a rejection still inside the wait is a caution, and an unreached cap is a tip.
- **When to apply:** applications read on a rolling basis or early ones asked for, on the job page and
  as a tip when no deadline is stated.
- **When you will hear back:** a reply time for applicants ("within 5 business days"), with the other
  applying facts. It also sets when a first follow-up is suggested. Replies to customers or after an
  interview are ignored.
- **Pay that counts commission:** on-target earnings or commission in the same sentence as the
  figures shown, noted under Pay and in Compare. General lines about sales roles are ignored.
  These five do not change the score.
- **Hiring at several levels:** the posting says the opening is for more than one level, shown beside
  Level. A title that lists them ("Senior/Junior", "I, II, Senior") counts too. The title's level then costs only part of the level points and sets no cap, unless the
  levels named leave yours out. Working with or managing people at many levels is ignored.
- **Hours to keep:** working hours or a time zone the posting requires, in its words; working with
  people across time zones is ignored. It does not change the score.
- **Benefits:** retirement, pension, equity, bonus, health cover, time off, parental leave, learning
  budget, stipend, visa costs, shorter week and sabbatical, with the amount when stated, on the job
  page (the posting's words one tap away) and in Compare. Work about benefits, equity research,
  refusals and visa duties are ignored. These do not change the score.
- **Using AI to apply:** whether the employer says no to AI in applications or interviews, limits it,
  allows it or has a guide, and separately whether it says AI reads applications, with any way to
  opt out. "No" is a before-you-apply warning; limits and guides are tips. Building AI for a living
  and AI the employer says it does not rely on are ignored.
- **What they will judge you on:** the goals listed under a posting's own heading ("What success
  looks like", "In your first 90 days"), up to six, each with its period, on the Interviews tab and
  the call sheet.
- **Team and funding:** who the role reports to, the size of the team you would join or lead, and
  whether the employer says it is listed, has raised money, pays its own way or names its investors,
  on the job page; who you report to and funding are in Compare. How many people the employer says it
  has is beside them, unless the same sentence already gave the team. Funding and size are also on the
  company page. A department's headcount is not the company's; past experience and wanted startup
  backgrounds are ignored.
- **Before you start:** background, drug, driving-record and credit checks an offer depends on.
  Running such checks as the job is ignored. These four do not change the score.
