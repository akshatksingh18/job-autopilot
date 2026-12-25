// The command line: a mistyped option is told in one line and starts nothing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("a mistyped option is told in one line", () => {
  const dir = mkdtempSync(join(tmpdir(), "jap-cli-"));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["--no-warnings", fileURLToPath(new URL("../src/cli.ts", import.meta.url)), ...args], { env: { ...process.env, JAP_DATA_DIR: dir }, encoding: "utf8", timeout: 30_000 });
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
