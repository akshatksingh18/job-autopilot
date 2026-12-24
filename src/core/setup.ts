// What is left to set up, in the order that helps most.

export interface SetupFacts {
  titles: number;
  resume: boolean;
  sources: number;
  needsSponsorship: boolean;
  sponsorData: boolean;
  people: boolean;
  /** Where people come from, when they fill in by themselves from the people pages. */
  peopleHref?: string | undefined;
  answers: number;
  /** Name, email and phone are in the profile. */
  contact: boolean;
  alerts: boolean;
}

export interface SetupStep {
  key?: "contact" | undefined;
  text: string;
  href: string;
  done: boolean;
}

export function setupSteps(f: SetupFacts): SetupStep[] {
  return [
    { text: "say what jobs you're looking for", href: "/profile", done: f.titles > 0 },
    { text: "add your resume, so fit and drafts can use it", href: "/materials#resume", done: f.resume },
    { text: "add the job boards to check", href: "/sources", done: f.sources > 0 },
    ...(f.needsSponsorship ? [{ text: "add sponsor history, so jobs that stay silent on visas are scored better", href: "/companies", done: f.sponsorData }] : []),
    { text: "add the people you know, so jobs show who can refer you", href: f.peopleHref ?? "/companies#contacts", done: f.people },
    { key: "contact", text: "add your name, email and phone, so forms can be filled for you", href: "/profile#contact", done: f.contact },
    { text: "save the answers application forms keep asking for", href: "/materials#answers", done: f.answers > 0 },
    { text: "turn on alerts for strong new matches", href: "/sources", done: f.alerts },
  ];
}
