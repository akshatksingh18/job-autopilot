// A consistent copy of what only this computer holds, safe to take while the app is running.

import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { localDay } from "./core/day.ts";

/** Copied beside the database when present. Downloaded H-1B and LCA files are left out: they can be fetched again. */
const COPIED = ["config.json", "profile.json", "resume.md", "tailored"];

/** A folder name from the local date and time, to the second. */
export function backupName(now: Date): string {
  return `${localDay(now)}-${[now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join("")}`;
}

function inside(folder: string, path: string): boolean {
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
