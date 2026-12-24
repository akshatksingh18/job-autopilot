// Interview stories: the user's own accounts of things they did, kept once and matched to what a
// posting stresses and to questions interviewers have asked. Themes are ticked by the user; what a
// question or posting is about is read by fixed phrases. Pure functions, computed on view.
import { containsTerm } from "./text.ts";
import type { Profile } from "./types.ts";

export const MAX_STORIES = 40;
export const STORY_TITLE_LIMIT = 120;
export const STORY_BODY_LIMIT = 3000;

interface Theme {
  label: string;
  /** Phrases in an interviewer's question. */
  question: RegExp;
  /** Phrases in a posting, stricter: postings use words like "lead" and "learning" loosely. */
  posting: RegExp;
}

export const THEMES = {
  conflict: {
    label: "Conflict or disagreement",
    question: /\bconflicts?\b|\bdisagree|\bpush(?:ed)? ?back\b|\bdifficult (?:person|colleague|coworker|teammate|stakeholder|customer)/i,
    posting: /\bconflict resolution\b|\bresolv\w+ (?:conflicts|disagreements)\b|\bdisagree and commit\b/i,
  },
  failure: {
    label: "Failure or mistake",
    question: /\bfail(?:ed|ure)?\b|\bmistake|\bwent wrong\b|\bsetback|\bregret/i,
    posting: /\blearn(?:ing)? from (?:failures?|mistakes)\b|\bblameless\b|\bpostmortems?\b/i,
  },
  leadership: {
    label: "Leading or mentoring",
    question: /\blead(?:ing|ership)?\b|\bled\b|\bmentor|\bcoach|\binfluenc/i,
    posting: /\bmentor(?:ing|ship)?\b|\btechnical leadership\b|\blead (?:a |the )?(?:team|project|engineers)\b/i,
  },
  ownership: {
    label: "Ownership and initiative",
    question: /\bownership\b|\binitiative\b|\bwithout being (?:asked|told)\b|\babove and beyond\b|\bproactive/i,
    posting: /\bownership\b|\bself[- ]starter\b|\bbias (?:for|to) action\b|\bend[- ]to[- ]end\b|\bproactive/i,
  },
  ambiguity: {
    label: "Unclear or changing requirements",
    question: /\bambigu|\bunclear\b|\bincomplete (?:information|data)\b|\bchanging (?:requirements|priorities)\b|\buncertain/i,
    posting: /\bambigu|\bloosely defined\b|\bundefined problems\b|\bshifting priorities\b/i,
  },
  pressure: {
    label: "Deadline or pressure",
    question: /\bdeadline|\bpressure\b|\btight (?:timeline|schedule)|\btime constraint|\bcrunch\b/i,
    posting: /\bfast[- ]paced\b|\btight (?:deadlines|timelines)\b|\bunder pressure\b/i,
  },
  tradeoff: {
    label: "Priorities and trade-offs",
    question: /\bpriorit|\btrade[- ]?offs?\b|\bcompeting\b|\bsay(?:ing)? no\b/i,
    posting: /\bpriorit(?:ise|ize|isation|ization)\b|\btrade[- ]?offs?\b|\bcompeting priorities\b/i,
  },
  learning: {
    label: "Learning something new",
    question: /\blearn(?:ed|t)? (?:something|a new)\b|\blearn(?:ing)? (?:quickly|fast)\b|\bunfamiliar\b|\bnew (?:technology|tool|language|domain)\b|\bramp(?:ed)? up\b|\bup to speed\b/i,
    posting: /\blearn(?:s|ing)? (?:new (?:technologies|tools|domains)|quickly|fast)\b|\bfast learner\b|\bintellectual(?:ly)? curi/i,
  },
  collaboration: {
    label: "Working across teams",
    question: /\bcross[- ]functional|\bcollaborat|\bstakeholder|\b(?:another|other) teams?\b|\bnon[- ]technical\b/i,
    posting: /\bcross[- ]functional|\bstakeholders\b|\bnon[- ]technical (?:audiences?|partners|colleagues)\b|\bpartner (?:closely )?with\b/i,
  },
  feedback: {
    label: "Feedback",
    question: /\bfeedback\b|\bcritici[sz]/i,
    posting: /\b(?:giv\w+|receiv\w+) (?:and (?:giv|receiv)\w+ )?(?:constructive )?feedback\b|\bcode reviews?\b/i,
  },
  achievement: {
    label: "Proudest or hardest work",
    question: /\bproud|\baccomplishment|\bachievement|\b(?:biggest|greatest) impact\b|\bmost (?:challenging|complex|difficult|interesting|impactful)\b|\bhardest\b/i,
    posting: /\btrack record of (?:delivering|shipping)\b|\bmeasurable impact\b/i,
  },
} satisfies Record<string, Theme>;

export type ThemeKey = keyof typeof THEMES;
export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[];

export interface Story {
  id: number;
  title: string;
  body: string;
  themes: ThemeKey[];
}

export type StoryInput = Omit<Story, "id">;

/** A submitted story, or what is wrong with it. */
export function storyInput(title: string, body: string, themes: string[]): StoryInput | string {
  const t = title.replace(/\s+/g, " ").trim().slice(0, STORY_TITLE_LIMIT);
  const b = body.replace(/\r\n/g, "\n").trim().slice(0, STORY_BODY_LIMIT);
  if (!t || !b) return "A story needs a title and what happened.";
  return { title: t, body: b, themes: THEME_KEYS.filter((k) => themes.includes(k)) };
}

export function themesIn(text: string, where: "question" | "posting"): ThemeKey[] {
  return THEME_KEYS.filter((k) => THEMES[k][where].test(text));
}

// One-letter names match far too much to say anything.
const termsOf = (skill: Profile["skills"][number]) => [skill.name, ...(skill.aliases ?? [])].map((t) => t.trim()).filter((t) => t.length > 1);

const names = (text: string, profile: Profile) => profile.skills.filter((s) => termsOf(s).some((t) => containsTerm(text, t))).map((s) => s.name);

/** Profile skills a story shows. */
export function storySkills(story: Story, profile: Profile): string[] {
  return names(`${story.title}\n${story.body}`, profile);
}

export interface JobStory {
  story: Story;
  /** Skills the posting names that this story shows. */
  skills: string[];
  /** Themes the posting stresses that this story is ticked for. */
  themes: ThemeKey[];
}

export interface JobStories {
  /** Stories that bear on the posting, the most useful first. */
  matches: JobStory[];
  /** Named by the posting and shown by no story. */
  uncoveredSkills: string[];
  uncoveredThemes: ThemeKey[];
}

export function storiesForJob(stories: Story[], job: { title: string; description: string }, profile: Profile): JobStories {
  const posting = `${job.title}\n${job.description}`;
  const skills = names(posting, profile);
  const themes = themesIn(posting, "posting");
  const matches = stories
    .map((story) => {
      const shown = storySkills(story, profile);
      return { story, skills: skills.filter((s) => shown.includes(s)), themes: themes.filter((t) => story.themes.includes(t)) };
    })
    .filter((m) => m.skills.length || m.themes.length)
    .sort((a, b) => b.skills.length * 2 + b.themes.length - (a.skills.length * 2 + a.themes.length) || a.story.id - b.story.id);
  return {
    matches,
    uncoveredSkills: skills.filter((s) => !matches.some((m) => m.skills.includes(s))),
    uncoveredThemes: themes.filter((t) => !matches.some((m) => m.themes.includes(t))),
  };
}

const FILLER = new Set(
  "about after again also been before being could describe does doing done during example from have into made make more most much over said some tell than that their them then there these they thing this those time told through used using very want were what when where which while with work worked would your yourself".split(" "),
);

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z][a-z0-9+#]{3,}/g)?.filter((w) => !FILLER.has(w)) ?? []);

/** Stories to answer a question with: a shared theme, or at least two telling words in common. */
export function storiesForQuestion(question: string, stories: Story[], limit = 2): Story[] {
  const themes = themesIn(question, "question");
  const asked = words(question);
  return stories
    .map((story) => {
      const shared = themes.filter((t) => story.themes.includes(t)).length;
      const own = words(`${story.title} ${story.body}`);
      const common = [...asked].filter((w) => own.has(w)).length;
      return { story, score: shared || common >= 2 ? shared * 10 + common : 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.story.id - b.story.id)
    .slice(0, limit)
    .map((x) => x.story);
}

/** A line of the resume to start a story from. */
export interface StoryStarter {
  title: string;
  body: string;
  themes: ThemeKey[];
}

const RESULT = /\d\s?%|\$\s?\d|\b\d+(?:\.\d+)?x\b|\bfrom [\w$.]+ to [\w$.]+|\b\d[\d,]{2,}\b/i;

/** The bullets that would make the best stories and that none tells yet: a result you can count first. */
export function storyStarters(groups: { heading: string; items: { text: string }[] }[], stories: Story[], limit = 5): StoryStarter[] {
  const told = stories.map((s) => words(`${s.title} ${s.body}`));
  return groups
    .flatMap((g) => g.items.map((i) => ({ heading: g.heading.replace(/\s+/g, " ").trim(), text: i.text.replace(/\s+/g, " ").trim() })))
    .flatMap(({ heading, text }, n) => {
      const own = [...words(text)];
      if (own.length < 4 || told.some((t) => own.filter((w) => t.has(w)).length >= own.length * 0.6)) return [];
      const result = RESULT.test(text);
      const themes = THEME_KEYS.filter((k) => (k === "achievement" ? result : THEMES[k].question.test(text) || THEMES[k].posting.test(text)));
      const start = text.split(" ").slice(0, 8).join(" ").replace(/[\s,;:.]+$/, "");
      return [{
        n,
        score: (result ? 3 : 0) + themes.length,
        starter: {
          title: start.slice(0, STORY_TITLE_LIMIT),
          body: `The situation${heading ? ` (${heading.slice(0, 200)})` : ""}: \n\nWhat I did: ${text}\n\nWhat came of it: `,
          themes,
        },
      }];
    })
    .sort((a, b) => b.score - a.score || a.n - b.n)
    .slice(0, limit)
    .map((x) => x.starter);
}

/** Themes no story is ticked for. */
export function missingThemes(stories: Story[]): ThemeKey[] {
  return THEME_KEYS.filter((k) => !stories.some((s) => s.themes.includes(k)));
}

/** The stories as a draft reads them. */
export function storiesText(stories: Story[]): string {
  return stories.map((s) => `## ${s.title}\n${s.body}`).join("\n\n");
}
