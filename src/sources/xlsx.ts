// Dependency-free, streaming reader for the first worksheet of an .xlsx file. Built for the DOL
// LCA disclosure files: ~80 MB zips whose sheet XML inflates to over 500 MB, so the sheet is never
// held in memory; only the shared-strings table is.

import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { createInflateRaw } from "node:zlib";
import { Readable } from "node:stream";

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

/** Reads the central directory. Zip64 archives (over 4 GB) are refused with a clear error. */
export async function zipEntries(path: string): Promise<ZipEntry[]> {
  const fh = await open(path, "r");
  try {
    const { size } = await fh.stat();
    const tail = Math.min(size, 65_557);
    const buf = Buffer.alloc(tail);
    await fh.read(buf, 0, tail, size - tail);
    let eocd = -1;
    for (let i = tail - 22; i >= 0; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("not a zip file (no end of central directory)");
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (count === 0xffff || cdOffset === 0xffffffff) throw new Error("zip64 archives are not supported");
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    const entries: ZipEntry[] = [];
    let p = 0;
    for (let k = 0; k < count; k++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error("corrupt zip central directory");
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      entries.push({
        name: cd.toString("utf8", p + 46, p + 46 + nameLen),
        method: cd.readUInt16LE(p + 10),
        compressedSize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24),
        offset: cd.readUInt32LE(p + 42),
      });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  } finally {
    await fh.close();
  }
}

/** A stream of one entry's uncompressed bytes. */
export async function entryStream(path: string, entry: ZipEntry): Promise<Readable> {
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`unsupported zip compression ${entry.method} in ${entry.name}`);
  const fh = await open(path, "r");
  const head = Buffer.alloc(30);
  try {
    await fh.read(head, 0, 30, entry.offset);
  } finally {
    await fh.close();
  }
  if (head.readUInt32LE(0) !== 0x04034b50) throw new Error(`corrupt zip local header for ${entry.name}`);
  const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (entry.compressedSize === 0) return Readable.from([]);
  const raw = createReadStream(path, { start, end: start + entry.compressedSize - 1, highWaterMark: 1 << 20 });
  return entry.method === 0 ? raw : raw.pipe(createInflateRaw());
}

async function entryText(path: string, entry: ZipEntry): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of await entryStream(path, entry)) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXml(s: string): string {
  if (!s.includes("&") && !s.includes("_x")) return s;
  return s
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e] ?? m;
    })
    .replace(/_x([0-9A-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

/** Text of each `<si>`; phonetic runs (`<rPh>`) are dropped, rich-text runs joined. */
export function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) {
    const body = (m[1] ?? "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
    let text = "";
    for (const t of body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\/>/g)) text += t[1] ?? "";
    out.push(decodeXml(text));
  }
  return out;
}

/** Zero-based column index from a cell reference such as "AB12". */
export function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

const CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const ATTR_R = /\br="([A-Z]+)\d*"/;
const ATTR_T = /\bt="(\w+)"/;

/** Values of one `<row>` body, as strings, placed by their column letters. */
export function parseRow(body: string, shared: string[]): string[] {
  const cells: string[] = [];
  let next = 0;
  for (const m of body.matchAll(CELL)) {
    const attrs = m[1] ?? "";
    const inner = m[2] ?? "";
    const r = ATTR_R.exec(attrs);
    const col = r ? columnIndex(r[1]!) : next;
    next = col + 1;
    const type = ATTR_T.exec(attrs)?.[1];
    let value = "";
    if (type === "inlineStr") {
      for (const t of inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) value += t[1] ?? "";
      value = decodeXml(value);
    } else {
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
      value = type === "s" ? (shared[Number(v)] ?? "") : decodeXml(v);
    }
    while (cells.length < col) cells.push("");
    cells[col] = value;
  }
  return cells;
}

/** The first sheet's part name, from the workbook and its relationships. */
async function firstSheet(path: string, entries: ZipEntry[]): Promise<ZipEntry> {
  const byName = new Map(entries.map((e) => [e.name, e]));
  const wb = byName.get("xl/workbook.xml");
  const rels = byName.get("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(await entryText(path, wb))?.[1];
    const relXml = await entryText(path, rels);
    for (const m of relXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const a = m[1] ?? "";
      if (/\bId="([^"]+)"/.exec(a)?.[1] !== rid) continue;
      const target = /\bTarget="([^"]+)"/.exec(a)?.[1] ?? "";
      const name = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      const e = byName.get(name);
      if (e) return e;
    }
  }
  const fallback = byName.get("xl/worksheets/sheet1.xml");
  if (!fallback) throw new Error("no worksheet found in the workbook");
  return fallback;
}

/** Streams the first worksheet's rows, header row included, as arrays of cell text. */
export async function* xlsxRows(path: string): AsyncGenerator<string[]> {
  const entries = await zipEntries(path);
  const ss = entries.find((e) => e.name === "xl/sharedStrings.xml");
  const shared = ss ? parseSharedStrings(await entryText(path, ss)) : [];
  const stream = await entryStream(path, await firstSheet(path, entries));
  stream.setEncoding("utf8");
  let buf = "";
  for await (const chunk of stream) {
    buf += chunk as string;
    const end = buf.lastIndexOf("</row>");
    if (end < 0) continue;
    const ready = buf.slice(0, end + 6);
    buf = buf.slice(end + 6);
    for (const m of ready.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) yield parseRow(m[1] ?? "", shared);
  }
}
