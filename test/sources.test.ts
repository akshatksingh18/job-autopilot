import { test, after } from "node:test";
import assert from "node:assert/strict";
import { jobRefFromUrl } from "../src/core/apply.ts";
import { parseAshby, parseGreenhouse, parseLever, parsePersonio, fetchBoard, slugCandidates } from "../src/sources/ats.ts";
import { fetchFeed, isGig, parseArbeitnow, parseHimalayas, parseHnHeader, parseHnThread, parseJobfound, parseMoAIJobs, parseRemotive, parseWeWorkRemotely } from "../src/sources/feeds.ts";
import { fetchJson, HttpError, setFetcher, mapLimit } from "../src/sources/http.ts";

after(() => setFetcher(null));

test("parseGreenhouse reads escaped content, offices and dates", () => {
  const jobs = parseGreenhouse(
    {
      jobs: [
        {
          id: 101,
          title: " Data Scientist ",
          absolute_url: "https://boards.greenhouse.io/acme/jobs/101",
          location: { name: "Remote - US" },
          departments: [{ name: "Data" }],
          content: "&lt;p&gt;Use &lt;b&gt;SQL&lt;/b&gt;&lt;/p&gt;",
          first_published: "2026-06-01T10:00:00-04:00",
          company_name: "Acme",
        },
      ],
    },
    { ats: "greenhouse", token: "acme" },
  );
  assert.equal(jobs.length, 1);
  const j = jobs[0]!;
  assert.equal(j.title, "Data Scientist");
  assert.equal(j.externalId, "101");
  assert.equal(j.company, "Acme");
  assert.equal(j.department, "Data");
  assert.equal(j.descriptionText, "Use SQL");
  assert.equal(j.postedAt, "2026-06-01T14:00:00.000Z");
});

test("parseLever reads lists, salary range and workplace", () => {
  const [j] = parseLever(
    [
      {
        id: "abc",
        text: "Backend Engineer",
        hostedUrl: "https://jobs.lever.co/acme/abc",
        applyUrl: "https://jobs.lever.co/acme/abc/apply",
        categories: { location: "Austin, TX", team: "Platform", commitment: "Full-time", allLocations: ["Austin, TX"] },
        descriptionPlain: "Build APIs.",
        lists: [{ text: "Requirements", content: "<li>Go</li><li>Postgres</li>" }],
        workplaceType: "hybrid",
        createdAt: 1767225600000,
        salaryRange: { min: 140000, max: 170000, currency: "USD", interval: "per-year-salary" },
      },
    ],
    { ats: "lever", token: "acme", company: "Acme Co" },
  );
  assert.ok(j);
  assert.equal(j.company, "Acme Co");
  assert.equal(j.workplace, "hybrid");
  assert.match(j.descriptionText, /Requirements\n- Go\n- Postgres/);
  assert.deepEqual(j.salary, { min: 140000, max: 170000, currency: "USD", interval: "year", origin: "structured" });
  const pay = (min: number, max: number) => parseLever([{ id: "x", text: "Engineer", salaryRange: { min, max, currency: "USD", interval: "per-year-salary" } }], { ats: "lever", token: "acme", company: "Acme Co" })[0]?.salary;
  assert.equal(pay(0, 0), undefined, "pay left empty");
  assert.deepEqual([pay(140, 150)?.min, pay(140, 150)?.max], [140_000, 150_000], "pay in thousands");
});

test("parseAshby skips unlisted jobs and reads compensation", () => {
  const jobs = parseAshby(
    {
      jobs: [
        {
          id: "u1",
          title: "ML Engineer",
          jobUrl: "https://jobs.ashbyhq.com/acme/u1",
          location: "Remote",
          isRemote: true,
          descriptionPlain: "Train models.",
          publishedAt: "2026-06-10T00:00:00Z",
          compensation: { summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "USD", minValue: 150000, maxValue: 200000 }] },
        },
        { id: "u2", title: "Hidden", jobUrl: "https://x", isListed: false },
      ],
    },
    { ats: "ashby", token: "acme" },
  );
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]?.workplace, "remote");
  assert.equal(jobs[0]?.salary?.max, 200000);
});

test("a US opening on Ashby shows its US pay when the summary is in another currency", () => {
  const part = (currencyCode: string, minValue: number, maxValue: number) => ({ compensationType: "Salary", interval: "1 YEAR", currencyCode, minValue, maxValue });
  const compensation = {
    summaryComponents: [part("CAD", 250000, 535000)],
    compensationTiers: [{ components: [part("CAD", 250000, 535000)] }, { components: [{ compensationType: "EquityPercentage" }, part("USD", 205000, 380000)] }, { components: [part("USD", 175000, 325000)] }],
  };
  const pay = (location: string, c: unknown = compensation) => parseAshby({ jobs: [{ id: "u1", title: "ML Engineer", jobUrl: "https://x", location, compensation: c }] }, { ats: "ashby", token: "globex" })[0]?.salary;
  assert.deepEqual(pay("New York"), { min: 175000, max: 380000, currency: "USD", interval: "year", origin: "structured" });
  assert.equal(pay("Toronto, Canada")?.currency, "CAD");
  assert.equal(pay("New York", { summaryComponents: [part("CAD", 1e5, 2e5)] })?.currency, "CAD", "nothing in US dollars to take");
  assert.equal(pay("New York", { summaryComponents: [part("USD", 0, 298000)] })?.min, undefined);
});

test("feed parsers: Remotive, Arbeitnow and HN", () => {
  const [r] = parseRemotive({ jobs: [{ id: 7, title: "Dev", company_name: "Co", url: "https://remotive.com/x", candidate_required_location: "USA", salary: "$100k", description: "<p>Hi</p>", publication_date: "2026-06-12T08:00:00" }] });
  assert.equal(r?.workplace, "remote");
  assert.equal(r?.postedAt, "2026-06-12T08:00:00.000Z");
  assert.match(r?.descriptionText ?? "", /^Salary: \$100k/);

  const [a] = parseArbeitnow({ data: [{ slug: "s1", title: "Engineer", company_name: "GmbH", url: "https://arbeitnow.com/s1", location: "Berlin", remote: false, created_at: 1767225600, description: "x" }] });
  assert.equal(a?.externalId, "s1");
  assert.equal(a?.postedAt, new Date(1767225600 * 1000).toISOString());

  assert.deepEqual(parseHnHeader("Acme (YC W24) | Senior Backend Engineer | Remote (US) | $150k"), {
    company: "Acme",
    title: "Senior Backend Engineer",
    location: "Remote (US)",
  });
  const hn = parseHnThread({
    children: [
      { id: 1, text: "Acme | ML Engineer | NYC, onsite<p>We use PyTorch.", created_at: "2026-06-02T00:00:00.000Z" },
      { id: 2, text: "Is anyone hiring juniors?" },
      { id: 3, text: "" },
    ],
  });
  assert.equal(hn.length, 1);
  assert.equal(hn[0]?.title, "ML Engineer");
  assert.equal(hn[0]?.url, "https://news.ycombinator.com/item?id=1");
});

test("RSS and Atom feeds: We Work Remotely, MoAIJobs and Jobfound", async () => {
  const wwr = parseWeWorkRemotely(`<rss><channel><item><title>Acme &amp; Co: ML Engineer: Platform</title><region>Europe Only</region><country>🇩🇪 Germany, 🇫🇷 France, and 🇳🇱 Netherlands</country><type>Full-Time</type><description>&lt;p&gt;Ship &amp;amp; run models&lt;/p&gt;</description><pubDate>Tue, 09 Jun 2026 10:00:00 +0000</pubDate><guid>g1</guid><link>https://weworkremotely.com/remote-jobs/x?utm_source=rss&amp;utm_medium=feed</link></item><item><title>No company here</title><link>https://weworkremotely.com/y</link></item></channel></rss>`);
  assert.equal(wwr.length, 1);
  assert.deepEqual([wwr[0]!.company, wwr[0]!.title, wwr[0]!.locationText], ["Acme & Co", "ML Engineer: Platform", "Remote (Germany; France; Netherlands)"]);
  assert.equal(wwr[0]!.url, "https://weworkremotely.com/remote-jobs/x?utm_source=rss&utm_medium=feed");
  assert.equal(wwr[0]!.descriptionText, "Ship & run models");
  assert.equal(wwr[0]!.postedAt, "2026-06-09T10:00:00.000Z");

  const [moai] = parseMoAIJobs(`<item><title><![CDATA[Engineer at Scale at Acme]]></title><description><![CDATA[<p>Hi</p>]]></description><link>https://www.moaijobs.com/job/a</link><guid isPermaLink="false">m1</guid><pubDate>Mon, 08 Jun 2026 23:53:13 GMT</pubDate><job:location>Berlin</job:location><job:company>Acme</job:company></item>`);
  assert.deepEqual([moai!.title, moai!.company, moai!.locationText, moai!.externalId], ["Engineer at Scale", "Acme", "Berlin", "m1"]);

  const [jf] = parseJobfound(`<entry><id>urn:1</id><title type="text">ML Engineer</title><link href="https://jobfound.org/job/1" rel="alternate" type="text/html"/><link href="https://acme.example/apply?a=1&amp;b=2" rel="related" title="Apply"/><published>2026-06-09T17:23:25.079Z</published><author><name>Acme</name></author><content type="html"><![CDATA[<p>Build it</p>]]></content><category term="location:India" label="Location: India"/><category term="Full-time" label="Job Type: Full-time"/><category term="salary" label="Salary: 18-25 LPA"/></entry>`);
  assert.deepEqual([jf!.company, jf!.url, jf!.applyUrl, jf!.locationText, jf!.employmentType], ["Acme", "https://jobfound.org/job/1", "https://acme.example/apply?a=1&b=2", "India", "Full-time"]);
  assert.equal(jf!.descriptionText, "Salary: 18-25 LPA\n\nBuild it");

  // A broken feed is an error, so a complete listing never closes every job.
  setFetcher(async () => new Response("<rss></rss>"));
  await assert.rejects(fetchFeed("moaijobs", { enabled: true }), /no jobs/);
  setFetcher(null);

  const gig = (title: string, company = "Initech", descriptionText = "") => isGig({ title, company, descriptionText });
  assert.ok(gig("Software Engineer (AI Training)"));
  assert.ok(gig("Software Engineer, Physics (AI Task Creation)"));
  assert.ok(gig("Machine Learning Engineer", "Alignerr"));
  assert.ok(gig("Virtual Data Entry Assistant") && gig("Home Based Typist"));
  assert.ok(gig("Backend Engineer", "Initech", "- Evaluate AI-generated responses, documents, and artifacts for accuracy."));
  assert.ok(!gig("ML Training Infrastructure Engineer") && !gig("Engineer, AI Training Infrastructure") && !gig("Field Engineer - AI Training and HPC") && !gig("Data Engineer"));
  assert.ok(!gig("AI Engineer", "Initech", "You evaluate AI-generated outputs against test cases and review AI-generated code."));
});

test("Himalayas: one request per search, expired jobs dropped, places kept", async () => {
  const job = { title: "AI Engineer", companyName: "Acme", locationRestrictions: ["India", "Poland"], minSalary: 50000, maxSalary: 70000, currency: "EUR", salaryPeriod: "annual", description: "<p>Hi</p>", pubDate: 1781000000, expiryDate: 32503680000, applicationLink: "https://himalayas.app/a?utm_source=api", guid: "https://himalayas.app/a" };
  const [h, anywhere] = parseHimalayas({ jobs: [job, { ...job, guid: "b", locationRestrictions: [] }, { ...job, guid: "c", expiryDate: 1 }] });
  assert.deepEqual([h!.locationText, h!.url, h!.salary?.max, anywhere!.locationText], ["Remote (India; Poland)", "https://himalayas.app/a?utm_source=api", 70000, "Remote (Anywhere in the world)"]);
  const urls: string[] = [];
  setFetcher(async (url) => (urls.push(url), Response.json({ jobs: [job] })));
  const r = await fetchFeed("himalayas", { enabled: true, search: "ml engineer, mlops", seniority: "Entry-level" });
  setFetcher(null);
  assert.equal(urls.length, 2);
  assert.match(urls[1]!, /q=mlops&sort=recent&ai_training=hide&seniority=Entry-level$/);
  assert.deepEqual([r.jobs.length, r.complete, r.expireDays], [1, false, 30]);
});

test("fetchBoard uses the injected fetcher and retries 429", async () => {
  let calls = 0;
  setFetcher(async (url) => {
    calls++;
    assert.match(url, /boards-api\.greenhouse\.io\/v1\/boards\/acme\/jobs\?content=true/);
    if (calls === 1) return new Response("slow down", { status: 429, headers: { "retry-after": "0" } });
    return Response.json({ jobs: [{ id: 1, title: "SWE", absolute_url: "https://x/1", location: { name: "Remote" }, content: "" }] });
  });
  const res = await fetchBoard({ ats: "greenhouse", token: "acme" });
  assert.equal(calls, 2);
  assert.equal(res.complete, true);
  assert.equal(res.listingKey, "greenhouse:acme");
  assert.equal(res.jobs.length, 1);
});

test("fetchJson raises HttpError on 404 without retrying", async () => {
  let calls = 0;
  setFetcher(async () => {
    calls++;
    return new Response("nope", { status: 404 });
  });
  await assert.rejects(fetchJson("https://example.com/x"), (e: unknown) => e instanceof HttpError && e.status === 404);
  assert.equal(calls, 1);
});

test("slugCandidates and mapLimit", async () => {
  assert.deepEqual(slugCandidates("Scale AI, Inc."), ["scaleai", "scale-ai", "scale"]);
  let active = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5], 2, async (x) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return x * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10]);
  assert.ok(peak <= 2);
});

const PERSONIO = `<?xml version="1.0" encoding="UTF-8"?><workzag-jobs>
<position><id>11</id><subcompany>Globex GmbH</subcompany><office>Berlin</office><additionalOffices><office>Munich</office></additionalOffices><department>Data</department>
<name>ML Engineer &amp; Researcher</name><jobDescriptions><jobDescription><name> Your tasks </name><value><![CDATA[<ul><li>Train models</li></ul>]]></value></jobDescription></jobDescriptions>
<employmentType>permanent</employmentType><seniority>entry-level</seniority><schedule>full-time</schedule><createdAt>2026-06-01T08:00:00+00:00</createdAt></position>
<position><id>12</id><office>Berlin</office><name>Working Student</name><jobDescriptions></jobDescriptions><employmentType>working_student</employmentType></position>
</workzag-jobs>`;

test("Personio: positions, every office, own title and link; no positions is an empty list", async () => {
  const [a, b] = parsePersonio(PERSONIO, { ats: "personio", token: "globex" });
  assert.deepEqual([a!.externalId, a!.title, a!.company, a!.locationText, a!.url], ["11", "ML Engineer & Researcher", "Globex GmbH", "Berlin; Munich", "https://globex.jobs.personio.de/job/11"]);
  assert.match(a!.descriptionText, /^Your tasks\n[\s\S]*Train models/);
  assert.deepEqual([a!.employmentType, b!.title, b!.employmentType], ["permanent, full-time", "Working Student", "working student"]);
  assert.deepEqual(parsePersonio("<workzag-jobs></workzag-jobs>", { ats: "personio", token: "globex" }), []);
  assert.throws(() => parsePersonio("<!doctype html><title>Jobs</title>", { ats: "personio", token: "globex" }), /not a Personio/);
  const asked: string[] = [];
  setFetcher(async (url) => (asked.push(url), new Response(PERSONIO, { headers: { "content-type": "text/xml" } })));
  const r = await fetchBoard({ ats: "personio", token: "globex" });
  setFetcher(null);
  assert.deepEqual([asked, r.complete, r.listingKey, r.jobs.length], [["https://globex.jobs.personio.de/xml?language=en"], true, "personio:globex", 2]);
  assert.deepEqual(jobRefFromUrl("https://globex.jobs.personio.com/job/11?language=en"), { source: "personio", externalId: "11" });
});
