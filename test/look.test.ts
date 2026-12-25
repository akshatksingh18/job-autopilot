// The colours stay readable in both looks: every pair of text and background the app draws, at the usual 4.5 to 1.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (name: string) => readFileSync(new URL(`../src/web/static/${name}`, import.meta.url), "utf8");
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
};
const light = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
const mix = (a: Rgb, b: Rgb, part: number) => a.map((v, i) => v * part + b[i]! * (1 - part)) as Rgb;
const PAIR = /light-dark\((#[0-9a-f]+), (#[0-9a-f]+)\)/;

test("text can be read on every background, light and dark", () => {
  const tokens = new Map([...read("app.css").matchAll(new RegExp(`--([\\w]+): ${PAIR.source}`, "g"))].map((m) => [m[1]!, [rgb(m[2]!), rgb(m[3]!)]]));
  const hues = [...read("shell.css").matchAll(new RegExp(`^(\\[data-hue.*?) \\{ --c: ${PAIR.source}`, "gm"))].map((m) => [m[1]!, [rgb(m[2]!), rgb(m[3]!)]] as const);
  assert.ok(tokens.size >= 18 && hues.length >= 10);
  const low: string[] = [];
  for (const look of [0, 1]) {
    const t = (name: string) => tokens.get(name)![look]!;
    const check = (what: string, a: Rgb, b: Rgb) => contrast(a, b) < 4.5 && low.push(`${what} ${look ? "dark" : "light"} ${contrast(a, b).toFixed(2)}`);
    for (const text of ["text", "text2", "muted", "accent"]) for (const on of ["surface", "bg", "soft"]) check(`${text} on ${on}`, t(text), t(on));
    for (const [text, on] of [["onaccent", "accent"], ["accent", "asoft"], ["good", "gsoft"], ["warn", "wsoft"], ["bad", "bsoft"], ["good", "surface"], ["warn", "surface"], ["bad", "surface"], ["surface", "good"]]) check(`${text} on ${on}`, t(text!), t(on!));
    for (const [name, c] of hues) {
      check(`${name} on surface`, c[look]!, t("surface"));
      check(`${name} on its tint`, c[look]!, mix(c[look]!, t("surface"), 0.13));
      for (const text of ["text", "text2"]) check(`${text} on ${name} tint`, t(text), mix(c[look]!, t("surface"), 0.13));
    }
  }
  assert.deepEqual(low, []);
});

test("every field on a page has a name a screen reader or voice control can use", () => {
  const web = new URL("../src/web/", import.meta.url);
  const unnamed: string[] = [];
  let fields = 0;
  for (const file of readdirSync(web).filter((f) => f.endsWith(".ts"))) {
    const code = readFileSync(new URL(file, web), "utf8");
    for (const m of code.matchAll(/<(?:input|textarea|select)\b[^>]*/g)) {
      if (/type="(?:hidden|submit)"|\bhidden$/.test(m[0])) continue;
      fields++;
      const before = code.slice(0, m.index);
      const inLabel = before.lastIndexOf("<label") > before.lastIndexOf("</label");
      if (!inLabel && !m[0].includes("aria-label=")) unnamed.push(`${file}: ${m[0]}`);
    }
  }
  assert.ok(fields > 100);
  assert.deepEqual(unnamed, []);
});
