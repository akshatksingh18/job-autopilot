# Interviews and offers

What the app does once an application gets a reply. The rest of the feature set is in
[features.md](features.md).

- **Interviews:** each job keeps its rounds (local date and time, length, kind: recruiter screen,
  hiring manager, technical, onsite, final or other; who, where, prep notes) with an outcome of
  passed, not moving on or cancelled. Adding one notes it on the timeline and moves the job
  forward (a screen to Screening, any other round to Interviewing), never backwards. A video link
  shows as "join link".
- **Questions asked:** after a round (not a cancelled one) the job page takes the questions the
  interviewers asked, one a line. A job's page then lists those asked earlier at the same employer
  (name or alias), and those asked elsewhere in the same kind of round as the next one scheduled.
  Insights ranks all of them by how many interviews each came up in, ignoring case and punctuation.
- **Offers:** a job's offer (base, target bonus, equity a year, sign-on, relocation, paid days off,
  start date, decision deadline, notes; amounts like `150k` or `$150,000`). Recording one moves the
  job to Offer from any earlier stage. The job page shows first-year and usual-year pay, and, with
  LCA filings loaded, where the base falls among the employer's similar certified filings and a
  warning when it is under their median prevailing wage (an H-1B petition must pay at least the
  prevailing wage). Pipeline compares every offer side by side with days left to decide.
- **Negotiation helper:** each offer gets a reasoned counter built only from facts the app holds:
  the employer's similar certified filings (median prevailing wage, median, top of the middle half)
  and the user's other offers with a higher base. The ask is the highest of those, rounded up to
  $1,000; with none above the base there is no ask. It also lists other things worth asking for
  (sign-on, equity, relocation, more days off, more time to decide). With Claude on, it drafts a
  polite counter-offer email that may use only the offer, those figures and the user's stated
  priorities; other numbers, or a draft that leaves out the ask, are flagged. It needs no resume,
  never names another employer and is never sent by the app.
- **Why it ended:** a rejected job's page shows the furthest round reached and the days from
  applying, and records a reason: chosen from a list, or read from the pasted message by fixed
  phrases (work authorisation, role filled or cancelled, experience, qualifications, location, pay,
  other candidates), otherwise "No reason given". Only the sentence that gives the reason is kept.
  Moving the job to another stage drops it.
- **Where applications end (Insights):** rejected, no response and withdrawn counted by the furthest
  round reached, rejection reasons with how many came before any screen, and rejections still
  without a reason. From five rejections it says when 70% or more (resume and screening questions)
  or 30% or fewer (interview preparation) came before a screen, and when three or more came within
  two days of applying (likely an automatic filter); two citing work authorisation are noted too.
