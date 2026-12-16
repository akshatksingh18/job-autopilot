import { test } from "node:test";
import assert from "node:assert/strict";
import { findResidency, residencyPlaces, residencyShortfall } from "../src/core/residency.ts";
import { scoreJob } from "../src/core/score.ts";
import { preApplyChecks } from "../src/core/preapply.ts";
import { NOW, PROFILE, record } from "./helpers.ts";

const read = (text: string) => {
  const r = findResidency(text);
  return r ? `${[...r.states, ...r.zones].sort().join(" ")}${r.complete ? "" : " partial"}${r.relocatable ? " relocatable" : ""}` : "none";
};

test("states, cities, metro areas and time zones a posting limits living to", () => {
  assert.equal(read("Candidates must currently reside in Colorado. We only consider applicants there."), "CO");
  assert.equal(read("Must be based in Washington, D.C., Maryland, or Virginia with willingness to travel."), "DC MD VA");
  assert.equal(read("- Must Reside in Dallas, New York City, Jersey City or Columbus."), "NJ NY OH TX");
  assert.equal(read("You must live in OR or WA."), "OR WA");
  assert.equal(read("WHAT YOU'LL BRING\n- Reside in the Central or Pacific time zone, with a preference for Dallas"), "Central Pacific");
  assert.equal(read("Must reside in the Pacific or Eastern Time Zone (US)."), "Eastern Pacific");
  assert.equal(read("Held from our hub or remotely within the Eastern US time zone."), "Eastern");
  assert.equal(read("You must be based in the Washington, DC metropolitan area."), "DC MD VA");
  assert.equal(read("Must be located in, or willing to relocate to, the San Francisco Bay Area."), "CA relocatable");
  assert.equal(read("You must be based in Austin, TX and be able to travel."), "TX");
});

test("unrecognised places are shown but not judged, and other wording is ignored", () => {
  assert.equal(read("Must be based in Chicago or Smallville."), "IL partial");
  assert.equal(read("Must be based in the US."), "none");
  assert.equal(read("Must be located in Canada."), "none");
  assert.equal(read("Customer data must reside in California."), "none");
  assert.equal(read("You must live within 60 minutes of the site."), "none");
  assert.equal(read("We prefer people who are based in Texas."), "none");
  assert.equal(read("Our team is based in New York."), "none");
  assert.equal(residencyPlaces({ states: ["CA", "NY", "TX"], zones: [] }), "CA, NY or TX");
  assert.equal(residencyPlaces({ states: [], zones: ["Pacific"] }), "Pacific time states");
});

const home = (location: string, locations: string[] = []) => ({ ...PROFILE, locations, contact: { location } });
const job = (text: string, locationText = "Remote, US") => record({ locationText, descriptionText: `Python and PyTorch. ${text}` });

test("only a remote job that excludes your home state and preferred places is a shortfall", () => {
  const eastern = job("Must reside in the Eastern Time Zone.");
  assert.equal(residencyShortfall(eastern, home("Austin, TX")), "Remote only from Eastern time states");
  assert.equal(residencyShortfall(eastern, home("Boston, MA")), undefined);
  // A split state is not ruled out.
  assert.equal(residencyShortfall(eastern, home("Miami, FL")), undefined);
  assert.equal(residencyShortfall(eastern, home("Austin, TX", ["New York"])), undefined);
  assert.equal(residencyShortfall(eastern, home("")), undefined);
  assert.equal(residencyShortfall(job("Must reside in Colorado.", "Denver, CO"), home("Austin, TX")), undefined);
  assert.equal(residencyShortfall(job("Must reside in Colorado or Smallville."), home("Austin, TX")), undefined);
});

test("a shortfall caps the score and is raised before applying", () => {
  const j = job("Must reside in Colorado.");
  const score = scoreJob(j, home("Austin, TX"), NOW);
  assert.equal(score.mismatch, "Remote only from CO");
  assert.ok(score.total <= 45);
  assert.ok(score.flags.includes("Remote only from CO"));
  const checks = preApplyChecks({ ...j, score }, { now: NOW }).filter((c) => c.text.includes("Remote only from CO"));
  assert.equal(checks.length, 1);
  assert.equal(scoreJob(j, home("Denver, CO"), NOW).mismatch, undefined);
});
