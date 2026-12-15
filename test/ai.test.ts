import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeArgs, DEFAULT_AI, parseCliResult, subscriptionEnv } from "../src/ai/claude.ts";
import { checkClaim, numbersIn, quoteFound, unsupportedNumbers } from "../src/ai/evidence.ts";
import { scoreJob } from "../src/core/score.ts";
import { nextInterview, prepPrompt, readPrep, readThanks, thanksPrompt } from "../src/ai/kit.ts";
import { coverage, requirementRead, isSensitiveQuestion, kitInputHash, readAnswers, readBullets, readCover, readRequirements, runKit, splitQuestions } from "../src/ai/kit.ts";
import { PROFILE, record } from "./helpers.ts";

const RESUME = `Acme Corp, ML Engineer (2022-2025)
• Built a ranking model in PyTorch that raised click-through by 12%.
• Led a team of 4 engineers migrating batch jobs to Kubernetes.`;

test("the child process cannot fall back to API-key billing", () => {
  const env = subscriptionEnv({ PATH: "x", ANTHROPIC_API_KEY: "k", anthropic_auth_token: "t", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_USE_BEDROCK: "1", HOME: "h" });
  assert.deepEqual(Object.keys(env).sort(), ["HOME", "PATH"]);
  const args = claudeArgs(DEFAULT_AI, { system: "s", prompt: "p", schema: { type: "object" } });
  assert.ok(!args.includes("--bare"), "--bare reads only API keys");
  assert.equal(args[args.indexOf("--tools") + 1], "");
  for (const f of ["-p", "--no-session-persistence", "--strict-mcp-config", "--disable-slash-commands"]) assert.ok(args.includes(f), f);
  assert.ok(!args.includes("p"), "the prompt goes through stdin, not argv");
});

test("CLI results: structured output, JSON text and reported errors", () => {
  assert.deepEqual(parseCliResult(JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { ok: true } })), { ok: true });
  assert.deepEqual(parseCliResult(JSON.stringify({ subtype: "success", result: '{"a":1}' })), { a: 1 });
  assert.throws(() => parseCliResult(JSON.stringify({ subtype: "success", is_error: true, result: "Claude AI usage limit reached" })), /usage limit/);
  assert.throws(() => parseCliResult("not json"), /unexpected/);
});

test("evidence matching tolerates typography but not invention", () => {
  assert.ok(quoteFound(RESUME, "built a ranking model in PyTorch that raised click-through by 12%"));
  assert.ok(quoteFound("He said “ship it” — fast.", 'said "ship it" - fast'));
  assert.ok(!quoteFound(RESUME, "Built a ranking model in TensorFlow"));
  assert.ok(!quoteFound(RESUME, "PyTorch"), "quotes under 8 characters do not count");
  assert.deepEqual(numbersIn("Saved $1,200 and 40% in 3.5 months, 2x faster"), ["1200", "40%", "3.5", "2x"]);
  assert.deepEqual(unsupportedNumbers("raised CTR by 15%", ["raised click-through by 12%"]), ["15%"]);
  const ok = checkClaim(RESUME, "resume", { text: "Raised click-through 12% with a PyTorch ranking model", evidence: "Built a ranking model in PyTorch that raised click-through by 12%." });
  assert.equal(ok.ok, true);
  const bad = checkClaim(RESUME, "resume", { text: "Led 10 engineers", evidence: "Led a team of 4 engineers" });
  assert.deepEqual(bad.problems, ["number 10 not in the quote"]);
});

test("drafts are re-checked locally", () => {
  const b = readBullets({ bullets: [{ text: "Led 4 engineers onto Kubernetes", evidence: "Led a team of 4 engineers migrating batch jobs to Kubernetes", requirement: "Kubernetes" }, { text: "Won a Turing award", evidence: "Won a Turing award", requirement: null }], gaps: ["Go"] }, RESUME);
  assert.deepEqual(b.bullets.map((x) => x.ok), [true, false]);
  assert.deepEqual(b.gaps, ["Go"]);
  const job = record({ descriptionText: "Join our 50-person team." });
  const c = readCover({ paragraphs: ["I raised click-through by 12% at Acme.", "Your 50-person team and my 99 patents."], claims: [{ claim: "raised click-through by 12%", evidence: "raised click-through by 12%" }] }, job, RESUME, []);
  assert.equal(c.claims[0]!.ok, true);
  assert.match(c.problems[0] ?? "", /99/);
  const a = readAnswers(
    { answers: [{ question: "q", answer: "Yes, I can relocate.", basis: "answer bank", evidence: "Happy to relocate anywhere" }, { question: "q", answer: "Male", basis: "resume", evidence: "x" }] },
    ["Can you relocate?", "What is your gender?", "Unanswered?"],
    RESUME,
    [{ id: 1, question: "Relocation", answer: "Happy to relocate anywhere in the US." }],
  );
  assert.deepEqual(a.answers.map((x) => [x.basis, x.ok]), [["answer bank", true], ["needs your input", false], ["needs your input", false]]);
  assert.equal(a.answers[1]!.answer, "");
  assert.ok(isSensitiveQuestion("Desired salary range?") && isSensitiveQuestion("Are you a protected veteran?") && !isSensitiveQuestion("Why Acme?"));
});

test("requirements, coverage, question splitting and input hashes", () => {
  const r = readRequirements({ mustHave: ["Python", " ", "5+ years of Rust"], niceToHave: ["Kubernetes"], minYears: 99, sponsorship: "maybe", summary: " x " });
  assert.equal(r.minYears, null);
  assert.equal(r.sponsorship, "unclear");
  assert.deepEqual(r.mustHave, ["Python", "5+ years of Rust"]);
  const cov = coverage(r, PROFILE, RESUME);
  assert.deepEqual(cov.map((c) => [c.item, c.covered]), [["Python", true], ["5+ years of Rust", false], ["Kubernetes", true]]);
  assert.deepEqual(splitQuestions("1. Why us?\n\n- Notice period?\nok\n2) Start date?"), ["Why us?", "Notice period?", "Start date?"]);
  const job = record();
  const k = { model: "sonnet", resume: RESUME, bank: [] };
  assert.equal(kitInputHash("requirements", job, k), kitInputHash("requirements", job, { ...k, resume: "other" }), "requirements ignore the resume");
  assert.notEqual(kitInputHash("bullets", job, k), kitInputHash("bullets", job, { ...k, resume: "other" }));
});

test("a requirement read drives the skills part and its caps", () => {
  const job = record({ descriptionText: "Python, PyTorch, Kubernetes, Rust, Go." });
  const plain = scoreJob(job, PROFILE, Date.now());
  const phrasesOnly = readRequirements({ mustHave: ["Python"], niceToHave: [], sponsorship: "unclear" });
  assert.equal(requirementRead(phrasesOnly, PROFILE, RESUME), undefined, "older reads without skill lists do not change the score");
  const r = readRequirements({ mustHave: ["x"], mustSkills: ["Python", "Rust", "Go", "Kubernetes"], niceSkills: ["Ray"], sponsorship: "not offered", clearance: true });
  const read = requirementRead(r, PROFILE, RESUME)!;
  assert.deepEqual(read.must.map((m) => m.covered), [true, false, false, true]);
  const s = scoreJob(job, PROFILE, Date.now(), undefined, read);
  const skills = s.parts.find((p) => p.key === "skills")!;
  assert.equal(skills.points, Math.round(0.75 * 0.5 * 35));
  assert.match(skills.detail, /Claude read: 2\/4 must-have skills, 0\/1 nice-to-have; missing Rust, Go/);
  assert.ok(s.flags.includes("Clearance required (Claude read)"));
  assert.ok(s.total <= 40 && plain.total > 40, "a read saying no sponsorship caps a silent posting for someone who needs it");
  const covered = requirementRead({ ...r, mustSkills: ["python", "k8s"], niceSkills: [] }, PROFILE, "")!;
  assert.ok(covered.must.every((m) => m.covered), "aliases and case still match");
});

test("drafting needs a resume", async () => {
  const run = async () => ({});
  await assert.rejects(runKit("bullets", record(), { run, model: "sonnet", profile: PROFILE, resume: " ", bank: [] }), /master resume/);
  const r = await runKit("requirements", record(), { run, model: "sonnet", profile: PROFILE, resume: "", bank: [] });
  assert.equal(r.kind, "requirements");
});

test("prep briefs and thank-you notes are re-checked locally", () => {
  const job = { ...record(), description: "You will own model serving and mentor engineers." };
  const iv = { id: 3, jobId: job.id, at: "2026-01-06T10:00", minutes: 60, kind: "technical" as const, withWhom: "Sam Example", location: "", notes: "Discussed ranking", outcome: null };
  assert.match(prepPrompt(job, undefined, RESUME, iv), /The next round is a technical interview of 60 minutes\./);
  assert.match(prepPrompt(job, undefined, RESUME, undefined), /No round is scheduled yet/);
  const p = readPrep(
    {
      focus: ["serving", 7],
      questions: [{ question: "How do you serve models?", kind: "technical", basis: "own model serving" }, { question: "Q2", kind: "weird", basis: "invented text here" }],
      stories: [
        { requirement: "ranking", point: "Built a ranking model that raised click-through by 12%", evidence: "raised click-through by 12%" },
        { requirement: "leadership", point: "Led 9 engineers", evidence: "Led a team of 4 engineers" },
      ],
      gaps: [{ requirement: "Go", approach: "Be direct." }, { requirement: "", approach: "x" }],
      askThem: ["What is on-call like?"],
    },
    job,
    RESUME,
    iv,
  );
  assert.equal(p.round, "Technical");
  assert.deepEqual(p.focus, ["serving"]);
  assert.deepEqual(p.questions.map((q) => [q.kind, q.grounded]), [["technical", true], ["role", false]]);
  assert.deepEqual(p.stories.map((s) => s.ok), [true, false]);
  assert.equal(p.gaps.length, 1);
  assert.ok(thanksPrompt(job, RESUME, iv).includes("Discussed ranking"));
  const t = readThanks({ subject: "Thanks", paragraphs: ["Thank you.", "I raised click-through by 30%."], claims: [{ claim: "raised click-through", evidence: "raised click-through by 12%" }] }, job, RESUME, iv);
  assert.equal(t.interviewId, 3);
  assert.equal(t.text, "Thank you.\n\nI raised click-through by 30%.");
  assert.match(t.problems[0] ?? "", /uses 30%/);
  assert.deepEqual(nextInterview([{ ...iv, at: "2026-01-01T09:00" }, { ...iv, id: 4, at: "2026-01-09T09:00", outcome: "cancelled" as const }, { ...iv, id: 5, at: "2026-01-08T09:00" }], "2026-01-05T00:00")?.id, 5);
});
