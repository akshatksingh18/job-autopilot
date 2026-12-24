// What the open jobs that fit the user ask for, from the postings alone: which of their skills are named
// most, which common tools are named that the profile lacks, who is hiring now, and job titles that ask
// for the same skills under another name. Computed on each view of Progress; nothing stored, no Claude.

import { reaches } from "./fitwords.ts";
import { companyKey, titleKey } from "./search.ts";
import { containsTerm, expandTitle, normalizeText } from "./text.ts";
import type { JobRecord, Profile } from "./types.ts";

export const MARKET_FIT = 50;
/** Days a posting counts as new for who is hiring now. */
export const HIRING_DAYS = 14;
/** Employers that must use a title before it is offered. */
export const TITLE_COMPANIES = 3;

export interface Named {
  name: string;
  companies: number;
}

export interface TitleIdea {
  title: string;
  jobs: number;
  companies: number;
  /** The best score among them today, when the title still counts for little. */
  best: number;
  examples: { id: number; title: string; company: string }[];
}

export interface Market {
  companies: number;
  roles: number;
  /** The user's skills, most named first. */
  yours: Named[];
  /** Common tools postings name that the profile does not. */
  others: Named[];
  hiring: { company: string; fresh: number; open: number; bestId: number; best: number }[];
}

/** Tools with names that mean one thing in a posting, written as postings write them. */
const TOOLS = [
  "SQL", "NoSQL", "Java", "JavaScript", "TypeScript", "Python", "Scala", "Kotlin", "Swift", "Ruby", "PHP", "Rust", "C++", "C#", ".NET", "Golang", "MATLAB", "Bash", "PowerShell",
  "React", "Next.js", "Vue", "Angular", "Node.js", "Django", "Flask", "FastAPI", "Spring Boot", "GraphQL", "gRPC", "Tailwind",
  "AWS", "Azure", "GCP", "Google Cloud", "Kubernetes", "Docker", "Terraform", "Ansible", "Helm", "Linux", "Jenkins", "GitHub Actions", "GitLab", "ArgoCD", "Prometheus", "Grafana", "Datadog", "OpenTelemetry", "Splunk",
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "DynamoDB", "Cassandra", "Elasticsearch", "Snowflake", "BigQuery", "Redshift", "Databricks", "ClickHouse", "Pinecone", "Neo4j",
  "Kafka", "Spark", "Airflow", "dbt", "Flink", "Hadoop", "Tableau", "Power BI", "Looker", "Excel",
  "PyTorch", "TensorFlow", "JAX", "scikit-learn", "Pandas", "NumPy", "MLflow", "Kubeflow", "SageMaker", "Vertex AI", "Hugging Face", "LangChain", "LangGraph", "LlamaIndex", "vLLM", "SGLang", "TensorRT", "CUDA", "Triton", "Ray Serve", "DeepSpeed", "Slurm", "OpenCV", "Playwright", "Selenium",
  "Salesforce", "HubSpot", "SAP", "ServiceNow", "Workday", "Jira", "Figma", "Photoshop", "AutoCAD", "SolidWorks", "QuickBooks", "NetSuite", "Google Analytics",
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TOOL = new RegExp(`(?<![A-Za-z0-9])(?:${[...TOOLS].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![A-Za-z0-9+#])`, "g");
/** "Go" the language stands in a list; "go to market" does not. */
const GO = /(?:[,/(]\s?|\b(?:or|and|in) )Go(?=\s*[,/);]|\s+(?:or|and)\b)/;

/** `containsTerm` with the text's own words looked up first: most terms are settled without a search. */
function says(lower: string, words: Set<string>, term: string): boolean {
  const first = /[a-z0-9]+/.exec(term)?.[0];
  if (first === undefined || !words.has(first)) return false;
  return first === term || containsTerm(lower, term);
}

/** The same role posted in several cities or on two sites counts once. */
function roles<J extends JobRecord>(jobs: readonly J[]): J[] {
  const seen = new Set<string>();
  return jobs.filter((j) => {
    const key = `${companyKey(j.company)}|${titleKey(j.title)}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

const ranked = (by: Map<string, Set<string>>, least: number, most: number): Named[] =>
  [...by]
    .map(([name, c]) => ({ name, companies: c.size }))
    .filter((n) => n.companies >= least)
    .sort((a, b) => b.companies - a.companies || a.name.localeCompare(b.name))
    .slice(0, most);

export function market(jobs: readonly JobRecord[], profile: Pick<Profile, "skills">, now = Date.now()): Market {
  const fitting = roles(jobs.filter((j) => reaches(j, MARKET_FIT) && j.stage !== "dismissed"));
  const yours = new Map<string, Set<string>>();
  const others = new Map<string, Set<string>>();
  const known = profile.skills.flatMap((s) => [s.name, ...(s.aliases ?? [])]);
  const has = new Map<string, boolean>();
  const add = (to: Map<string, Set<string>>, name: string, company: string) => void (to.get(name) ?? to.set(name, new Set()).get(name)!).add(company);
  const hiring = new Map<string, Market["hiring"][number]>();
  const skills = profile.skills.map((s) => ({ name: s.name, terms: [s.name, ...(s.aliases ?? [])].map((t) => t.toLowerCase().trim()).filter(Boolean) }));
  for (const j of fitting) {
    const company = companyKey(j.company);
    const text = `${j.title}\n${j.description}`;
    const lower = text.toLowerCase();
    const words = new Set(lower.match(/[a-z0-9]+/g));
    for (const s of skills) if (s.terms.some((t) => says(lower, words, t))) add(yours, s.name, company);
    const named = new Set(text.match(TOOL) ?? []);
    if (named.delete("Golang") || GO.test(text)) named.add("Go");
    for (const n of named) {
      if (!has.has(n)) has.set(n, known.some((k) => containsTerm(k, n)));
      if (!has.get(n)) add(others, n, company);
    }
    const h = hiring.get(company) ?? { company: j.company, fresh: 0, open: 0, bestId: j.id, best: -1 };
    h.open++;
    if (j.postedAt && now - Date.parse(j.postedAt) <= HIRING_DAYS * 86_400_000) h.fresh++;
    if ((j.score?.total ?? 0) > h.best) Object.assign(h, { best: j.score!.total, bestId: j.id });
    hiring.set(company, h);
  }
  return {
    companies: hiring.size,
    roles: fitting.length,
    yours: ranked(yours, 1, 10),
    others: ranked(others, 3, 10),
    hiring: [...hiring.values()].filter((h) => h.fresh > 1).sort((a, b) => b.fresh - a.fresh || b.best - a.best).slice(0, 6),
  };
}

/** Words for the level or the kind of post, which say nothing about the work. */
const LEVEL = /\b(?:senior|sr|staff|principal|lead|junior|jr|entry|mid|level|associate|intern(?:ship)?|graduate|new grad|distinguished|founding|contract|remote|hybrid|i{1,3}|iv|v|[1-5])\b\.?/gi;
/** Jobs of running people or a product: a different line of work unless the user asked for one. */
const LEADS = /\b(?:manager|management|director|head|vp|president|chief|officer|owner)\b/i;

/** The work a title names, without the team, the level or the place: "Senior Data Engineer, Ads" is "Data Engineer". */
export function workTitle(title: string): string {
  return title
    .split(/[,(|/:;–—]|\s-\s|\s(?:at|for|in)\s/i)[0]!
    .replace(LEVEL, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s-]+|[\s-]+$/g, "");
}

/** Titles the user does not look for whose jobs ask for the user's skills. */
export function titleIdeas(jobs: readonly JobRecord[], profile: Pick<Profile, "targetTitles">, ignored: readonly string[] = []): TitleIdea[] {
  const targets = profile.targetTitles.map(expandTitle);
  if (!targets.length) return [];
  const leads = targets.some((t) => LEADS.test(t));
  const skip = new Set(ignored.map(expandTitle));
  const found = new Map<string, { names: Map<string, number>; jobs: JobRecord[] }>();
  const share = (j: JobRecord, key: string) => {
    const p = j.score?.parts.find((x) => x.key === key);
    return p && p.max > 0 ? p.points / p.max : undefined;
  };
  const open = jobs.filter((j) => j.score && !j.score.blocked && !j.score.abroad && !j.stage && (share(j, "title") ?? 1) <= 0.5 && (share(j, "skills") ?? 0) >= 0.7);
  for (const j of roles(open)) {
    const name = workTitle(j.title);
    const key = expandTitle(name);
    if (normalizeText(name).split(" ").length < 2 || skip.has(key) || (!leads && LEADS.test(name)) || targets.some((t) => containsTerm(key, t))) continue;
    const e = found.get(key) ?? { names: new Map<string, number>(), jobs: [] as JobRecord[] };
    e.names.set(name, (e.names.get(name) ?? 0) + 1);
    e.jobs.push(j);
    found.set(key, e);
  }
  return [...found.values()]
    .map((e) => {
      const best = [...e.jobs].sort((a, b) => b.score!.total - a.score!.total);
      return {
        title: [...e.names].sort((a, b) => b[1] - a[1])[0]![0],
        jobs: e.jobs.length,
        companies: new Set(e.jobs.map((j) => companyKey(j.company))).size,
        best: best[0]!.score!.total,
        examples: best.filter((j, i) => best.findIndex((o) => companyKey(o.company) === companyKey(j.company)) === i).slice(0, 2).map((j) => ({ id: j.id, title: j.title, company: j.company })),
      };
    })
    .filter((t) => t.companies >= TITLE_COMPANIES)
    .sort((a, b) => b.companies - a.companies || b.best - a.best)
    .slice(0, 6);
}
