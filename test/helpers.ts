// Synthetic test data only; no real people or private profiles.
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
