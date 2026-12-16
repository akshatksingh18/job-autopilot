# Interviews and offers

What the app does once an application gets a reply. The rest of the feature set is in
[features.md](features.md).

- **Interviews:** each job keeps its rounds (local date and time, length, kind: recruiter screen,
  hiring manager, technical, onsite, final or other; who, where, prep notes) with an outcome of
  passed, not moving on or cancelled. Adding one notes it on the timeline and moves the job
  forward (a screen to Screening, any other round to Interviewing), never backwards. A video link
  shows as "join link".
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
