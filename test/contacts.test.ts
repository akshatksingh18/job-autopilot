// Synthetic test data only; no real people.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseContacts, parseContactsAny, parseContactsJson, parseCsv, referralNote } from "../src/core/contacts.ts";
import { jobsExchange } from "../src/core/export.ts";
import { employerKey } from "../src/sources/h1b.ts";
import { Store } from "../src/db/store.ts";

const LINKEDIN = `﻿Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Sam,Example,https://profiles.example.com/sam-example,,"Acme Robotics, Inc.",Staff Engineer,01 Mar 2025
Alex,Sample,https://profiles.example.com/alex-sample,alex@example.com,Beta Labs,"Manager, ""Data""",15 Jan 2024
Jo,Nobody,javascript:alert(1),,,Student,02 Feb 2023
`;

test("CSV parsing handles quotes, escaped quotes, CRLF and embedded newlines", () => {
  assert.deepEqual(parseCsv('a,"b,c","d ""e"""\r\n"multi\nline",x,\r\n'), [["a", "b,c", 'd "e"'], ["multi\nline", "x", ""]]);
});

test("a LinkedIn connections export becomes contacts; rows without a company are skipped", () => {
  const { rows, skipped } = parseContacts(LINKEDIN);
  assert.equal(skipped, 1);
  assert.deepEqual(rows[0], {
    name: "Sam Example", company: "Acme Robotics, Inc.", title: "Staff Engineer", url: "https://profiles.example.com/sam-example", email: null,
    connectedOn: "01 Mar 2025", strength: null, lastContact: null, tier: null, referral: null, alumni: false,
  });
  assert.equal(rows[1]?.title, 'Manager, "Data"');
  assert.deepEqual(parseContacts("Name,Organization,Title\nPat Example,Gamma Corp,CTO\n").rows[0]?.company, "Gamma Corp");
  assert.deepEqual(parseContacts("just,some,text\n1,2,3\n").rows, []);
});

test("contacts match companies by normalised name or alias, re-imports update, removal clears", () => {
  const st = new Store(":memory:");
  assert.deepEqual(st.importContacts(parseContacts(LINKEDIN).rows, "csv"), { added: 2, updated: 0, removed: 0 });
  assert.deepEqual(st.importContacts(parseContacts(LINKEDIN).rows, "csv"), { added: 0, updated: 2, removed: 0 });
  assert.deepEqual(st.contactsAt("Acme Robotics").map((c) => c.name), ["Sam Example"]);
  assert.deepEqual(st.contactsAt("ACME ROBOTICS LLC").map((c) => c.name), ["Sam Example"]);
  assert.deepEqual(st.contactsAt("Beta"), []);
  assert.deepEqual(st.contactsAt("Beta", { Beta: "Beta Labs" }).map((c) => c.name), ["Alex Sample"]);
  assert.equal(st.contactCounts().get("acme robotics"), 1);
  assert.equal(st.removeContacts(), 2);
  assert.equal(st.contactTotal(), 0);
  st.close();
});

test("the referral note names the role and signs with the user's name", () => {
  const note = referralNote({ name: "Sam Example" }, { title: "ML Engineer", company: "Acme", url: "https://example.com/jobs/1" }, "Pat Example");
  assert.match(note, /^Hi Sam,\n/);
  assert.match(note, /ML Engineer role at Acme \(https:\/\/example\.com\/jobs\/1\)/);
  assert.match(note, /Pat Example$/);
  assert.doesNotMatch(referralNote({ name: "Sam" }, { title: "T", company: "C", url: "u" }), /\n$/);
});

const EXCHANGE = JSON.stringify({
  format: "job-autopilot-contacts/1",
  generated: "2026-01-01T00:00:00Z",
  contacts: [
    { url: "https://profiles.example.com/sam-example", name: "Sam Example", company: "Acme Robotics", title: "Staff Engineer", activity: 72, tier: "Strong", lastContact: "2025-11-02", connected: "2023-03-01", referral: "Requested", alumni: "verified" },
    { url: "https://profiles.example.com/lee-sample", name: "Lee Sample", company: "Acme Robotics", activity: 12, tier: "Light" },
    { name: "No Company" },
    "not an object",
  ],
});

test("the exchange JSON carries activity, tier, referral and alumni; bad entries are skipped", () => {
  const { rows, skipped } = parseContactsJson(EXCHANGE);
  assert.equal(skipped, 2);
  assert.deepEqual(rows[0], {
    name: "Sam Example", company: "Acme Robotics", title: "Staff Engineer", url: "https://profiles.example.com/sam-example", email: null,
    connectedOn: "2023-03-01", strength: 72, lastContact: "2025-11-02", tier: "Strong", referral: "Requested", alumni: true,
  });
  assert.equal(parseContactsAny(EXCHANGE).exchange, true);
  assert.equal(parseContactsAny("Name,Company\nPat,Gamma\n").exchange, false);
  assert.throws(() => parseContactsJson("{"), /not valid JSON/);
  assert.throws(() => parseContactsJson('{"format":"other/1","contacts":[]}'), /expected/);
  assert.equal(parseContactsJson('{"format":"job-autopilot-contacts/1","contacts":[{"name":"A B","company":"Acme","activity":250}]}').rows[0]?.strength, 100);
});

test("an exchange import replaces the list by profile URL and lists the strongest relationship first", () => {
  const st = new Store(":memory:");
  st.importContacts(parseContacts(LINKEDIN).rows, "csv");
  assert.deepEqual(st.importContacts(parseContactsJson(EXCHANGE).rows, "exchange", { replace: true }), { added: 1, updated: 1, removed: 1 });
  assert.equal(st.contactSource(), "exchange");
  const at = st.contactsAt("Acme Robotics");
  assert.deepEqual(at.map((c) => [c.name, c.strength]), [["Sam Example", 72], ["Lee Sample", 12]]);
  assert.equal(at[0]?.referral, "Requested");
  assert.equal(at[0]?.alumni, true);
  assert.equal(st.contactTotal(), 2, "the CSV-only contact at Beta Labs was removed");
  st.close();
});

test("open jobs export as exchange JSON with links back to the app", () => {
  const job = { id: 7, company: "Acme Robotics, Inc.", title: "ML Engineer", url: "https://example.com/jobs/7", score: { total: 81 }, visa: { status: "sponsors" }, locationText: "Remote", description: "Build models.", remote: true, firstSeen: "2026-01-02T10:00:00Z", stage: null };
  const out = JSON.parse(jobsExchange([job as never], "http://127.0.0.1:4317/", employerKey, new Date("2026-01-03T00:00:00Z")));
  assert.equal(out.format, "job-autopilot-jobs/1");
  assert.equal(out.generated, "2026-01-03T00:00:00.000Z");
  assert.deepEqual(out.jobs[0], {
    company: "Acme Robotics, Inc.", companyKey: "acme robotics", title: "ML Engineer", url: "https://example.com/jobs/7", score: 81, visa: "sponsors",
    location: "Remote", countries: [], remote: true, firstSeen: "2026-01-02", stage: null, appUrl: "http://127.0.0.1:4317/job/7",
  });
  const full = JSON.parse(jobsExchange([{ ...job, locationText: "Berlin, Germany" } as never], "http://127.0.0.1:4317/", employerKey, new Date(), { text: true }));
  assert.deepEqual([full.jobs[0].countries, full.jobs[0].text], [["Germany"], "Build models."]);
});
