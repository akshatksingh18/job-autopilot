import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/db/store.ts";
import { backupData, backupName, dailyBackup } from "../src/backup.ts";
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

test("one automatic copy a day, keeping the last three and every copy made by hand", () => {
  const root = mkdtempSync(join(tmpdir(), "jap-daily-"));
  const opts = { dataDir: root, projectRoot: join(root, "project") };
  assert.equal(dailyBackup(opts), undefined, "nothing to copy yet");
  seeded(join(root, "jobs.db")).store.close();
  const folder = join(root, "backups");
  mkdirSync(join(folder, "2025-12-01-080000"), { recursive: true });
  mkdirSync(join(folder, "daily-2026-01-05.part"));
  for (const day of [1, 2, 3, 4, 5]) assert.equal(dailyBackup({ ...opts, now: new Date(2026, 0, day, 9) }), `daily-2026-01-0${day}`);
  assert.equal(dailyBackup({ ...opts, now: new Date(2026, 0, 5, 18) }), undefined, "already copied that day");
  assert.deepEqual(readdirSync(folder).sort(), ["2025-12-01-080000", "daily-2026-01-03", "daily-2026-01-04", "daily-2026-01-05"]);
  assert.equal(existsSync(join(folder, "daily-2026-01-05", "jobs.db")), true);
  rmSync(root, { recursive: true, force: true });
});
