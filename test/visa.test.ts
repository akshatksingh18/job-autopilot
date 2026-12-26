/** Sponsorship, citizenship and clearance wording that is easy to miss or to misread. Made-up postings. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectVisa, exportRule } from "../src/core/visa.ts";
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
    "- You are based in Ohio and you already have the right to work in the US.",
    "Based in Ohio, with an existing right to work in the US.",
    "We can sponsor visas to Germany; for any other country, you need to have existing right to work.",
    "We do sponsor visas! However, we aren't able to sponsor visas for every role.\nVisa Sponsorship: We are not currently able to sponsor visas for fellows.",
    "We do not currently have the ability to sponsor visas for this role.",
    "Applicants requiring visa sponsorship will not be considered.",
    "We can only consider candidates who do not need sponsorship now or in the future.",
    "Must have valid work authorization that does not now and/or will not in the future require sponsorship of a visa.",
    "Visa sponsorship: No",
    "Sponsorship available? Not available",
    "We sponsor H-1B transfers only.",
  ]);
});

test("offers to sponsor as a benefit, a header or a plain sentence", () => {
  each("sponsors", [
    "This position is eligible for visa sponsorship.",
    "We do sponsor visas! However, we aren't able to successfully sponsor visas for every role and every candidate.",
    "We are not able to sponsor visas for every role, but we do sponsor visas for this one.",
    "We are open to sponsoring employment visas for this role.",
    "Visa sponsorship: Yes",
    "- Visa sponsorship and relocation assistance for international candidates.",
    "- Legally authorized to work in the UK, or eligible for sponsorship",
    "- Visa Sponsorship: We provide support for relocation and visas for strong full-time candidates.",
    "Acme Robotics | Engineer | Austin (Onsite) | Full-time | Visa sponsorship | https://example.com",
  ]);
});

test("US persons and citizens only", () => {
  each("citizenship_required", [
    "Regulated client environment; must be a US person and pass a background check.",
    "- Must be a U.S. Person as defined by ITAR",
    "We can only hire U.S. Persons.",
    "Export laws require that applicants for this position must be US persons (including lawful permanent residents).",
    "A requirement for this role is to be a US Citizen.",
    "- Be a US Citizen",
    "- US Citizen/GC holder",
    "Applicants must be U.S. or Canadian citizens.",
    "- US or Naturalized Citizenship is a requirement",
  ]);
});

test("sponsorship left open is quoted, and a refusal for other lines of work is not one for this job", () => {
  for (const said of [
    "Visa Sponsorship\n\nWe are unable to sponsor or take over sponsorship of an employment visa for roles outside of engineering and product at this time. Sponsorship for engineering roles is not guaranteed.",
    "Sponsorship\n\nSponsorship for this role is not guaranteed.",
    "We can consider sponsorship and will assess this on a case-by-case basis.",
    "Company sponsorship may be available for eligible candidates.",
    "- Remote roles are not eligible for U.S. visa sponsorship",
  ]) {
    const v = detectVisa(said, "US");
    assert.deepEqual([v.status, v.evidence.length], ["unknown", 1], said);
  }
  assert.equal(detectVisa("We cannot sponsor visas for roles based in engineering hubs.", "US").status, "no_sponsorship");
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
    "- Eligible to obtain and maintain an Australian Government Negative Vetting 2 security clearance (NV2)",
    "Nice to have:\n- German\nThis role requires active UK Security Check (SC) clearance at the start date.",
    "- Eligibility for SC clearance (existing clearance is an advantage)",
    "UK SC clearance eligibility required.",
    "- Active Streng Geheim (Top Secret) security clearance (mandatory)",
  ]);
});

test("near misses stay unread", () => {
  each("unknown", [
    "Do not hesitate to apply if you require sponsorship.",
    "Tell us if you do not require sponsorship.",
    "Applicants requiring sponsorship will be considered.",
    "Visa sponsorship: no problem, ask us.",
    "Will you now or in the future require sponsorship for employment visa status?",
    "Candidates without active clearance will work on other accounts.",
    "- Active security clearance preferred",
    "DOD Clearance Required: No.",
    "While a security clearance is not required, it may help.",
    "However sponsorship is not available for all visa types.",
    "- Remote roles are not eligible for U.S. visa sponsorship",
    "No sponsorship required.",
    "If you already have the right to work in the UK, tell us.",
    "You don't need an existing right to work in the UK.",
    "You may need to be eligible for UK Security Clearance (SC) from time to time.",
    "Nice to have:\n- An active security clearance, or eligibility for an agency-sponsored clearance.",
    "- Must be authorized to work in the United States.",
    "- Manage conference sponsorships and event sponsors.",
    "We do not discriminate on national origin, citizenship or military status.",
    "Any offer may be conditioned on your authorization to receive controlled technology without sponsorship for an export license.",
  ]);
});

test("sponsorship for one country only counts for a job there", () => {
  const line = "We can sponsor visas to Germany; for any other country, you need to have existing right to work.";
  assert.equal(detectVisa(line, "other").status, "sponsors");
  assert.equal(detectVisa(line).status, "unknown");
});

test("a public trust and other ways of asking for a clearance", () => {
  each("clearance_required", [
    "- Must be able to OBTAIN and MAINTAIN a Federal or DoD “PUBLIC TRUST”",
    "- Ability to complete a federal Position of Public Trust Level 5 background investigation, and maintain the required clearance",
    "- Clearance: Ability to obtain and hold a Public Trust; an active Secret or TS/SCI is a plus.",
    "- Must be able to obtain and maintain the personnel suitability, credentials, system access, and training required per a Tier 4 public trust clearance.",
    "At the time of application, you must have active Top Secret eligibility.",
    "- An active Q or Top Secret security clearance",
    "You will need to be eligible for UK Security Clearance (SC) and work on site.",
  ]);
  each("unknown", [
    "You will be able to lead work that builds public trust.",
    "Our mission is to maintain public trust in AI.",
    "Preferred:\n- Ability to obtain a Public Trust",
  ]);
  each("citizenship_required", ["Eligibility: must hold citizenship in the target territory (France for now)."]);
});

test("an export-control list is quoted, a plain mention of export laws is not", () => {
  assert.match(exportRule("ITAR:\n- To conform to the rules, applicant must be a (i) U.S. citizen or national, (ii) lawful permanent resident, or be eligible to obtain the required authorizations.")!.quote, /^applicant must be a \(i\) U\.S\. citizen/);
  assert.equal(exportRule("This position may require access to information protected under U.S. export control laws."), undefined);
  for (const said of [
    "This position requires access to technology and/or source code subject to U.S. export control laws.",
    "If export-controlled technology is needed, it is within Employer’s discretion whether to apply for a U.S. government license for such positions.",
    "Any offer may be conditioned on your authorization to receive controlled technology without sponsorship for an export license.",
    "To conform to US export control regulations, candidates should be eligible for any required authorizations from the US government.",
    "To comply with U.S. export control laws and regulations, candidates for this role may need to meet certain legal status requirements.",
  ])
    assert.deepEqual(exportRule(`About us. We build.\n- ${said} We are an equal opportunity employer.`), { quote: said, lists: false });
});

test("the evidence keeps the posting's own spelling", () => {
  const [quote] = detectVisa("You must be a U.S. citizen. We don’t mind where you live.").evidence;
  assert.match(quote!, /U\.S\. citizen/);
  assert.match(quote!, /don’t/);
});
