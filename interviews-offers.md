# Interviews and offers

What the app does once an application gets a reply. The rest of the feature set is in
[features.md](features.md).

- **Call sheet (Call page), for when an employer phones (no Claude):** find the application by
  company or title words (live stages first, then the latest changed; also linked from the job
  page), then read one screen: what you told them about pay or the sentence to say, questions to
  ask drawn from what the posting leaves out (sponsorship and E-Verify when the profile needs them,
  pay, where you would work, office days, a closed, relisted or non-live opening, who you would work for), what the posting says the
  role is judged on, times to offer,
  booked rounds, your notes, people you know there, your other applications, agreed
  [references](#references) and up to three matching stories. A line about the call goes on the
  timeline without changing the stage.
- **What they told you (no Claude):** on the call sheet and the job page: who is in touch and their
  email or phone, the base budgeted, whether they sponsor the role, office days and the day you
  should hear by; saving it empty clears it. Then:
  - an answered question leaves the call sheet;
  - their budget replaces the posted range in the pay suggestion, and its top can anchor a counter;
  - a "no" on sponsorship (for a profile that needs it) stops the before-you-apply checks, and other
    roles at that employer carry a caution;
  - the hear-by day replaces the usual follow-up wait: no nudge until it passes, then one that says
    so (until the application changes after that day);
  - follow-up notes greet the person by first name.
- **Update from an employer's email (no Claude):** on Applications, a pasted
  message is read by fixed phrases as a rejection, offer, online assessment, interview invitation
  or confirmation of receipt, and matched to tracked applications by the employer's name or
  sender domain (a named job title first). Nothing is saved until the user picks the application
  and what to record: rejected (with the [reason](#why-it-ended) it gives), applied (from saved or
  applying), an assessment with its due time, or an interview. For an interview the form comes filled with the
  day and time when the email names one of each (a choice of days or times, the reply-by date and the sent date are left alone),
  its time zone, length, kind and video link, all editable. A new round brings a ghosted application back. An email that
  moves or cancels an interview is told apart from an invitation: Record then offers to move a coming round to the new
  time (kind, people, notes and questions stay) or mark it cancelled, picked beforehand only when one round clearly fits. An offer links to the job page. The
  due time comes from a stated date or from "within N days or hours" counted from now, and is
  editable; a stated date in a named zone is converted to the computer's time, and a missing
  day or time sends the form back as it was typed. Sentences about what may happen ("if we decide
  not to move forward") are passed over, and wording it does not know is left for the user to say. The message itself is not kept.
- **Fake-job warnings (no Claude):** the same preview flags, with the words that raised each: a fee,
  gift cards or other payment; money or a cheque around equipment; paid online tasks with a deposit;
  parcels or money to pass on; hiring moved to a chat app; identity, bank or login details or a phone
  code asked for; control of your computer; a free mail address as sender or reply address; work
  offered without an interview or call; a lot of money for a few minutes or hours. Each sign looks for
  the thing asked for, not a whole phrase, so an honest email that mentions one may be flagged too.
  Anti-fraud notes, "we will never ask" sentences and costs the employer pays are passed over. It only
  warns: recording still works. With no sign found the preview says so, and that this proves nothing.
  It works without any application, so a recruiter's first message can be checked too.
- **Interviews:** each job keeps its rounds (local date and time, length, kind: online assessment,
  recruiter screen, hiring manager, technical, onsite, final or other; who, where, prep notes)
  with an outcome of done and waiting, passed, not moving on or cancelled. Adding one notes it on
  the timeline and moves the job forward (an assessment or screen to Screening, any other round to
  Interviewing), never backwards. Once a round has ended (start plus length), Today and Applications
  ask how it went instead of offering to prepare. "Change the time or details" edits a round in place, and a cancelled one given another time is on again. A video link shows as "join link". An assessment's time is when
  it is due: it shows as "due", leaves "this week" once given an outcome, and gets no thank-you
  note.
- **Time zones:** a round's date and time can be entered in another zone (US zones, UTC, UK,
  Central European, India, Singapore or Sydney). It is kept and shown in the computer's time, so
  overlaps, Today and the calendar export need no conversion, with "their time" beside it. A zone
  is read from an email as an abbreviation after a clock time or in brackets, or as a name such as
  "Pacific Time"; IST is not guessed, since it means three zones.
- **Times to offer (no Claude):** the job page lists free times on the next working days from tomorrow (weekends and US holidays left out)
  (five by default, 09:00 to 17:00, gaps of an hour or more; all editable) around the recorded
  interviews with 15 minutes to spare on each side, as text to copy with its time zone named. It
  can be written in the employer's zone (the working window stays the user's own clock; a range
  past midnight says "next day"). Assessments and cancelled rounds do not block time. Other
  calendars are not read, and nothing is saved or sent.
- **An application that ends** takes its rounds still ahead off Today, the week's count, the times to offer and the
  overlaps, and marks them cancelled in the calendar export; moving it back restores them.
- **Overlaps:** two upcoming rounds with no outcome booked over the same time are flagged on their
  job pages, on Today, in the digest and when the second one is added. Back-to-back is fine.
- **Questions asked:** after a round (not a cancelled one) the job page takes the questions the
  interviewers asked, one a line. A job's page then lists those asked earlier at the same employer
  (name or alias), and those asked elsewhere in the same kind of round as the next one scheduled.
  Progress ranks all of them by how many interviews each came up in, ignoring case and punctuation.
- **Interview stories (no Claude):** kept in Settings, Resume and answers (at most 40): a short name, what happened,
  and the themes the user ticks (conflict, failure, leading, ownership, unclear requirements,
  deadlines, trade-offs, learning, working across teams, feedback, proudest work). That page names
  the profile skills each shows, the themes with no story and any story without a number. **Start from your resume**
  offers up to five resume lines no story tells yet, ones with a result in figures first, each opening as a story
  part written with its likely themes ticked; nothing is kept until it is saved. A job's
  page lists the stories that show a skill the posting names or a theme it stresses, and what none
  of them shows; Today lists up to three of those stories under each interview ahead. Beside each earlier question there and on Progress are up to two stories that
  answer it: a shared theme read from the question's words, or two telling words in common. A
  [prep brief](applying.md) may quote them.
- **Practise questions:** one at a time, from the questions you recorded, those in your prep briefs, ones you add,
  fourteen asked in most interviews and a few for the lines of work your target titles name (customer-facing, AI,
  machine learning, platform, model serving, data and software), each with what they want to hear. Say the answer aloud against a clock (nothing is
  recorded) or write it, with matching stories at hand. **Check my answer** (no Claude) reads the time it takes to say
  and, for a story, whether it has a figure, says what came of it, and says "I" more than "we". You rate it: shaky comes
  back tomorrow, okay in 3 days, solid after 7, 14, 30, then 60. Due ones come first, shaky before okay. **Practise for
  it** puts a job's own questions first: those of its brief, then of its title's line of work, then "What experience do
  you have with" for up to five of your skills its posting names, the heaviest in your profile first. **Ask Claude for feedback** (only when Claude is on) sends the question, the
  answer, resume, stories and, for that job's own question, its posting; it returns what works, what to fix, likely
  follow-ups and a tighter version, with any figure found in none of them pointed out. An answer can be kept as a story.
- **What to say about pay (no Claude):** until there is an offer, the job page suggests a base to
  name: the upper half of the posted range, else the median to 75th percentile of the employer's
  similar certified filings (at least three), never under the profile minimum, with where it came
  from, a sentence to say, and cautions (figures short of the minimum, filings above the posted
  top or a low end under their prevailing wage). With nothing to go on it suggests asking for
  their range. A posting in another currency is judged on its own range alone. The figure or range
  the user says they gave is recorded per job and stays on the page.
- **Offers:** a job's offer (base, target bonus, equity a year, sign-on, relocation, paid days off,
  start date, decision deadline, notes; amounts like `150k` or `$150,000`, the bonus also as a share of the base, `10%`). Recording one moves the
  job to Offer from any earlier stage. The job page shows first-year and usual-year pay, and, with
  LCA filings loaded, where the base falls among the employer's similar certified filings and a
  warning when it is under their median prevailing wage (an H-1B petition must pay at least the
  prevailing wage). Applications compares every offer side by side with days left to decide.
- **Negotiation helper:** each offer gets a reasoned counter built only from facts the app holds:
  the employer's similar certified filings (median prevailing wage, median, top of the middle half)
  the user's other offers with a higher base, and the low end of what they told this employer when
  the offer is under it. The ask is the highest of those, rounded up to
  $1,000; with none above the base there is no ask. It also lists other things worth asking for
  (sign-on, equity, relocation, more days off, more time to decide). With Claude on, it drafts a
  polite counter-offer email that may use only the offer, those figures and the user's stated
  priorities; other numbers, or a draft that leaves out the ask, are flagged. It needs no resume,
  never names another employer and is never sent by the app.
- **Before an offer deadline (no Claude):** while an offer has a decision date from today on,
  Applications lists, for each such offer, the date to ask for and why (5 days after the last booked
  round of another process when that is later than the offer's date, else a week after it; a
  weekend or US holiday moves to the next working day) with a note asking for more time. Beside them are the other
  applications at screening or interviewing, those with a round booked first and a warning when
  one falls after the decision date, each with a note saying you hold an offer and must answer by
  the nearest date. Neither note names the other company or any figure. "I sent it" puts it on
  the timeline once per decision date; a new date offers the notes again. Sent applications with
  no answer are only counted. Today, the digest text and the job page point to it, and it gives
  way to closing out once an offer is accepted.
- **Closing out (no Claude):** once an application is marked accepted, Applications lists the others
  sent before then that are still applied, screening, interviewing or at offer, offers first, each
  with a note to copy that withdraws or declines without naming the accepted employer, and a
  button that records it as withdrawn. Today and the digest count what is left and stop nudging
  those applications. The list ends when it is empty, or 90 days after the acceptance.

## References

- **The list (no Claude):** up to 30 people with how they know your work, the email or phone to give
  employers, whether they are not yet asked, asked, agreed or declined, the day you last asked or
  checked, and notes. Agreed ones come first, least recently used leading, so the asking is spread.
- **Where each name went:** from applied to offer, a job page records which agreed references you
  gave, with a short note to tell them to expect contact, to copy and send yourself. The call sheet
  lists the agreed ones.
- **Warnings:** an ask unanswered for 7 days, a name given to three or more applications in 30 days,
  and a yes with no contact about it for a year.

## Why it ended

- **On the job page:** a rejected job shows the furthest round reached and the days from
  applying, and records a reason: chosen from a list, or read from the pasted message by fixed
  phrases (work authorisation, role filled or cancelled, experience, qualifications, location, pay,
  other candidates), otherwise "No reason given". Only the sentence that gives the reason is kept.
  Moving the job to another stage drops it.
- **Where applications end (Progress):** rejected, no response and withdrawn counted by the furthest
  round reached, rejection reasons with how many came before any screen, and rejections still
  without a reason. From five rejections it says when 70% or more (resume and screening questions)
  or 30% or fewer (interview preparation) came before a screen, and when three or more came within
  two days of applying (likely an automatic filter); two citing work authorisation are noted too.
