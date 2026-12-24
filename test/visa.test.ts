/** Sponsorship, citizenship and clearance wording that is easy to miss or to misread. Made-up postings. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectVisa } from "../src/core/visa.ts";
import type { VisaStatus } from "../src/core/types.ts";

const each = (status: VisaStatus, lines: string[]) => {
  for (const line of lines) assert.equal(detectVisa(`About us\n${line}\nBenefits`, "US").status, status, line);
};

test("refusals to sponsor in their many wordings", () => {
  each("no_sponsorship", [
    "Visa support will not be provided.",
    "We don’t sponsor visas.",
    "For this position, we are not able to consider candidates who currently or in the future will require visa sponsorship.",
    "At this time, we are NOT considering applicants that require immigration sponsorship.",
    "- No Sponsorship or transfer of visa for this position now or in the future",
    "US-based candidates only. No sponsorship, agencies or C2C.",
    "- Full-time role, does not open for a sponsorship.\n- This position is not currently eligible for sponsorship",
    "Sponsorship is not offered for this role",
    "- Must be able to legally work in the US without requiring sponsorship.",
    "- Must be legally authorized to work in the United States without restriction or employer sponsorship.",
    "- Work authorization that doesn’t require visa sponsorship, now or in the future",
    "All applicants must be permanently authorized to work in the US.",
  ]);
});

test("offers to sponsor as a benefit, a header or a plain sentence", () => {
  each("sponsors", [
    "This position is eligible for visa sponsorship.",
    "- Visa sponsorship and relocation assistance for international candidates.",
    "- Visa Sponsorship: We provide support for relocation and visas for strong full-time candidates.",
    "Acme Robotics | Engineer | Austin (Onsite) | Full-time | Visa sponsorship | https://example.com",
  ]);
});

test("US persons and citizens only", () => {
  each("citizenship_required", [
    "Regulated client environment; must be a US person and pass a background check.",
    "- Must be a U.S. Person as defined by ITAR",
    "We can only hire U.S. Persons.",
    "A requirement for this role is to be a US Citizen.",
    "- Be a US Citizen",
    "- US Citizen/GC holder",
    "Applicants must be U.S. or Canadian citizens.",
    "- US or Naturalized Citizenship is a requirement",
  ]);
});

test("clearances, past the dots in U.S. and a higher level that is only preferred", () => {
  each("clearance_required", [
    "- Eligible to obtain and maintain a U.S. Secret security clearance",
    "- Must have active or prior U.S. security clearance (Secret, TS/SCI)",
    "- Active TOP SECRET security clearance (TS/SCI eligibility preferred).",
    "- An active TS/SCI clearance (Full Scope Polygraph is a nice to have)",
    "- Active U.S. Government TS/SCI clearance, with a strong preference for an active polygraph",
    "- Clearance: Active TS/SCI is strongly desired; active Secret at a minimum.",
    "- Clearance: Active TS/SCI required.",
    "- Active high-level clearance",
    "You will be required to obtain and hold security clearance.",
  ]);
});

test("near misses stay unread", () => {
  each("unknown", [
    "Candidates without active clearance will work on other accounts.",
    "- Active security clearance preferred",
    "DOD Clearance Required: No.",
    "While a security clearance is not required, it may help.",
    "However sponsorship is not available for all visa types.",
    "- Remote roles are not eligible for U.S. visa sponsorship",
    "No sponsorship required.",
    "- Must be authorized to work in the United States.",
    "- Manage conference sponsorships and event sponsors.",
    "We do not discriminate on national origin, citizenship or military status.",
    "Any offer may be conditioned on your authorization to receive controlled technology without sponsorship for an export license.",
  ]);
});

test("the evidence keeps the posting's own spelling", () => {
  const [quote] = detectVisa("You must be a U.S. citizen. We don’t mind where you live.").evidence;
  assert.match(quote!, /U\.S\. citizen/);
  assert.match(quote!, /don’t/);
});
