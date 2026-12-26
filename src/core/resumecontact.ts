// Contact details from the top of the user's own resume, and the highest degree from its education
// section, to fill what their profile leaves empty.

import { graduationMonths } from "./eligibility.ts";
import { DEGREE_RANK, degreeLevel } from "./requirements.ts";
import type { Contact, Profile } from "./types.ts";

type Education = Pick<Contact, "degree" | "graduationDate">;
type Found = Pick<Contact, "firstName" | "lastName" | "email" | "phone" | "linkedin" | "github"> & Education;

/** What each field is called in a sentence. */
export const FOUND_NAMES: Record<keyof Found, string> = { firstName: "first name", lastName: "last name", email: "email", phone: "phone", linkedin: "LinkedIn", github: "GitHub", degree: "degree", graduationDate: "graduation month" };

/** Contact details stand above the first section, so nothing further down (a referee, a client) is read. */
const TOP_LINES = 12;
const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;

export function contactFromResume(text: string): Found {
  const lines = text.split("\n").map((l) => l.replace(/^#\s+/, "").trim());
  const section = lines.findIndex((l, i) => i > 0 && l.startsWith("## "));
  const top = lines.slice(0, section < 0 ? TOP_LINES : Math.min(section, TOP_LINES)).filter(Boolean);
  const head = top.join("\n");
  const out: Found = {};

  const words = (top[0] ?? "").split(/\s+/);
  if (words.length >= 2 && words.length <= 4 && words.every((w) => NAME_WORD.test(w)) && !/^(curriculum|resume)\b/i.test(top[0]!)) {
    out.firstName = words[0]!;
    out.lastName = words.at(-1)!;
  }
  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(head)?.[0];
  if (email) out.email = email;
  const phone = head.match(/\+?\(?\d[\d\s().-]{7,18}\d/g)?.find((p) => /^\d{10,15}$/.test(p.replace(/\D/g, "")));
  if (phone) out.phone = phone.trim();
  const linkedin = /linkedin\.com\/in\/[\w%-]+/i.exec(head)?.[0];
  if (linkedin) out.linkedin = `https://www.${linkedin}`;
  const github = /github\.com\/[\w-]+/i.exec(head)?.[0];
  if (github) out.github = `https://${github}`;
  return { ...out, ...educationFromResume(lines) };
}

/** Written as a degree is: "MA" after a comma may be a state, so two bare capitals count only for BS, MS and BA. */
const DEGREE = /\b(?:Ph\.?\s?D\b|Doctor(?:ate\b| of\b)|(?:Master|Bachelor)(?:['’]?s\b| of\b)|[MB]\.\s?(?:S|A|Sc|Eng|Tech)\b|[MB](?:Sc|Eng|Tech)\b|(?<!, )(?:MS|BS|BA)\b)[^·|,(\n]*/;
const WHEN = /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+|(?:Spring|Summer|Fall|Autumn|Winter)\s+)?20\d\d\b/g;

/** The highest degree under "Education", with the latest month beside it. */
function educationFromResume(lines: readonly string[]): Education {
  const start = lines.findIndex((l) => /^(?:#+\s*)?education\b[^.]{0,30}$/i.test(l));
  if (start < 0) return {};
  const length = lines.slice(start + 1).findIndex((l) => /^##?\s|^[A-Z][A-Z &]{4,}$/.test(l));
  const section = lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).filter(Boolean);
  const degrees = section.flatMap((line, at) => {
    const degree = DEGREE.exec(line)?.[0].split(/\s+in\s|\s[–—-]\s/)[0]!.trim();
    const level = degreeLevel(degree);
    return degree && level ? [{ degree, rank: DEGREE_RANK[level], at }] : [];
  });
  const best = degrees.sort((a, b) => b.rank - a.rank)[0];
  if (!best) return {};
  // The date can stand on the line above or below, with the school.
  const beside = [best.at, best.at - 1, best.at + 1].filter((at) => at === best.at || !degrees.some((d) => d.at === at));
  for (const at of beside) {
    const line = section[at] ?? "";
    const latest = [...line.matchAll(WHEN)].map((m) => m[0]).sort((a, b) => graduationMonths(b)![1].localeCompare(graduationMonths(a)![1]))[0];
    if (latest) return { degree: best.degree, ...(/\b(?:present|current|ongoing)\b/i.test(line) ? {} : { graduationDate: latest }) };
  }
  return { degree: best.degree };
}

/** The profile a job is judged by: the resume's degree and graduation month count while the profile names none. */
export function withResumeEducation(profile: Profile, resume: string): Profile {
  const { degree, graduationDate } = missingFromProfile(profile.contact, resume);
  return { ...profile, contact: { ...profile.contact, ...(degree && { degree }), ...(graduationDate && { graduationDate }) } };
}

/** The details the resume has and the profile leaves empty. */
export function missingFromProfile(contact: Contact | undefined, resume: string): Found {
  const found = contactFromResume(resume);
  // A degree typed in the profile may be another one than the resume's, so its month is not borrowed.
  const typed = contact?.degree?.trim().toLowerCase();
  if (typed && typed !== found.degree?.toLowerCase()) delete found.graduationDate;
  return Object.fromEntries(Object.entries(found).filter(([k]) => !contact?.[k as keyof Found]?.trim()));
}

/** Enough for a form's first page: a name and two ways to reach you. */
export const contactReady = (c: Contact | undefined): boolean => !!(c?.firstName && c.lastName && c.email && c.phone);
