# Sources and their terms

Every outside source and program the app calls, and the terms kept. Why each was chosen is in
[architecture.md](architecture.md).

A search for many employers' boards asks only Greenhouse, Lever, Ashby and SmartRecruiters, sends nothing
but guessed board names, never repeats a request, and stops asking a service that answers 429.

| Source | Endpoint | Terms kept |
|---|---|---|
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true` | Public job-board API; read only. When the location only says "Hybrid" or the like, the place comes from the posting's own location field or offices. A job's form questions come from `…/jobs/{id}?questions=true`, one request each time the user presses the button; [the docs](https://docs.greenhouse.io/job-board.html) require no key for reading, and nothing is ever posted to a form. |
| Lever | `api.lever.co/v0/postings/{site}?mode=json` | Public postings API; read only. |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true` | Public posting API; board names are case-sensitive. `workplaceType` says where the work happens; `isRemote` is also true for hybrid jobs, so it counts only when no type is given. |
| SmartRecruiters | `api.smartrecruiters.com/v1/companies/{id}/postings?limit=100&offset=n`, then `/postings/{id}` for descriptions | Public Posting API; read only; at most 20 list pages and 40 detail calls (4 at a time) per fetch. |
| Recruitee | `{company}.recruitee.com/api/offers/` | Public careers-site API; read only; tokens must be DNS labels. |
| Workable | `apply.workable.com/api/v1/widget/accounts/{account}?details=true` | Public widget API; read only. |
| Personio | `{company}.jobs.personio.de/xml?language=en` | Public careers feed ([docs](https://developer.personio.de/v1.0/reference/get_xml)), only where the company switched it on; read only; tokens must be DNS labels. |
| GOV.UK | `www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers`, then the CSV it names on `assets.publishing.service.gov.uk` | Open Government Licence v3.0, credited on Job sources and in the README; downloaded only on request (about 11 MB), 120-second timeout; no company or job is sent. |
| Ireland, Department of Enterprise | `enterprise.gov.ie/en/publications/employment-permit-statistics-{year}.html`, then the company file it links on the same host | Public sector information, [re-use allowed](https://enterprise.gov.ie/en/re-use-of-public-service-info/) with the source named, as on Job sources and in the README; downloaded only on request (about 0.5 MB), 120-second timeout; no company or job is sent. |
| USCIS H-1B hub | `bigdataanalyticspub-sb.uscis.dhs.gov/views/H1BEmployerDataHub-Final/H1BPublic.csv` (newest year; one year with `?Fiscal%20Year%20%20%20={year}`, FY2023 on) | Public government data, the CSV of the dashboard on the [hub page](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub); no key, no robots file. About 100 MB a year, asked for only on request and not kept; a loaded year is not asked for again unless it is the newest. |
| USCIS older files | `www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-{year}.csv` (FY2009–FY2022) | Public government data; downloaded only when a year is named, 120-second timeout. |
| DOL OFLC | LCA disclosure workbooks from `www.dol.gov/agencies/eta/foreign-labor/performance` | Public government data, not barred by the site's `robots.txt`. Read only when the user asks for it: the page, then the newest year's quarterly files it links on `www.dol.gov` (about 80 MB each), under the app's own name. Files are read from a temporary folder and not kept. |
| Claude (Anthropic) | Local `claude` CLI, print mode, subscription login | Opt-in (`ai.enabled`); sends the posting, master resume and answer bank per draft, plus interview notes (thank-you) or recorded questions (prep); on demand only. |
| LaTeX (`pdflatex`) | Local command, `resume.latexCommand` | Optional; compiles tailored `.tex` resumes offline, shell escape off. |
| Remotive | `remotive.com/api/remote-jobs` | At most a few calls a day (6-hour minimum here); credit and link back to Remotive. |
| Arbeitnow | `arbeitnow.com/api/job-board-api?page=n` | Free and keyless; first pages only. |
| Hacker News | `hn.algolia.com/api/v1` (search the `whoishiring` story, then read the item) | Public API; hourly minimum here. A post is read as company, role, place and way of working from its header line; with no role there, from the roles it lists. Posts by people looking for work are skipped, and a post taken down from the thread closes. |
| We Work Remotely | `weworkremotely.com/remote-jobs.rss` | Public RSS feed, free to use when links go back to We Work Remotely; its links are kept as given. Hourly minimum here. |
| MoAIJobs | `www.moaijobs.com/ai-jobs.rss` | RSS feed offered without a key, covering the last 30 days; site scraping is not allowed, so only the feed is read. Cached for a day by the provider; 12-hour minimum here. |
| Himalayas | `himalayas.app/jobs/api/search?q=…` | Public API: name Himalayas with a link, keep its `applicationLink`, never pass jobs on to other boards. Cached for up to 4 hours; 4-hour minimum here, one request per search word, five at most. Only the configured search words are sent. |
| Jobfound | `jobfound.org/feeds/jobs` | Public Atom feed (named in its robots.txt), no scraping beyond reasonable use; only the feed is read, with its links kept. Hourly minimum here. |
| Jobicy | `jobicy.com/api/jobs?count=100&industry=…&geo=…&cursor=…` | Public API without a key ([docs](https://github.com/Jobicy/remote-jobs-api)): name Jobicy with a direct link and keep its job link; ask at most once an hour. Covers the last seven days; 3-hour minimum here, up to four pages one after another. Only the configured industries, place, tags and levels are sent. |

A service that still answers 429 after its retries, or asks for more than 30 seconds, is left alone by
every check and board search, forced ones too: for 50 minutes, then twice as long each time it refuses
again, up to a day, and never for less than it asked. Its other boards are skipped in the same check, their
jobs stay open as last seen, and Job sources says until when.

Every request carries the `job-autopilot/0.1` user agent, a timeout and bounded retries, and is
sent with bounded concurrency (6 by default). A download that stops partway is tried again; one that
keeps arriving is left to finish, up to two minutes in all. Boards whose service gives a version tag
are asked whether anything changed, so an unchanged board answers in a few bytes and its jobs stay
open; each is still read in full once a day, and on a forced fetch. After a refresh, listings the
connection failed get one more turn, two at a time, unless nothing answered at all. After 20 minutes no
more downloads start; the next refresh begins with the sources that have waited longest.
