// Reads the guide files named in config.json, and ticks a one-time item in the first of them.

import { readFileSync, writeFileSync } from "node:fs";
import type { Config } from "./config.ts";
import { localDay } from "./core/day.ts";
import { parseGuide, tickInText, ticksOn, type Guide } from "./core/guide.ts";
import type { Store } from "./db/store.ts";

/** Where the app keeps the day's ticks. */
export const TICKS = "daily_ticks";

const MOST = 2_000_000;

/** The guide, or undefined when none is set or its first file can't be read. */
export function loadGuide(files: string[]): Guide | undefined {
  const read = (file: string) => {
    try {
      return readFileSync(file, "utf8").slice(0, MOST);
    } catch {
      return undefined;
    }
  };
  const [first, ...others] = files.map(read);
  return first === undefined ? undefined : parseGuide([first, ...others.filter((t): t is string => t !== undefined)]);
}

/** The guide as its files are now, with today's ticks. */
export function currentGuide(store: Store, config: Pick<Config, "guide">): Guide | undefined {
  const guide = config.guide.files.length ? loadGuide(config.guide.files) : undefined;
  const ticks = ticksOn(store.meta(TICKS), localDay());
  return guide && { ...guide, daily: guide.daily.map((i) => ({ ...i, done: ticks.has(i.key) })) };
}

/** Changes one checkbox in the first file and nothing else; false when the item isn't there or the file isn't plain UTF-8. */
export function tickInFile(file: string, key: string, on: boolean): boolean {
  const bytes = readFileSync(file);
  const text = bytes.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(bytes)) return false;
  const next = tickInText(text, key, on);
  if (next === undefined) return false;
  if (next !== text) writeFileSync(file, next);
  return true;
}
