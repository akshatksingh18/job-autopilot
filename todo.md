# Todo

Open work only, highest priority first. Each iteration is analysed, built, pushed and checked in CI
before the next starts.

## Next: form filler, step two

- Custom dropdowns (React selects on Greenhouse and Ashby) and Workday-style multi-page forms.
  Needs checks on live forms, since the tests use a mock page.
- Email digest to self: needs a mail endpoint and stored credentials, so it waits for the owner's
  approval of that endpoint.

## Sponsorship depth

- Check the LCA import against a real FY workbook (only synthetic workbooks are tested) and
  record its time and memory use in `setup.md`.

## Insight

- Referral helper: find people at the company through user-supplied contacts.

## Open questions

- Confirm the current STEM OPT employer rules (E-Verify enrolment, I-983) against official USCIS
  pages before treating E-Verify as more than a preference signal.
- A UI redesign needs a mockup the owner approves; the current UI is the functional v1.
