// The small second copy of applications and notes: what it holds, that it can be started from, and what it won't overwrite.

import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Store } from "../src/db/store.ts";
import { PERSONAL_TABLES, personalCopies, personalCopy } from "../src/personalcopy.ts";
import { raw } from "./helpers.ts";

let root = "";
let data = "";
let folder = "";
before(() => {
  root = mkdtempSync(join(tmpdir(), "jap-copy-"));
  data = join(root, "project", "data");
  folder = join(root, "drive", "applications");
  mkdirSync(data, { recursive: true });
});
after(() => rmSync(root, { recursive: true, force: true }));

const on = (day: number) => ({ dataDir: data, folder, projectRoot: join(root, "project"), now: new Date(2026, 5, day, 12) });
const change = (what: (st: Store) => void) => {
  const st = new Store(join(data, "jobs.db"));
  what(st);
  st.close();
};

test("applications, notes and their jobs are copied when they change, and the app can start from the copy", () => {
  assert.equal(personalCopy(on(1)), undefined, "nothing to copy yet");
  change((st) => {
    st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1", company: "Globex", title: "ML Engineer" }), raw({ externalId: "2", company: "Globex", title: "Clerk" })] });
    const id = st.listJobs({}).find((j) => j.title === "ML Engineer")!.id;
    st.setStage(id, "applied", "Sent with a referral");
  });
  assert.equal(personalCopy(on(1)), "applications-2026-06-01.db");
  assert.deepEqual(readdirSync(folder), ["applications-2026-06-01.db"], "one file and nothing beside it");
  assert.deepEqual(readdirSync(data).filter((n) => n.includes(".part")), []);
  assert.equal(personalCopy(on(2)), undefined, "unchanged");

  const restored = join(root, "restored.db");
  cpSync(join(folder, "applications-2026-06-01.db"), restored);
  const st = new Store(restored);
  const jobs = st.listJobs({});
  assert.deepEqual(jobs.map((j) => [j.title, j.stage]), [["ML Engineer", "applied"]], "only the job with something recorded");
  assert.equal(st.stageEvents(jobs[0]!.id).at(-1)!.note, "Sent with a referral");
  // The next check for jobs meets the same job, not a second one.
  st.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1", company: "Globex", title: "ML Engineer" }), raw({ externalId: "2", company: "Globex", title: "Clerk" })] });
  assert.equal(st.listJobs({}).length, 2);
  st.close();
});

test("an emptied database never replaces a copy that has applications", () => {
  const was = join(root, "was.db");
  cpSync(join(data, "jobs.db"), was);
  change((st) => st.db.exec("delete from stage_events; delete from applications;"));
  assert.throws(() => personalCopy(on(3)), /no applications here, but the copy applications-2026-06-01\.db holds 1/);
  assert.deepEqual(personalCopies(folder), ["applications-2026-06-01.db"]);
  cpSync(was, join(data, "jobs.db"));
});

test("a week of changed days is kept, and other files are left alone", () => {
  cpSync(join(data, "jobs.db"), join(folder, "notes.db"));
  for (let day = 4; day <= 11; day++) {
    change((st) => st.setStage(st.listJobs({}).find((j) => j.stage)!.id, "applied", `Day ${day}`));
    assert.ok(personalCopy(on(day)));
  }
  const kept = personalCopies(folder);
  assert.deepEqual([kept.length, kept[0], kept.at(-1)], [7, "applications-2026-06-11.db", "applications-2026-06-05.db"]);
  assert.ok(existsSync(join(folder, "notes.db")));
});

test("a folder inside the project is refused, and every table is either copied or known to come back", () => {
  assert.throws(() => personalCopy({ ...on(12), folder: join(root, "project", "copies") }), /outside the project/);
  const st = new Store(":memory:");
  const all = (st.db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite%'").all() as { name: string }[]).map((r) => r.name);
  st.close();
  const fetched = ["jobs", "fetch_runs", "meta", "lca", "contacts", "uk_sponsors", "ie_permits", "job_forms", "board_finds", "h1b"];
  assert.deepEqual(all.sort(), [...PERSONAL_TABLES, ...fetched].sort());
});

test("the user's own cover letter is in the copy", () => {
  change((st) => st.saveOwnLetter("I like quiet, careful work."));
  const name = personalCopy(on(20));
  assert.ok(name);
  assert.equal(personalCopy(on(21)), undefined, "unchanged");
  const restored = join(root, "letter.db");
  cpSync(join(folder, name), restored);
  const st = new Store(restored);
  assert.equal(st.ownLetter(), "I like quiet, careful work.");
  st.close();
});
