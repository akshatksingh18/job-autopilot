// How many postings name each country, and how working there usually goes.

import { countriesOf, UNITED_STATES } from "./places.ts";

export function countryCounts(jobs: { locationText: string }[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const j of jobs) for (const c of countriesOf(j.locationText)) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface VisaRoute {
  country: string;
  text: string;
  source: string;
  url: string;
}

/** A common route for a skilled worker with a job offer. General facts only, each with its official page. */
const ROUTES: Record<string, Omit<VisaRoute, "country">> = {
  "United Kingdom": { text: "A common route is the Skilled Worker visa. The employer must be approved to sponsor you, and the job must be an eligible occupation above a pay level.", source: "GOV.UK: Skilled Worker visa", url: "https://www.gov.uk/skilled-worker-visa" },
  Germany: { text: "A common route is the EU Blue Card. It needs a job offer above a yearly pay level and a degree Germany recognises, or years of experience for some IT roles.", source: "Make it in Germany: EU Blue Card", url: "https://www.make-it-in-germany.com/en/visa-recognition/visa-types/eu-blue-card" },
  Netherlands: { text: "A common route is the highly skilled migrant permit. The employer must be a recognised sponsor, and the salary must meet an income requirement.", source: "IND: Highly skilled migrant", url: "https://ind.nl/en/residence-permits/work/highly-skilled-migrant" },
  Canada: { text: "Most employers need a labour market impact assessment before they can hire you, though there are exemptions.", source: "Government of Canada: Work in Canada", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada.html" },
  Ireland: { text: "A common route is the Critical Skills Employment Permit, for highly skilled occupations on an official list that includes ICT professionals and engineers.", source: "Department of Enterprise: Employment permits", url: "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/" },
  Australia: { text: "A common route is the Skills in Demand visa. The employer must be an approved sponsor and nominate you for the role.", source: "Home Affairs: Skills in Demand visa", url: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/skills-in-demand-visa-subclass-482" },
  Singapore: { text: "A common route is the Employment Pass. You need to earn above a pay level and pass a points check.", source: "Ministry of Manpower: Employment Pass", url: "https://www.mom.gov.sg/passes-and-permits/employment-pass" },
};

export function visaRoute(country: string): VisaRoute | undefined {
  if (!country || country === UNITED_STATES) return undefined;
  const r = ROUTES[country];
  return r ? { country, ...r } : undefined;
}
