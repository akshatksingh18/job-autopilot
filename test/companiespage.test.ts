import assert from "node:assert/strict";
import test from "node:test";
import { companiesPage, type CompaniesData } from "../src/web/companies.ts";
import type { PageContext } from "../src/web/layout.ts";

const ctx = { csrf: "x", nav: "companies", refreshing: false, counts: {}, people: false, guide: false, ask: false } as unknown as PageContext;

test("a long company list starts with the first fifty, and says how to see the rest", () => {
  const companies = Array.from({ length: 60 }, (_, i) => ({ company: `Employer ${i + 1}`, open: 1, fresh: 0, best: 50, tracked: 0, sponsor: null, sponsorName: null, filings: null }));
  const data: CompaniesData = {
    companies, needsSponsorship: false, leaders: [], filers: undefined, h1bLoaded: false, knows: () => 0, contactTotal: 0, watchIgnored: 0,
    boards: { found: [], none: new Set(), waiting: 0 },
    watch: Array.from({ length: 7 }, (_, i) => ({ key: `initech ${i}`, company: `Initech ${i}`, applied: 0, saved: 0, matches: 0, topScore: 0, contacts: 5 })) as unknown as CompaniesData["watch"],
  };
  const short = companiesPage(ctx, { ...data, byFresh: true });
  assert.match(short, /Employer 50</);
  assert.doesNotMatch(short, /Employer 51</);
  assert.match(short, /The first 50 of 60\. <a href="\/companies\?all=1&amp;sort=new#hiring-list">Show all<\/a>/);
  assert.match(short, /<summary>2 more<\/summary>/);
  assert.match(companiesPage(ctx, { ...data, all: true }), /Employer 60</);
});
