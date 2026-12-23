# Todo

Open work only, highest priority first. Each iteration is analysed, built, pushed and checked in CI
before the next starts.

## One app for jobs and people

The people pages open inside this app. What is left, in order:

- The people pages' own work for Today, once their server offers it (this side is built).
- One menu: their tabs under People, their settings under Settings.
- Each duplicate goes only after the owner's own yes: the contacts box, the short referral note, the
  second set of stages, the second fit score (this app caps other countries at 40, so one score must
  cover every country first) and the two exchange files. `data/` must have a backup off this disk
  before any stage moves here.
- Mark employers that may sponsor in other countries, from each government's public register (a new
  source, so its terms come first).

## Next: form filler, step three

- Workday forms (a new content-script host; account sign-in comes first, so it needs a live check
  by the owner).
- Email digest to self: needs a mail endpoint and stored credentials, so it waits for the owner's
  approval of that endpoint.

## Sponsorship depth

- Check the LCA import against a real FY workbook (only synthetic workbooks are tested) and
  record its time and memory use in `setup.md`.

## Open questions

- Confirm the current STEM OPT employer rules (E-Verify enrolment, I-983) against official USCIS
  pages before treating E-Verify as more than a preference signal.
