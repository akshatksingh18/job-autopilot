// A small second copy of what can't be fetched again: applications, notes, interviews, answers and saved searches,
// with the jobs they belong to. Kept in a folder of the user's choice, such as one a cloud drive already backs up.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inside } from "./backup.ts";
import { localDay } from "./core/day.ts";
import { OWN_LETTER, Store } from "./db/store.ts";

/** Everything typed, decided or drafted. Downloaded lists, contacts and other jobs come back by themselves. */
export const PERSONAL_TABLES = [
  "applications", "stage_events", "interviews", "offers", "rejections", "stated_pay", "employer_said", "posting_snapshots", "sent_materials", "ai_outputs",
  "answers", "form_questions", "resume_versions", "stories", "practice", "referral_offers", "referees", "referee_uses", "searches",
];
const NAME = /^applications-\d{4}-\d{2}-\d{2}\.db$/;
/** Days kept. */
export const PERSONAL_KEPT = 7;

const columns = (db: DatabaseSync, schema: string, table: string): string[] =>
  (db.prepare("select name from pragma_table_info(?, ?)").all(table, schema) as { name: string }[]).map((r) => `"${r.name}"`);

/** A fingerprint of the personal tables, the same for a copy as for what it was made from. */
function print(db: DatabaseSync): string {
  const hash = createHash("sha256");
  for (const t of PERSONAL_TABLES) {
    const cols = columns(db, "main", t).sort();
    if (cols.length) hash.update(`${t}\n${JSON.stringify(db.prepare(`select ${cols.join(",")} from "${t}" order by ${cols.join(",")}`).all())}\n`);
  }
  const letter = db.prepare("select value from meta where key = ? and value <> ''").get(OWN_LETTER);
  if (letter) hash.update(`letter\n${JSON.stringify(letter)}\n`);
  return hash.digest("hex");
}

const count = (db: DatabaseSync): number => Number((db.prepare("select count(*) as n from applications").get() as { n: number }).n);

function look<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("pragma busy_timeout = 5000;");
    return read(db);
  } finally {
    db.close();
  }
}

/** The copies in the folder, newest first. */
export const personalCopies = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder).filter((n) => NAME.test(n)).sort().reverse() : []);

/** Fills an empty database of the current shape from the live one, and returns its fingerprint. */
function fill(file: string, live: string): string {
  new Store(file).close();
  const db = new DatabaseSync(file);
  try {
    db.exec("pragma foreign_keys = off; pragma busy_timeout = 5000;");
    db.prepare("attach database ? as live").run(live);
    db.exec("begin");
    const take = (table: string, where = "") => {
      const theirs = new Set(columns(db, "live", table));
      const cols = columns(db, "main", table).filter((c) => theirs.has(c)).join(",");
      if (cols) db.exec(`insert into main."${table}" (${cols}) select ${cols} from live."${table}" ${where}`);
    };
    for (const t of PERSONAL_TABLES) take(t);
    db.prepare("insert into main.meta (key, value) select key, value from live.meta where key = ?").run(OWN_LETTER);
    const owned = PERSONAL_TABLES.filter((t) => columns(db, "main", t).includes('"job_id"')).map((t) => `select job_id from main."${t}"`).join(" union ");
    take("jobs", `where id in (${owned}) or id in (select duplicate_of from live.jobs where id in (${owned}))`);
    db.exec("commit; detach database live;");
    if (db.prepare("pragma foreign_key_check").all().length) throw new Error("some notes have no job");
    // One plain file, with nothing left beside it.
    db.exec("pragma journal_mode = delete; vacuum;");
    return print(db);
  } finally {
    db.close();
  }
}

/**
 * Writes today's copy when anything changed since the newest one, reads it back, and returns its name. An empty
 * application list never follows a full one, so a damaged or new database can't push the good copies out.
 */
export function personalCopy(opts: { dataDir: string; folder: string; projectRoot: string; now?: Date }): string | undefined {
  const live = join(opts.dataDir, "jobs.db");
  if (!existsSync(live)) return undefined;
  const folder = resolve(opts.folder);
  if (inside(resolve(opts.projectRoot), folder) && !inside(resolve(opts.dataDir), folder)) throw new Error("backup.folder must be outside the project, so a copy can never be committed.");
  const newest = personalCopies(folder)[0];
  const now = look(live, (db) => ({ print: print(db), count: count(db) }));
  if (newest) {
    const last = look(join(folder, newest), (db) => ({ print: print(db), count: count(db) }));
    if (last.print === now.print) return undefined;
    if (!now.count && last.count) throw new Error(`there are no applications here, but the copy ${newest} holds ${last.count}, so it was kept. To go back to it, see Settings, Backup.`);
  }
  const part = join(opts.dataDir, "applications.part");
  const clear = () => ["", "-wal", "-shm", "-journal"].forEach((end) => rmSync(part + end, { force: true }));
  const name = `applications-${localDay(opts.now ?? new Date())}.db`;
  clear();
  try {
    const made = fill(part, live);
    mkdirSync(folder, { recursive: true });
    copyFileSync(part, join(folder, name));
    const back = look(join(folder, name), (db) => (Object.values(db.prepare("pragma integrity_check").get() ?? {})[0] === "ok" ? print(db) : ""));
    if (back !== made) throw new Error(`the copy ${name} could not be read back`);
  } finally {
    clear();
  }
  for (const old of personalCopies(folder).slice(PERSONAL_KEPT)) rmSync(join(folder, old), { force: true });
  return name;
}
