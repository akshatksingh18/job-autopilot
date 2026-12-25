import assert from "node:assert/strict";
import { test } from "node:test";
import { copiedElsewhere, linkCopies, placesIn, sharePlace, type Posting } from "../src/core/duplicates.ts";
import { dedupeKey } from "../src/core/search.ts";

const posting = (id: number, over: Partial<Posting> = {}, text = "Build models."): Posting => ({
  id, role: "globex|ml engineer", listingKey: "ashby:globex", locationText: "New York, NY", remote: false, rank: 2, tracked: false, text: () => text, ...over,
});
const links = (...list: Posting[]) => [...linkCopies(list)].sort((a, b) => a[0] - b[0]).map(([, to]) => to);

test("what a title says in brackets makes it another role, unless it is a place or a way of working", () => {
  const key = (title: string, company = "Globex") => dedupeKey(company, title, "New York, NY", false);
  assert.notEqual(key("Software Engineer (Payments)"), key("Software Engineer (Search)"));
  assert.notEqual(key("Software Engineer (Payments)"), key("Software Engineer"));
  for (const same of ["Software Engineer (Remote)", "Software Engineer (m/f/d)", "Software Engineer (New York)"]) assert.equal(key(same), key("Software Engineer"), same);
  assert.equal(key("Software Engineer", "Globex AI"), key("Software Engineer"));
});

test("two postings of one board are copies only when they say the same about the same place", () => {
  assert.deepEqual(links(posting(1), posting(2)), [null, 1]);
  assert.deepEqual(links(posting(1), posting(2, {}, "Build payment systems.")), [null, null]);
  assert.deepEqual(links(posting(1), posting(2, { locationText: "Austin, TX" })), [null, null]);
  assert.deepEqual(links(posting(1), posting(2, { role: "globex|data engineer" })), [null, null]);
});

test("a posting from another source is a copy when the places can match, and the better source is shown", () => {
  const feed = { listingKey: null, rank: 1 };
  assert.deepEqual(links(posting(1, { ...feed, locationText: "NYC" }, "Short text."), posting(2)), [2, null]);
  assert.deepEqual(links(posting(1), posting(2, { ...feed, locationText: "London, UK" })), [null, null]);
  assert.deepEqual(links(posting(1), posting(2, { ...feed, locationText: "" })), [null, 1]);
});

test("nearly the same text under another company name or title is the same job, a shared paragraph is not", () => {
  const line = (n: number) => `- Task ${n}: own the ${n}th service from its design to its running in production, and report on it each month.`;
  const text = Array.from({ length: 12 }, (_, i) => line(i)).join("\n");
  const from = { source: "greenhouse", locationText: "Austin, TX", remote: false };
  const job = { ...from, id: 1, company: "Initech", description: text };
  const pool = [
    job,
    { ...from, id: 2, company: "Globex Staffing", description: `Our client is hiring.\n${text}\nCall us.` },
    { ...from, id: 3, company: "Initech Inc.", description: text },
    { ...from, id: 5, source: "jobfound", company: "Initech Inc.", description: text },
    { ...from, id: 6, source: "jobfound", locationText: "Tokyo", company: "Initech", description: text },
    { ...from, id: 4, company: "Umbrella", description: `${line(0)}\n${Array.from({ length: 12 }, (_, i) => line(i).replace("own the", "sell and invoice our").replace("design to its running in production", "first call through to a signed order").replace("report on it", "phone the buyer")).join("\n")}` },
  ];
  assert.deepEqual(copiedElsewhere(job, pool).map((j) => j.id), [2, 5]);
  assert.deepEqual(copiedElsewhere({ ...job, description: "Build models." }, pool), []);
});

test("a tracked job keeps its own record", () => {
  assert.deepEqual(links(posting(1), posting(2, { tracked: true })), [2, null]);
  assert.deepEqual(links(posting(1, { tracked: true }), posting(2, { tracked: true })), [null, null]);
});

test("places are compared by their names", () => {
  assert.deepEqual(placesIn("New York, NY; Remote - US"), ["new york", "united states"]);
  const at = (a: string, b: string, remote = false) => sharePlace({ locationText: a, remote }, { locationText: b, remote });
  assert.equal(at("SF / NYC", "San Francisco, CA"), true);
  assert.equal(at("Berlin, Germany", "Germany"), true);
  assert.equal(at("Berlin, Germany", "Munich, Germany"), false);
  assert.equal(at("Remote", "Remote - US", true), true);
});
