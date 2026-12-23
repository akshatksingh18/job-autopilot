// Synthetic test data only; no real people or private profiles.
import { crc32, deflateRawSync } from "node:zlib";
import type { JobRecord, Profile, RawJob } from "../src/core/types.ts";
import { enrich } from "../src/core/enrich.ts";

export const NOW = Date.parse("2026-06-15T12:00:00Z");
export const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

export function raw(over: Partial<RawJob> = {}): RawJob {
  return {
    source: "greenhouse",
    externalId: "1",
    company: "Acme Robotics",
    title: "Machine Learning Engineer",
    url: "https://example.com/jobs/1",
    locationText: "New York, NY",
    descriptionText: "We use Python and PyTorch to ship models. 2+ years of experience required.",
    postedAt: daysAgo(1),
    ...over,
  };
}

export function record(over: Partial<RawJob> = {}, extra: Partial<JobRecord> = {}): JobRecord {
  const r = raw(over);
  const e = enrich(r);
  return {
    id: 1,
    source: r.source,
    externalId: r.externalId,
    listingKey: "greenhouse:acme",
    company: r.company,
    title: r.title,
    url: r.url,
    applyUrl: r.applyUrl ?? null,
    locationText: r.locationText,
    remote: e.remote,
    workplace: e.workplace ?? null,
    department: r.department ?? null,
    employmentType: r.employmentType ?? null,
    description: r.descriptionText,
    postedAt: r.postedAt ?? null,
    firstSeen: daysAgo(1),
    lastSeen: daysAgo(0),
    closedAt: null,
    salary: e.salary ?? null,
    seniority: e.seniority,
    minYears: e.minYears ?? null,
    country: e.country,
    visa: e.visa,
    dedupeKey: "k",
    duplicateOf: null,
    repostOf: null,
    repostCount: 0,
    score: null,
    stage: null,
    ...extra,
  };
}

export const PROFILE: Profile = {
  targetTitles: ["Machine Learning Engineer", "Data Scientist"],
  skills: [{ name: "Python", weight: 2 }, { name: "PyTorch", aliases: ["torch"] }, { name: "Kubernetes", aliases: ["k8s"] }],
  avoidKeywords: ["sales"],
  locations: ["New York"],
  remote: "ok",
  countries: ["US"],
  seniority: ["entry", "mid"],
  yearsExperience: 2,
  needsSponsorship: true,
  prefersEVerify: true,
  minSalary: 100000,
};

/** A minimal zip (deflate, or stored when `store` is set) holding the given parts. */
export function zip(files: Record<string, string>, store = false): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const body = store ? data : deflateRawSync(data);
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(store ? 0 : 8, 10);
    cd.writeUInt32LE(crc32(data), 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}
