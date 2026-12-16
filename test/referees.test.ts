import { test } from "node:test";
import assert from "node:assert/strict";
import { headsUpNote, parseReferee, refereeStates, type Referee, type RefereeUse } from "../src/core/referees.ts";
import { applicationAsks, askLabel } from "../src/core/asks.ts";
import { Store } from "../src/db/store.ts";
import { raw } from "./helpers.ts";

const TODAY = "2026-06-15";
const form = (o: Record<string, string>) => new URLSearchParams(o);
const referee = (id: number, name: string, over: Partial<Referee> = {}): Referee => ({ id, name, relation: "", contact: "", status: "agreed", askedOn: "2026-06-01", notes: "", ...over });
const use = (refereeId: number, jobId: number, givenOn: string): RefereeUse => ({ refereeId, jobId, givenOn, title: "ML Engineer", company: "Globex" });

test("reads a reference from the form, dating an ask and refusing bad input", () => {
  assert.deepEqual(parseReferee(form({ name: "  Alex   Example ", status: "agreed", contact: "alex@example.com" }), TODAY), {
    name: "Alex Example", relation: "", contact: "alex@example.com", status: "agreed", askedOn: TODAY, notes: "",
  });
  const unasked = parseReferee(form({ name: "Alex", status: "to-ask" }), TODAY);
  assert.equal(typeof unasked === "string" ? unasked : unasked.askedOn, null);
  assert.match(parseReferee(form({ name: " " }), TODAY) as string, /name/);
  assert.match(parseReferee(form({ name: "Alex", status: "maybe" }), TODAY) as string, /stand/);
  assert.match(parseReferee(form({ name: "Alex", askedOn: "2026-02-30" }), TODAY) as string, /calendar date/);
  assert.match(parseReferee(form({ name: "Alex", askedOn: "2026-06-16" }), TODAY) as string, /future/);
});

test("lists agreed references first, the least recently used leading", () => {
  const rows = refereeStates(
    [referee(1, "Declined", { status: "declined" }), referee(2, "Used lately"), referee(3, "Never used"), referee(4, "Used before"), referee(5, "Asked", { status: "asked", askedOn: TODAY })],
    [use(2, 1, "2026-06-14"), use(4, 2, "2026-05-01")],
    TODAY,
  );
  assert.deepEqual(rows.map((r) => r.referee.name), ["Never used", "Used before", "Used lately", "Asked", "Declined"]);
  assert.equal(rows[2]!.lastGiven, "2026-06-14");
  assert.ok(rows.every((r) => r.warning === null));
});

test("warns about a silent ask, a busy reference and an old yes", () => {
  const warn = (r: Referee, uses: RefereeUse[] = []) => refereeStates([r], uses, TODAY)[0]!.warning;
  assert.match(warn(referee(1, "A", { status: "asked", askedOn: "2026-06-08" }))!, /No answer in 7 days/);
  assert.equal(warn(referee(1, "A", { status: "asked", askedOn: "2026-06-09" })), null);
  const three = [use(1, 1, "2026-06-01"), use(1, 2, "2026-06-05"), use(1, 3, "2026-06-10")];
  assert.match(warn(referee(1, "A"), three)!, /3 applications/);
  assert.equal(warn(referee(1, "A"), three.slice(1)), null);
  assert.match(warn(referee(1, "A", { askedOn: "2025-06-01" }))!, /more than a year/i);
  assert.equal(warn(referee(1, "A", { askedOn: "2025-06-01" }), [use(1, 1, "2026-05-01")]), null);
});

test("writes a heads-up note", () => {
  const note = headsUpNote({ name: "Alex Example" }, { title: "ML Engineer", company: "Globex" }, "Sam Example");
  assert.match(note, /^Hi Alex,/);
  assert.match(note, /ML Engineer role at Globex/);
  assert.match(note, /Sam Example$/);
});

test("keeps references and their uses, and drops a removed one's uses", () => {
  const store = new Store(":memory:");
  store.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: [raw()] });
  const job = store.listJobs()[0]!;
  const input = { name: "Alex", relation: "Manager", contact: "", status: "agreed", askedOn: TODAY, notes: "" } as const;
  assert.equal(store.saveReferee(input), true);
  const id = store.referees()[0]!.id;
  assert.equal(store.saveReferee({ ...input, relation: "Lead" }, id), true);
  assert.equal(store.saveReferee(input, id + 1), false);
  assert.equal(store.referees()[0]!.relation, "Lead");
  assert.equal(store.addRefereeUse(id, job.id, TODAY), true);
  assert.equal(store.addRefereeUse(id, job.id, TODAY), false);
  assert.deepEqual(store.refereeUses(), [{ refereeId: id, jobId: job.id, givenOn: TODAY, title: job.title, company: job.company }]);
  assert.equal(store.removeRefereeUse(id, job.id), true);
  store.addRefereeUse(id, job.id, TODAY);
  assert.equal(store.removeReferee(id), true);
  assert.deepEqual(store.refereeUses(), []);
  store.close();
});

test("reads a posting's request for references, and only a request to send them now", () => {
  const asks = (description: string) => applicationAsks({ description }).map(askLabel);
  for (const t of [
    "Please include three professional references.",
    "Submit your resume. Provide the names of two references.",
    "Send us your references with the application.",
    "Professional references are required.",
    "Attach a list of 3 work references.",
  ]) assert.deepEqual(asks(t), ["References"], t);
  assert.deepEqual(asks("You may also include two references."), ["References (optional)"]);
  for (const t of [
    "You will write and provide API references for developers.",
    "Please provide references upon request.",
    "Finalists will be asked to provide three professional references.",
    "We run reference checks before an offer.",
    "Do not include professional references.",
  ]) assert.deepEqual(asks(t), [], t);
});
