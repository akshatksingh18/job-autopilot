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
