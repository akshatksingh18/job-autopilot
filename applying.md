# Applying

What Job Autopilot does to help prepare and send an application: Claude drafts, materials and the
form filler. Everything else it does is in [features.md](features.md).

- **Application kit (opt-in, Claude):** on each job page, Claude reads the posting into
  must-haves and nice-to-haves (plus years, degree, sponsorship, clearance, travel, on-call and a
  two-line summary) and marks each one "have" or "gap" against the profile skills and resume. It
  also drafts up to six resume bullets, a short cover note, and answers to pasted application
  questions. Every claim must quote the master resume or the answer bank, and a local check
  rejects quotes that are not found and numbers that are not in the quote. Bullets list the
  requirements the resume has no evidence for. Salary, demographic and criminal-history
  questions are always left blank for the user. Drafts note when the resume, answer bank or
  posting changed since they were made.
- **Interview prep and thank-you notes (Claude):** a prep brief tuned to the next scheduled round
  (topics they will probe; likely questions, each with the posting phrase behind it and flagged
  when that phrase is not in the posting; talking points that must quote the resume; honest
  handling of gaps; questions to ask). After an interview, a short thank-you note from that
  interview's own notes and the resume, with invented numbers and unmatched claims flagged; it is
  shown for copying, and the app never sends it. Today links each interview awaiting an outcome
  to it.
- **What was sent:** an edited draft (or anything else) can be recorded as sent, optionally
  marking the job applied and naming the resume version used. Records are permanent (the database
  refuses edits) and show their time and content hash.
- **Materials page:** the master resume (`data/resume.md`; saving it re-scores), named resume
  versions (a new one starts from the master), the answer bank, and the Claude
  switch and model (Sonnet, Opus or Haiku). Claude runs through the Claude Code CLI on the
  subscription login, never an API key.
- **Profile page:** edits the targeting profile and re-scores every open job on save. It also
  holds the contact details (name, email, phone, location, LinkedIn, GitHub, website) and the
  "authorised to work today" answer used only for form filling.
- **Form filler (browser extension, review before submit):** an unpacked Chrome or Edge extension
  in `extension/` adds a **Fill from Job Autopilot** button to Greenhouse, Lever and Ashby
  application pages. Pressing it fills empty fields only, highlights each one, and lists the
  required fields left for the user. It fills contact details, the sponsorship and
  work-authorisation questions, and questions that match the answer bank or this job's checked
  Claude answers. It handles text fields, native selects, yes/no radios, toggle-button yes/no
  questions (Ashby) and searchable dropdowns (React Select on Greenhouse's job boards), where it
  opens the menu, picks the one matching option and types the city to search location
  suggestions. A dropdown whose options do not clearly match (for example several "Yes, <visa>"
  choices) is left for the user. On multi-step forms the button stays, and each press fills the
  step on screen. It never presses submit and never touches
  file uploads, captchas, passwords, signatures, consent boxes or voluntary self-identification
  questions (gender, race, veteran, disability and similar). The Materials page shows the pairing
  token it needs. After a fill on a job the app knows, a new or saved job moves to "Applying",
  with a timeline note saying the form was filled and not submitted by the app.
