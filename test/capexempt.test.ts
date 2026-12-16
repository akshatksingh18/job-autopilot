import { test } from "node:test";
import assert from "node:assert/strict";
import { capExempt } from "../src/core/capexempt.ts";
import { wordingGaps } from "../src/core/keywords.ts";
import { matches, withDefaults } from "../src/core/search.ts";
import { PROFILE, record } from "./helpers.ts";

const at = (company: string, description = "Build models.", status: "unknown" | "no_sponsorship" = "unknown") => ({ company, title: "ML Engineer", description, visa: { status, evidence: [], everify: false } });

test("universities and national laboratories read as possibly cap-exempt", () => {
  for (const company of ["University of Example", "Example State University", "Example University", "Sample College", "Example Institute of Technology", "Globex National Laboratory", "Initech National Accelerator Laboratory"])
    assert.ok(capExempt(at(company)), company);
});

test("companies that only borrow the words are not", () => {
  for (const company of ["Globex", "University Games", "Collegeboard", "University of Phoenix", "National Instruments", "Institute for Sales"]) assert.equal(capExempt(at(company)), null, company);
});

test("the posting's own claim counts with its quote, and a denial or refusal to sponsor overrides", () => {
  const said = capExempt(at("Globex", "We are an H-1B cap-exempt employer."));
  assert.match(said?.quote ?? "", /cap-exempt/);
  assert.equal(capExempt(at("Example University", "This position is not cap-exempt.")), null);
  assert.equal(capExempt(at("Example University", "Build models.", "no_sponsorship")), null);
});

test("a saved search can keep only possibly cap-exempt employers", () => {
  const spec = withDefaults({ capExempt: true, hideBlocked: false });
  assert.equal(matches(record({ company: "Example University" }), spec), true);
  assert.equal(matches(record({ company: "Globex" }), spec), false);
});

test("skills several postings name and the resume leaves unsaid are counted once a role", () => {
  const posting = (id: number, dedupeKey = `k${id}`) => ({ id, dedupeKey, title: "ML Engineer", company: `Globex ${id}`, description: "PyTorch and Kubernetes." });
  const got = wordingGaps([posting(1), posting(2), posting(3, "k1")], PROFILE, "Ran services on k8s.");
  assert.equal(got.checked, 2);
  assert.deepEqual(
    got.gaps.map((g) => [g.term, g.resume, g.jobs]),
    [
      ["PyTorch", null, 2],
      ["Kubernetes", "k8s", 2],
    ],
  );
  assert.deepEqual(wordingGaps([posting(1)], PROFILE, "Ran services on k8s.").gaps, []);
  assert.deepEqual(wordingGaps([posting(1), posting(2)], PROFILE, "").gaps, []);
});
