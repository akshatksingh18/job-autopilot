import { test } from "node:test";
import assert from "node:assert/strict";
import { containsTerm, htmlToText, splitList } from "../src/core/text.ts";
import { detectVisa } from "../src/core/visa.ts";
import { inferSeniority, parseSalaryText, annualMid, titleLevels } from "../src/core/enrich.ts";
import { inferMinYears } from "../src/core/years.ts";
import { inferCountry } from "../src/core/places.ts";
import { scoreJob } from "../src/core/score.ts";
import { dedupeKey, matches, rejectReason, withDefaults } from "../src/core/search.ts";
import { NOW, PROFILE, daysAgo, record } from "./helpers.ts";

test("architect, mid-market and fellow are read as the work, not a level", () => {
  assert.equal(inferSeniority("Senior Solutions Architect"), "senior");
  assert.equal(inferSeniority("Associate Solutions Architect", 2), "entry");
  assert.equal(inferSeniority("Principal Architect", 3), "principal");
  assert.equal(inferSeniority("Solutions Architect"), "staff");
  assert.equal(inferSeniority("Solutions Architect", 8), "staff");
  assert.equal(inferSeniority("Solutions Architect", 3), "unknown");
  assert.equal(inferSeniority("Mid-Market Account Executive"), "unknown");
  assert.equal(inferSeniority("Mid-Level Engineer"), "mid");
  assert.equal(inferSeniority("Postdoctoral Research Fellow"), "unknown");
  assert.equal(inferSeniority("Distinguished Fellow"), "principal");
  assert.equal(inferSeniority("Senior Technical Fellow"), "principal");
  assert.equal(inferSeniority("Intern Program Manager"), "unknown");
  assert.equal(inferSeniority("Program Management Intern"), "intern");
});

test("a title that lists several levels is open to each of them", () => {
  assert.deepEqual(titleLevels("Senior/Junior AI Engineer"), ["senior", "entry"]);
  assert.deepEqual(titleLevels("Software Engineers, Platform (I, II, Senior, Staff)"), ["entry", "mid", "senior", "staff"]);
  assert.deepEqual(titleLevels("Sr. and Mid SRE"), ["senior", "mid"]);
  for (const t of ["Staff / Senior Staff Engineer", "Senior Engineer", "Associate Director", "Senior, Mid-Market Sales", "Engineer, AI and ML"]) assert.deepEqual(titleLevels(t), [], t);
  const level = (title: string) => scoreJob(record({ title }), { ...PROFILE, seniority: ["entry"] }, NOW).parts.find((p) => p.key === "seniority")!;
  assert.match(level("Senior/Junior ML Engineer").detail, /hire at several levels/);
  assert.ok(level("Senior/Junior ML Engineer").points > level("Senior/Staff ML Engineer").points);
});

test("htmlToText decodes entity-escaped HTML and keeps structure", () => {
  const t = htmlToText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Python&lt;/li&gt;&lt;li&gt;SQL&lt;/li&gt;&lt;/ul&gt;");
  assert.match(t, /Hello & welcome/);
  assert.match(t, /Python\n.*SQL/s);
  assert.doesNotMatch(t, /</);
});

test("containsTerm respects word boundaries and symbols", () => {
  assert.ok(containsTerm("Experience with C++ and .NET", "c++"));
  assert.ok(containsTerm("Experience with C++ and .NET", ".net"));
  assert.ok(!containsTerm("JavaScript developer", "java"));
  // A long text is first checked for the term's words.
  const long = `${"We build tools for people who ship. ".repeat(20)}JavaScript, Node.js, C++ and machine-learning on Kubernetes.`;
  for (const t of ["c++", "Node.js", "machine learning", "kubernetes", "people"]) assert.ok(containsTerm(long, t), t);
  for (const t of ["java", "c#", "learning machine", "node.ts", " "]) assert.ok(!containsTerm(long, t), t);
  assert.ok(containsTerm("Go developer", "go"));
  assert.ok(!containsTerm("Google", "go"));
  assert.deepEqual(splitList("a, b\nc,, "), ["a", "b", "c"]);
});

test("detectVisa: explicit no sponsorship and OPT exclusions", () => {
  for (const text of [
    "We are unable to offer visa sponsorship for this role.",
    "Candidates must be authorized to work without the need for current or future sponsorship.",
    "This company will not sponsor applicants for work visa status.",
    "Applicants on OPT or CPT are not eligible for this position.",
  ]) {
    assert.equal(detectVisa(text).status, "no_sponsorship", text);
  }
});

test("detectVisa: sponsors, citizenship, clearance and neutral text", () => {
  assert.equal(detectVisa("Visa sponsorship is available for exceptional candidates.").status, "sponsors");
  assert.equal(detectVisa("We sponsor H-1B visas and transfers.").status, "sponsors");
  assert.equal(detectVisa("Must be a U.S. citizen due to ITAR.").status, "citizenship_required");
  assert.equal(detectVisa("An active Secret clearance is required.").status, "clearance_required");
  assert.equal(detectVisa("Our sponsorship team handles event partners.").status, "unknown");
  assert.equal(detectVisa("We do not offer visa sponsorship; US citizen required.").status, "citizenship_required");
  const ev = detectVisa("We participate in E-Verify.");
  assert.equal(ev.everify, true);
  assert.equal(ev.status, "unknown");
});

test("enrichment: seniority, years, country, salary", () => {
  assert.equal(inferSeniority("Senior Software Engineer"), "senior");
  assert.equal(inferSeniority("Software Engineer II"), "mid");
  assert.equal(inferSeniority("New Grad Software Engineer"), "entry");
  assert.equal(inferSeniority("Staff ML Engineer"), "staff");
  assert.equal(inferMinYears("Requires 3+ years of professional experience and 10 years of fun"), 3);
  assert.equal(inferCountry("San Francisco, CA"), "US");
  assert.equal(inferCountry("Toronto, Canada"), "other");
  assert.equal(inferCountry("London, UK"), "other");
  assert.equal(inferCountry("Remote - US"), "US");
  const s = parseSalaryText("The base pay range is $120,000 - $150,000 per year.");
  assert.equal(s?.min, 120000);
  assert.equal(s?.max, 150000);
  const h = parseSalaryText("Pay: $50/hour to $60/hour");
  assert.equal(h?.interval, "hour");
  assert.equal(annualMid(h), 55 * 2080);
});

test("scoreJob explains each part and blocks on no sponsorship", () => {
  const good = record({ descriptionText: "Python, PyTorch and k8s. We sponsor H-1B visas. 2+ years of experience." });
  const s = scoreJob(good, PROFILE, NOW);
  assert.ok(s.total >= 70, `expected a strong match, got ${s.total}`);
  assert.equal(s.blocked, false);
  assert.ok(s.parts.find((p) => p.key === "skills")?.detail.includes("Kubernetes"));

  const blocked = record({ descriptionText: "Python. We will not sponsor visas for this role." });
  const b = scoreJob(blocked, PROFILE, NOW);
  assert.equal(b.blocked, true);
  assert.ok(b.flags.includes("No sponsorship"));

  const avoid = record({ title: "Sales Engineer, Machine Learning" });
  assert.ok(scoreJob(avoid, PROFILE, NOW).total < s.total);
});

test("scoreJob: senior roles and years gap score lower for an early-career profile", () => {
  const mid = scoreJob(record(), PROFILE, NOW);
  const senior = scoreJob(record({ title: "Senior Machine Learning Engineer", descriptionText: "Python. 8+ years of experience." }), PROFILE, NOW);
  assert.ok(senior.total < mid.total);
  assert.ok(senior.flags.some((f) => /8\+ years/.test(f)));
});

test("saved-search matching", () => {
  const j = record({}, { score: { total: 60, parts: [], flags: [], blocked: false } });
  assert.ok(matches(j, withDefaults({ titleKeywords: ["machine learning"] }), NOW));
  assert.equal(rejectReason(j, withDefaults({ exclude: ["engineer"] }), NOW), 'excluded "engineer"');
  assert.equal(rejectReason(j, withDefaults({ remoteOnly: true }), NOW), "not remote");
  assert.equal(rejectReason(j, withDefaults({ minScore: 70 }), NOW), "score");
  const old = record({ postedAt: daysAgo(40) }, { score: { total: 60, parts: [], flags: [], blocked: false } });
  assert.equal(rejectReason(old, withDefaults({ maxAgeDays: 30 }), NOW), "too old");
  const blocked = record({}, { score: { total: 60, parts: [], flags: [], blocked: true } });
  assert.equal(rejectReason(blocked, withDefaults({}), NOW), "work authorisation");
});

test("dedupeKey normalises company suffixes and title abbreviations", () => {
  assert.equal(
    dedupeKey("Acme Robotics, Inc.", "Sr. ML Engineer", "New York, NY", false),
    dedupeKey("acme robotics", "Senior Machine Learning Engineer", "New York, New York", false),
  );
  assert.notEqual(dedupeKey("Acme", "ML Engineer", "Remote", true), dedupeKey("Acme", "Data Engineer", "Remote", true));
});

test("hard mismatches cap the total and say why", () => {
  const staff = scoreJob(record({ title: "Staff Machine Learning Engineer", descriptionText: "Python, PyTorch, k8s." }), PROFILE, NOW);
  assert.ok(staff.total <= 45);
  assert.ok(staff.flags.includes("Well above your level"));
  assert.equal(staff.parts.at(-1)?.key, "cap");
  const abroad = scoreJob(record({ locationText: "London, UK", descriptionText: "Python, PyTorch, k8s." }), PROFILE, NOW);
  const home = scoreJob(record({ locationText: "Austin, TX", descriptionText: "Python, PyTorch, k8s." }), PROFILE, NOW);
  assert.equal(home.total - abroad.total, 1, "the same job, one point behind its copy at home");
  assert.deepEqual([abroad.abroad, home.abroad, abroad.mismatch], [true, undefined, undefined]);
  assert.ok(abroad.flags.includes("Outside your countries"));
  const staffAbroad = scoreJob(record({ title: "Staff Machine Learning Engineer", locationText: "London, UK", descriptionText: "Python, PyTorch, k8s." }), PROFILE, NOW);
  assert.ok(staffAbroad.total <= 45, "what rules a job out at home does abroad too");
  const fine = scoreJob(record({ descriptionText: "Python, PyTorch, k8s." }), PROFILE, NOW);
  assert.ok(!fine.parts.some((p) => p.key === "cap"));
});

test("inferCountry knows more countries, strips accents and keeps US towns that share a foreign name", () => {
  for (const t of ["Doha, Qatar", "Kuwait City, Kuwait", "Middle East; Dubai", "Prague", "Gurugram", "Belgrade, Serbia", "Costa Rica", "São Paulo", "Bogotá"]) {
    assert.equal(inferCountry(t), "other", t);
  }
  for (const t of ["Rome, GA", "Athens, GA", "Lima, OH", "Manchester, NH", "New York; Dubai"]) assert.equal(inferCountry(t), "US", t);
});

test("title credit comes from the words that name the work", () => {
  const p = { ...PROFILE, targetTitles: ["Backend Engineer", "AI Solutions Engineer"], avoidKeywords: [] };
  const title = (t: string) => scoreJob(record({ title: t }), p, NOW).parts.find((x) => x.key === "title")!;
  assert.equal(title("Docs Engineer").points, 0, "sharing only 'engineer' earns nothing");
  assert.equal(title("Backend Engineer").points, 25);
  assert.equal(title("Solutions Architect, AI").points, 20);
  const sales = title("Sales Engineer, AI Solutions");
  assert.equal(sales.points, 5);
  assert.match(sales.detail, /different kind of work \(sales\)/);
  const tasks = scoreJob(record({ title: "Backend Engineer", descriptionText: "Create coding tasks in your own field for a frontier AI research project." }), p, NOW).parts.find((x) => x.key === "title")!;
  assert.equal(tasks.points, 5);
  assert.match(tasks.detail, /^The work is rating.*“Create coding tasks/);
  for (const t of ["Security Engineer, AI Solutions", "AI Front-End Engineer", "AI Solutions, Senior SDET", "Software Engineer in Test, AI Solutions", "AI Support Engineer"]) assert.equal(title(t).points, 5, t);
  assert.equal(title("Security and AI Solutions Engineer").points, 25, "a target named in full still counts in full");
  assert.equal(title("Software Engineers (AI solutions, backend, security, QA)").points, 20, "a list of teams is not one kind of work");
  const wanted = { ...p, targetTitles: [...p.targetTitles, "Sales Engineer"] };
  assert.equal(scoreJob(record({ title: "Sales Engineer, AI Solutions" }), wanted, NOW).parts.find((x) => x.key === "title")!.points, 25);
});

test("titles are compared with abbreviations and spellings written one way", () => {
  const p = { ...PROFILE, targetTitles: ["Machine Learning Engineer", "Software Engineer", "Backend Developer"], avoidKeywords: [] };
  const title = (t: string) => scoreJob(record({ title: t }), p, NOW).parts.find((x) => x.key === "title")!;
  for (const t of ["ML Engineer", "Sr. ML Eng", "SWE, Payments", "SDE II", "Back-End Developer"]) assert.equal(title(t).points, 25, t);
});

test("a shared field alone earns little unless the title is a building role", () => {
  const p = { ...PROFILE, targetTitles: ["AI Engineer"], avoidKeywords: [] };
  const title = (t: string) => scoreJob(record({ title: t }), p, NOW).parts.find((x) => x.key === "title")!;
  const policy = title("AI Policy Analyst");
  assert.equal(policy.points, 10);
  assert.match(policy.detail, /not an engineering or research title/);
  for (const t of ["AI Researcher", "Software Developer, Artificial Intelligence", "AI Solutions Architect"]) assert.equal(title(t).points, 20, t);
});

test("member of technical staff is a job family, not the staff level", () => {
  assert.equal(inferSeniority("Member of Technical Staff"), "unknown");
  assert.equal(inferSeniority("Senior Member of Technical Staff"), "senior");
  assert.equal(inferSeniority("Member of Technical Staff, New Grad"), "entry");
  assert.equal(inferSeniority("Early Career Software Engineer"), "entry");
  assert.equal(inferSeniority("Staff Software Engineer"), "staff");
  const s = scoreJob(record({ title: "Member of Technical Staff" }), PROFILE, NOW);
  assert.equal(s.parts.find((x) => x.key === "title")!.points, 20);
  assert.ok(!s.flags.includes("Well above your level"));
  const points = (title: string) => scoreJob(record({ title }), PROFILE, NOW).parts.find((x) => x.key === "title")!.points;
  assert.equal(points("Member of Technical Staff, Search"), 20);
  assert.equal(points("ML Infra Engineer"), points("ML Infrastructure Engineer"));
  // A role named beside it counts as it would alone.
  for (const role of ["Software Engineer, Privacy", "Design Engineer", "GTM Engineer, Growth", "Machine Learning Engineer"]) assert.equal(points(`Member of Technical Staff (${role})`), points(role), role);
});

test("a years ask well above the profile caps the total", () => {
  const far = scoreJob(record({ descriptionText: "Python, PyTorch, k8s. 5+ years of experience." }), PROFILE, NOW);
  assert.ok(far.total <= 45);
  assert.ok(far.flags.includes("Asks 5+ years, well above yours"));
  const near = scoreJob(record({ descriptionText: "Python, PyTorch, k8s. 4+ years of experience." }), PROFILE, NOW);
  assert.ok(!near.parts.some((x) => x.key === "cap"));
});

test("a long skill list reaches full skill points at half its weight", () => {
  const names = ["Go", "Rust", "Terraform", "Docker", "AWS", "GCP", "Azure", "Kafka", "Spark", "Airflow", "dbt", "Redis"];
  const p = { ...PROFILE, skills: names.map((name) => ({ name })) };
  const skills = (d: string) => scoreJob(record({ descriptionText: d }), p, NOW).parts.find((x) => x.key === "skills")!.points;
  assert.equal(skills("Go, Rust, Terraform, Docker, AWS, GCP."), 35);
  assert.equal(skills("Go, Rust, Terraform."), 18);
  assert.equal(scoreJob(record({ descriptionText: "Python only." }), PROFILE, NOW).parts.find((x) => x.key === "skills")!.points, 18, "short lists keep the plain share");
});
