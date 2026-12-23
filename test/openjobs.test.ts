// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/db/store.ts";
import { PROFILE, raw } from "./helpers.ts";

test("the kept list of open jobs follows every write, from this process or another", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-open-"));
  const file = join(dir, "jobs.db");
  const mine = new Store(file);
  const theirs = new Store(file);
  try {
    const add = (s: Store, ids: string[]) => s.upsertListing({ listingKey: "greenhouse:acme", complete: true, jobs: ids.map((id) => raw({ externalId: id, title: `Role ${id}`, url: `https://example.com/jobs/${id}` })) });
    add(mine, ["1", "2"]);
    mine.rescoreAll(PROFILE);
    const titles = () => mine.listJobs().map((j) => j.title).sort();
    assert.deepEqual(titles(), ["Role 1", "Role 2"]);

    const first = mine.listJobs();
    first.pop();
    assert.equal(mine.listJobs().length, 2);

    mine.setStage(mine.listJobs().find((j) => j.title === "Role 1")!.id, "saved");
    assert.deepEqual(mine.listJobs({ stages: ["new"] }).map((j) => j.title), ["Role 2"]);
    assert.deepEqual(mine.listJobs({ stages: ["saved"] }).map((j) => j.title), ["Role 1"]);

    add(theirs, ["2", "3"]);
    assert.deepEqual(titles(), ["Role 2", "Role 3"]);
  } finally {
    mine.close();
    theirs.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
