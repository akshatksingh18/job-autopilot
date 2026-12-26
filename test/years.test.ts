import { test } from "node:test";
import assert from "node:assert/strict";
import { inferMinYears } from "../src/core/years.ts";

const read = (cases: [string, number | undefined][]) => {
  for (const [text, years] of cases) assert.equal(inferMinYears(text), years, text);
};

test("asks that all apply count as the highest", () => {
  read([
    ["- 5+ years of software engineering experience.\n- 1+ years of hands-on Quill Cloud experience.", 5],
    ["5+ years of software engineering experience, including 2+ years of building automation", 5],
    ["- 8+ years of software engineering experience, with at least 3 years of experience in ML.", 8],
    ["- 2+ years of experience managing engineers\n- 6+ years of experience as a backend engineer", 6],
    ["- 1–2+ years of hands-on AWS experience\n- 3+ years of professional experience with Python", 3],
  ]);
});

test("a number in words with its figure, and asks put as a condition", () => {
  read([
    ["Minimum of three (3) years building ML systems", 3],
    ["You'll fit if you have 6+ years in DevOps, SRE or infrastructure", 6],
    ["For your first four (4) years using the plan", undefined],
  ]);
});

test("choices count as the lowest", () => {
  read([
    ["- Bachelor's degree and 5+ years of relevant experience; or\n- Master's degree and 2+ years of relevant experience", 2],
    ["Bachelor's degree with 6 years of experience or Master's degree with 4 years of experience", 4],
    ["- 6 years of professional experience (4 years of experience with a Ph.D.)", 4],
    ["- Mid: 3+ years of relevant experience; Senior: 7+ years of relevant experience", 3],
    ["- 5+ years of experience in data\nor\n- 3+ years of experience in research", 3],
    ["- Master's degree and 2+ years of experience\n- 4+ years of experience with Python", 4],
    ["A related degree, or 8+ years of professional experience building software in lieu of a degree.\n- 3+ years of experience with Python", 3],
  ]);
});

test("less usual wordings count when no plain figure is given", () => {
  read([
    ["- Backend services with Python, typically 5+ years, with ownership of complex features", 5],
    ["Bring senior experience, often around 8+ years of relevant work.", 8],
    ["- Someone with a minimum of 3+ years in a support engineering role", 3],
    ["- 10+ YoE (post-BS/MS) in a product-focused role", 10],
    ["Software Engineer (~3 YOE)", 3],
    ["A customer-facing role, including at least 2 years leading a team", 2],
    ["- 8+ years in software engineering, including at least 3 years managing teams", 8],
    ["You must be at least 18 years of age.", undefined],
    ["- A proven builder. You have 6+ years building web products.", 6],
    ["We're looking for senior engineers (8+ years) who like small teams.", 8],
    ["- Proficiency in Python or Go [3yrs].", 3],
    ["Exp: 3-5yrs", 3],
    ["Looking for 5–8 yrs of web work", 5],
    ["- Experienced in 6+ years of direct sales", 6],
    ["- 4.5+ years of experience in web development", 4],
    // A side wish does not make the figure one.
    ["- At least 5 years of experience building large applications, preferably distributed systems\n- 3+ years of experience with Python", 5],
    ["- 5+ years of experience with AWS (Azure is a plus)\n- 3+ years of experience with Python", 5],
    ["- 5+ years of experience (preferred)\n- 3+ years of experience with Python", 3],
    ["- Ideally 8+ years of experience in sales\n- 3+ years of experience with Python", 3],
    ["- Experience with Go (5+ years of experience preferred)\n- 3+ years of experience with Python", 3],
    ["Minimum 7.5 Year(s) Of Experience Is Required", 7],
    ["- Frontend development experience (ideally 1+year)", 1],
    ["- 5+ years of recruiting work or related experience\n- 1.5+ years of experience leading recruiters", 5],
    ["- 2+ years as a strategist. (Alternatively: 5+ years in a senior role elsewhere).", 2],
    ["Great benefits. A paid sabbatical every 5 years.", undefined],
    ["We are a steady firm. 25 years in business.", undefined],
    ["We ask for a minimum 2-year commitment.", undefined],
  ]);
});

test("wishes count only when nothing is required", () => {
  read([
    ["Requirements\n- 3+ years of experience in software\nPreferred qualifications\n- 6+ years of experience in ML", 3],
    ["- 3+ years of experience in software\n- [Preferred] 5+ years of customer-facing experience", 3],
    ["Preferred qualifications\n- 4+ years of experience in ML", 4],
  ]);
});

test("ranges, written-out numbers and the employer's own years", () => {
  read([
    ["Between 3 and 5 years of experience", 3],
    ["4yrs- 12yrs of software engineering experience", 4],
    ["Minimum of three (3) years of professional experience in data analysis", 3],
    ["(5)+ years of experience in security engineering", 5],
    ["Our team has 15 years of experience in robotics.\n- 2+ years of experience with Python", 2],
    ["We have 12 years of industry experience.", undefined],
    ["We're looking for 5+ years of engineering experience.", 5],
    ["Up to 2 years of experience", 0],
    ["0-2 years of experience", 0],
    ["No figure at all", undefined],
  ]);
});

test("years asked without the word experience beside them", () => {
  read([
    ["- 10+ years selling cloud software to hospitals\n- 3+ years leading a sales team", 10],
    ["- Security foundation: 5+ years in incident response", 5],
    ["- 14+ total years building products", 14],
    ["[7+] years of software engineering experience", 7],
    ["- Substantial experience (typically 7+ years) in risk", 7],
    ["- Experience of 7+ years, with at least 3 years in Kubernetes", 7],
    ["- 15+ years (not including internships) of experience in software", 15],
    ["Python: 3 years (Required)", 3],
    ["- 4 years vesting with a one-year cliff", undefined],
    ["- 401k match after 1 year in the plan", undefined],
  ]);
});
