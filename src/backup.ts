// A consistent copy of what only this computer holds, safe to take while the app is running.

import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { localDay } from "./core/day.ts";

/** Copied beside the database when present. Downloaded H-1B and LCA files are left out: they can be fetched again. */
const COPIED = ["config.json", "profile.json", "resume.md", "tailored"];

/** A folder name from the local date and time, to the second. */
export function backupName(now: Date): string {
  return `${localDay(now)}-${[now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join("")}`;
}

const DAILY = /^daily-\d{4}-\d{2}-\d{2}$/;
/** Automatic copies kept. The copies made by hand are never removed. */
export const DAILY_KEPT = 3;

/**
 * Makes the day's automatic copy in data/backups unless there is one, and returns its folder name when it did. Written
 * under a temporary name first, so a copy cut short never counts as the day's. Then only automatic copies older than
 * the newest few are removed.
 */
export function dailyBackup(opts: { dataDir: string; projectRoot: string; now?: Date }): string | undefined {
  const folder = join(opts.dataDir, "backups");
  const name = `daily-${localDay(opts.now ?? new Date())}`;
  if (existsSync(join(folder, name)) || !existsSync(join(opts.dataDir, "jobs.db"))) return undefined;
  const partial = join(folder, `${name}.part`);
  rmSync(partial, { recursive: true, force: true });
  backupData({ dataDir: opts.dataDir, projectRoot: opts.projectRoot, dest: partial });
  renameSync(partial, join(folder, name));
  const old = readdirSync(folder).filter((n) => DAILY.test(n)).sort().reverse().slice(DAILY_KEPT);
  for (const n of old) rmSync(join(folder, n), { recursive: true, force: true });
  return name;
}

/** The full copies in data/backups, newest first; one cut short is left out. */
export function fullCopies(dataDir: string): string[] {
  const folder = join(dataDir, "backups");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() && !e.name.endsWith(".part") ? [e.name] : []))
    .sort((a, b) => b.replace("daily-", "").localeCompare(a.replace("daily-", "")));
}

export function inside(folder: string, path: string): boolean {
  const rel = relative(folder, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Writes the backup into `dest`, which must be new or empty so nothing is ever overwritten, and returns what was
 * copied. Inside the project only data/ is accepted, since that is the part Git ignores.
 */
export function backupData(opts: { dataDir: string; dest: string; projectRoot: string }): string[] {
  const data = resolve(opts.dataDir);
  const dest = resolve(opts.dest);
  const database = join(data, "jobs.db");
  if (!existsSync(database)) throw new Error(`Nothing to back up: there is no database in ${data}.`);
  if (inside(resolve(opts.projectRoot), dest) && !inside(data, dest)) throw new Error("Choose a folder under data/ or outside the project, so a backup can never be committed.");
  if (inside(join(data, "tailored"), dest)) throw new Error("Choose a folder outside data/tailored, which is itself copied.");
  if (existsSync(dest) && readdirSync(dest).length) throw new Error(`${dest} is not empty; choose a new folder.`);
  mkdirSync(dest, { recursive: true });
  // Opened directly, not through Store, so the copy is the database as it stands, before any upgrade.
  const db = new DatabaseSync(database);
  try {
    db.exec("pragma busy_timeout = 5000;");
    db.prepare("vacuum into ?").run(join(dest, "jobs.db"));
  } finally {
    db.close();
  }
  const present = COPIED.filter((name) => existsSync(join(data, name)));
  for (const name of present) cpSync(join(data, name), join(dest, name), { recursive: true });
  return ["jobs.db", ...present];
}
