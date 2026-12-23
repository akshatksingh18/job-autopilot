// Contact details read from the top of the user's own resume, to fill what their profile leaves empty.

import type { Contact } from "./types.ts";

type Found = Pick<Contact, "firstName" | "lastName" | "email" | "phone" | "linkedin" | "github">;

/** What each field is called in a sentence. */
export const FOUND_NAMES: Record<keyof Found, string> = { firstName: "first name", lastName: "last name", email: "email", phone: "phone", linkedin: "LinkedIn", github: "GitHub" };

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
  return out;
}

/** The details the resume has and the profile leaves empty. */
export function missingFromProfile(contact: Contact | undefined, resume: string): Found {
  const found = contactFromResume(resume);
  return Object.fromEntries(Object.entries(found).filter(([k]) => !contact?.[k as keyof Found]?.trim()));
}

/** Enough for a form's first page: a name and two ways to reach you. */
export const contactReady = (c: Contact | undefined): boolean => !!(c?.firstName && c.lastName && c.email && c.phone);
