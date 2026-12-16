import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/db/store.ts";
import { backupData, backupName } from "../src/backup.ts";
import { raw } from "./helpers.ts";

function seeded(path = ":memory:"): { store: Store; id: number } {
  const store = new Store(path);
  store.upsertListing({ listingKey: "greenhouse:globex", complete: true, jobs: [raw({ externalId: "1", descriptionText: "Build things." })] });
  return { store, id: store.listJobs({})[0]!.id };
}

const move = (store: Store, id: number, change: () => unknown) => {
  const before = store.moveCheckpoint(id);
  change();
  return { before, after: store.moveCheckpoint(id) };
};

test("undoing a dismissal leaves the job untracked, with no trace on its timeline", () => {
  const { store, id } = seeded();
  const m = move(store, id, () => store.setStage(id, "dismissed"));
  assert.equal(store.restoreCheckpoint(id, m.before, m.after), true);
  assert.equal(store.application(id), undefined);
  assert.deepEqual(store.stageEvents(id), []);
  store.close();
});

test("undo restores the earlier stage, follow-up date, notes and kept posting", () => {
  const { store, id } = seeded();
  store.setStage(id, "applied", undefined, "2026-03-02T12:00:00.000Z", { followUpDays: 7 });
  store.updateApplication(id, { notes: "Spoke to Sam Example" });
  const application = store.application(id);
  const events = store.stageEvents(id);
  const snapshot = store.postingSnapshot(id);
  const m = move(store, id, () => store.setStage(id, "saved"));
  assert.equal(store.postingSnapshot(id), undefined);
  assert.equal(store.restoreCheckpoint(id, m.before, m.after), true);
  assert.deepEqual(store.application(id), application);
  assert.deepEqual(store.stageEvents(id), events);
  assert.deepEqual(store.postingSnapshot(id), snapshot);
  store.close();
});

test("an undo is refused once the job has changed again", () => {
  const { store, id } = seeded();
  const m = move(store, id, () => store.setStage(id, "saved"));
  store.updateApplication(id, { notes: "Written after saving" });
  assert.equal(store.restoreCheckpoint(id, m.before, m.after), false);
  assert.equal(store.application(id)?.notes, "Written after saving");
  store.close();
});

test("a backup is a readable copy in a new folder, and never overwrites or lands in the repository", () => {
  const root = mkdtempSync(join(tmpdir(), "jap-backup-"));
  const data = join(root, "project", "data");
  mkdirSync(join(data, "tailored", "1"), { recursive: true });
  writeFileSync(join(data, "profile.json"), '{"name":"Sam Example"}');
  writeFileSync(join(data, "tailored", "1", "resume.tex"), "text");
  const { store, id } = seeded(join(data, "jobs.db"));
  store.setStage(id, "saved");
  const opts = { dataDir: data, projectRoot: join(root, "project") };
  const dest = join(data, "backups", backupName(new Date()));
  // Taken while the store is still open, as with a running app.
  assert.deepEqual(backupData({ ...opts, dest }), ["jobs.db", "profile.json", "tailored"]);
  const copy = new Store(join(dest, "jobs.db"));
  assert.equal(copy.application(id)?.stage, "saved");
  copy.close();
  assert.equal(readFileSync(join(dest, "tailored", "1", "resume.tex"), "utf8"), "text");
  assert.throws(() => backupData({ ...opts, dest }), /not empty/);
  assert.throws(() => backupData({ ...opts, dest: join(root, "project", "docs") }), /never be committed/);
  assert.throws(() => backupData({ ...opts, dest: join(data, "tailored", "copy") }), /outside data\/tailored/);
  assert.equal(existsSync(join(root, "project", "docs")), false);
  assert.throws(() => backupData({ ...opts, dataDir: join(root, "nowhere"), dest: join(root, "out") }), /Nothing to back up/);
  store.close();
  rmSync(root, { recursive: true, force: true });
});
