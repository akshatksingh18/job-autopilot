# Applying

What Job Autopilot does to help prepare and send an application: Claude drafts, materials and the
form filler. Everything else it does is in [features.md](features.md).

- **Application kit (opt-in, Claude):** on each job page, Claude reads the posting into
  must-haves and nice-to-haves (plus years, degree, sponsorship, clearance, travel, on-call and a
  two-line summary) and marks each one "have" or "gap" against the profile skills and resume. It
  also drafts a short cover note and answers to pasted application questions; every claim must
  quote the master resume or the answer bank, and a local check rejects quotes that are not found
  and numbers that are not in the quote. Salary, demographic and criminal-history
  questions are always left blank for the user. Drafts note when the resume, answer bank or
  posting changed since they were made.
- **Cover note and what the posting asks:** the cover-note heading says when the posting wants no
  letter, takes applications by email, or wants a word or code in the subject line or the text
  ([what to send](posting-facts.md)). The draft is asked to use a text word once, to point to work
  links the resume or answer bank gives, and to address what the posting says a letter should
  cover. A local check flags a missing word, a link found in none of the resume, bank and posting,
  and wording the posting aims at AI software. It also points out blanks left to fill in, phrases most
  cover notes use ("proven track record"), claims that make the user's part bigger than their own
  text does, and sentences already sent to another employer in a note recorded as sent.
- **The user's own cover letter (optional):** pasted once under Settings, Resume and answers, it is
  sent with each cover note, which then keeps its voice, order and length and changes only what the
  job needs. It counts as a source for claims, its phrases are never pointed out, and changing it
  marks earlier notes out of date. The second backup copy includes it.
- **Tailored resume (Claude):** **Tailor my resume** reorders the master resume's bullets within
  each role toward the posting, may leave out up to a quarter of them (at most three), rewords
  bullets toward the posting's language and moves the posting's skills to the front of each skill
  list. Every role keeps a bullet and nothing else in the resume changes. A rewording is used only
  when a local check finds it adds no number, profile, requirement or resume skill that its
  bullet lacks, gives the user no bigger part ("helped build" never becomes "led"), is at most 15% longer and changes no more than half the words; otherwise the
  original wording stays and the page lists why. Requirements with no evidence are listed as gaps.
  The page shows a preview with each bullet marked reworded, moved up or the same (added words
  highlighted), what was left out and why, and must-have coverage. A LaTeX master (`.tex`) comes
  back as `.tex` and, when a LaTeX command runs (`pdflatex` by default, shell escape off), a PDF
  in the same template: if it has more pages than the master, the last bullets of the longest
  role are left out ("to fit the page") until it fits. A text master comes back as Markdown.
  Files are kept per job in `data/tailored/<job id>/` and can be downloaded, saved as a resume
  version named after the job, or recorded as sent.
- **Tailoring several at once:** on Apply one by one, Claude tailors the resumes of the saved jobs that have
  none, one after another in the background, at most ten waiting. **Stop after this one** drops the rest. Two
  failures in a row, or turning Claude drafts off, end it; the reason is shown on the job. What was still waiting when the app
  stopped carries on at the next start. Tailoring is never started for a job by itself.
- **Resume keywords (no Claude):** the job page counts the profile skills the posting names and
  says which the resume never states (under any of their names) and which it states only in other
  words ("k8s" for "Kubernetes"). It reads this job's tailored resume while that is current,
  otherwise the master, and suggests no skill the profile does not list.
- **Interview prep and thank-you notes (Claude):** a prep brief tuned to the next scheduled round
  (topics they will probe; likely questions, each with the posting phrase behind it and flagged
  when that phrase is not in the posting; talking points that must quote the resume or an
  interview story, marked with which; honest handling of gaps; questions to ask). Up to 15
  [recorded questions](interviews-offers.md) that bear on the round and all the
  [interview stories](interviews-offers.md) are sent with it, and a change to either marks it out
  of date.
  After an interview, a short thank-you note from that
  interview's own notes and the resume, with invented numbers and unmatched claims flagged; it is
  shown for copying, and the app never sends it. Today links each interview awaiting an outcome
  to it.
- **What was sent:** an edited draft (or anything else) can be recorded as sent, optionally
  marking the job applied and naming the resume version used. Records are permanent (the database
  refuses edits) and show their time and content hash.
- **Resume and answers (Settings):** the master resume, either text kept here (`data/resume.md`) or a `.tex`,
  `.md` or `.txt` file on this computer (`resume.file` in config) read fresh whenever it changes
  and never copied or edited, with its bullet and skill-list counts, whether LaTeX runs, and the
  text Claude sees; changing either re-scores. Then named resume
  versions (a new one starts from the master), the user's own cover letter, the answer bank, interview stories, and the Claude
  switch and model (Sonnet, Opus or Haiku). Claude runs through the Claude Code CLI on the
  subscription login, never an API key.
- **You (Settings):** edits the targeting profile and re-scores every open job on save, in the background. It also
  holds the contact details (name, email, phone, location, country, LinkedIn, GitHub, website),
  education (school, degree, field of study, graduation month), current company and title, earliest start date,
  notice period and the "authorised to work today" answer, all used only for form filling (years of
  experience, degree, graduation month and the location's US state also feed the score). When the master resume
  has a name, email, phone, LinkedIn or GitHub at its top, or a degree and graduation month under Education, that
  is empty here, **Copy them in** fills only those. The score uses the resume's degree and month even before that.
- **Form filler (browser extension, review before submit):** an unpacked Chrome or Edge extension
  in `extension/` adds a **Fill from Job Autopilot** button to Greenhouse, Lever and Ashby
  application pages. Pressing it fills empty fields only, highlights each one, and lists the
  required fields left for the user. It fills the Profile facts, the sponsorship and
  work-authorisation questions, and questions that match the answer bank or this job's checked
  Claude answers. Country, education and current-role fields are filled only under a plain label
  ("Country", "School", "Current company"), so "country of citizenship" is not; country lists accept
  other spellings of the US and names followed by a dialling code. Name, email, phone, links and city go only
  into a short label asking for your own: not a manager's or emergency contact's, not a yes or no question
  ("Do you follow us on LinkedIn?"), not a street or zip code address or a preferred office. A box asking which
  US state you live in gets the state from your city line, as a name or as the list writes it.
  Permission to work is answered by what the question asks: whether you need sponsorship, whether you can work
  *without* it (the opposite answer), or whether you may work today. Anything else is left to you: two of these in one
  question, "what is the basis of", another named country, a job outside your countries, or an option that says
  more than the profile knows ("Yes, I am a citizen"). A saved answer counts there only for the same wording.
  Start date is filled only under qualified wording ("earliest start date", "when can you start"),
  never a bare "Start date" from a school or job row; a date already past is left out, and a date
  box gets only a YYYY-MM-DD value. Graduation is filled only under graduation wording (date,
  month or year), never an education row's "End date" or a high-school or per-degree question,
  as "May 2026", "05/2026" or what a month box takes; a saved year alone fills only the year.
  Total years of experience picks the one range that holds it
  (none when two do). "How did you hear about us?" takes a saved answer first; otherwise, on a
  known job's page, "Company careers page" or the one careers-page or company-website option,
  unless you asked someone for a referral on that job, which leaves it to you.
  The filler handles text fields, native selects, yes/no radios, toggle-button yes/no
  questions (Ashby) and searchable dropdowns (React Select on Greenhouse's job boards), where it
  opens the menu, picks the one matching option and types the city to search location
  suggestions, including Ashby's location and country autocomplete and Lever's location box (typed text that was
  never picked is cleared, since the page would not keep it). A city is matched within the profile's US state: if it is offered only in
  other states, the field is left empty. A dropdown whose options do not clearly match (for example
  several "Yes, <visa>" choices) is left for the user. Half a second after filling, every
  field is read back: one the page emptied, changed, cut short or marked as not valid is named in
  the panel with what went wrong, and so is an answer longer than its box takes, which is not typed
  in. The required fields left for you, tick boxes included, are listed in page order, and a click on one goes to it.
  An emptied field is tried again by the next press. On multi-step forms the button stays, and each press fills the
  step on screen. It never presses submit and never touches
  file uploads, captchas, passwords, signatures, consent boxes or voluntary self-identification
  questions (gender, race, veteran, disability and similar, with everything else in those sections, such as the
  name that signs a disability form). Text boxes placed off the page to catch bots stay empty. Resume and answers shows the pairing
  token it needs. After a fill on a job the app knows, a new or saved job moves to "Applying",
  with a timeline note saying the form was filled and not submitted by the app.
  The result panel also shows the job's
  [Before you apply](features.md#working-the-search) checks, including "you already applied",
  and the [pay to name](interviews-offers.md) if the form asks (shown only; it is never typed in).
- **Rules on using AI:** when the employer does not allow AI in applications, or limits it, the job's
  Apply tab says so in its own words before you apply and again beside the drafts Claude can write.
- **What the form asks (Greenhouse jobs):** a button on a job's Apply tab reads the questions its board
  publishes and sorts them: filled from your details, filled from saved answers, missing from your
  details, yours to answer (with the form's choices), and those done on the form itself (uploads,
  pay, criminal history, boxes to accept, "if yes" follow-ups, authorisation left unset). Voluntary
  questions about the person are only counted. Read once per press and kept with the job; the ones
  yours to answer join the questions below. Other boards do not publish their forms.
- **Questions to start with:** the answer bank lists common questions it has no answer for yet, each
  with a hint on what to say and never an answer.
- **Questions with no saved answer:** after a fill, the wording of each question nothing stored
  could answer goes to the app (never anything typed; profile facts, self-identification, salary,
  criminal-history and upload questions are left out). Resume and answers lists up to 15 under the answer
  bank, most often asked first, with the pages and employers that asked; an answer saved there
  fills them next time, and "Not this one" keeps a question off the list (undone for all at once).
  A job's page lists the open questions its own form asked (or another posting of the same role),
  with the same two buttons, and puts them in the box Claude drafts answers from.
