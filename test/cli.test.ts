// The command line: a mistyped option is told in one line and starts nothing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = (dir: string, ...args: string[]) =>
  spawnSync(process.execPath, ["--no-warnings", fileURLToPath(new URL("../src/cli.ts", import.meta.url)), ...args], { env: { ...process.env, JAP_DATA_DIR: dir }, encoding: "utf8", timeout: 30_000 });

test("a mistyped option is told in one line", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-cli-"));
  const run = (...args: string[]) => cli(dir, ...args);
  try {
    for (const [args, says] of [
      [["serve", "--port", "abc"], /^error: --port needs a whole number from 1 to 65535, not "abc"/],
      [["find-boards", "--limit", "0"], /^error: --limit needs a whole number of 1 or more, not "0"/],
      [["list", "--limt", "5"], /^error: Unknown option '--limt'/],
      [["nope"], /^error: unknown command "nope"/],
    ] as const) {
      const r = run(...args);
      assert.equal(r.status, 2, args.join(" "));
      assert.match(r.stderr, says);
      assert.match(r.stderr, /cli\.ts help\s*$/);
      assert.ok(r.stderr.trim().split("\n").length <= 3, r.stderr);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a damaged settings file or database is named, with the copy to go back to", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-damaged-"));
  try {
    assert.equal(cli(dir, "init").status, 0);
    const config = readFileSync(join(dir, "config.json"), "utf8");
    writeFileSync(join(dir, "config.json"), '{ "boards": [ ');
    let r = cli(dir, "digest");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^error: .*config\.json can't be read: .*\nCorrect it in a text editor\.\s*$/);
    // Settings that can't be read never become the day's copy.
    assert.equal(cli(dir, "fetch").status, 1);
    assert.equal(existsSync(join(dir, "backups")), false);

    writeFileSync(join(dir, "config.json"), config);
    assert.equal(cli(dir, "digest").status, 0);
    assert.equal(cli(dir, "backup").status, 0);
    const copy = join(dir, "backups", readdirSync(join(dir, "backups"))[0]!);
    // Cut short by a crash: never offered.
    mkdirSync(join(dir, "backups", "daily-2999-01-01.part"));
    writeFileSync(join(dir, "backups", "daily-2999-01-01.part", "jobs.db"), "");

    writeFileSync(join(dir, "profile.json"), "");
    r = cli(dir, "digest");
    assert.ok(r.stderr.includes(`go back to the last copy:\n  ${join(copy, "profile.json")}\nover\n  ${join(dir, "profile.json")}`), r.stderr);
    writeFileSync(join(dir, "profile.json"), "{}");

    writeFileSync(join(dir, "jobs.db"), "not a database, ".repeat(600));
    r = cli(dir, "digest");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^error: .*jobs\.db is damaged and can't be opened\./);
    assert.ok(r.stderr.includes(join(copy, "jobs.db")), r.stderr);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
