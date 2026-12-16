// Companies the user has hidden: their untriaged postings stay out of the inbox, Today and alerts.
// Anything saved, applied to or dismissed is kept as it is. Pure functions over the config list.

import { aliasFor } from "../db/store.ts";
import { companyKeys } from "./company.ts";

export const MUTED_LIMIT = 500;

export interface MuteSettings {
  mutedCompanies: string[];
  employerAliases: Record<string, string>;
}

/** The names a company goes by: legal endings and a configured USCIS alias count as the same one. */
function keysOf(company: string, aliases: Record<string, string>): string[] {
  const keys = [...companyKeys(company, aliasFor(company, aliases))];
  // A one-letter name has no employer key; it still matches itself.
  return keys.length ? keys : [company.trim().toLowerCase()].filter(Boolean);
}

export function muteChecker(settings: MuteSettings): (company: string) => boolean {
  const muted = new Set(settings.mutedCompanies.flatMap((c) => keysOf(c, settings.employerAliases)));
  return (company) => muted.size > 0 && keysOf(company, settings.employerAliases).some((k) => muted.has(k));
}

/** The keys of every hidden company, for lists keyed by employer. */
export function mutedKeys(settings: MuteSettings): string[] {
  return settings.mutedCompanies.flatMap((c) => keysOf(c, settings.employerAliases));
}

/** Drops untriaged jobs from hidden companies; a job with a stage stays. */
export function withoutMuted<T extends { company: string; stage?: string | null | undefined }>(jobs: T[], settings: MuteSettings): T[] {
  if (!settings.mutedCompanies.length) return jobs;
  const muted = muteChecker(settings);
  return jobs.filter((j) => Boolean(j.stage) || !muted(j.company));
}

/** The list with a company hidden or shown again. Showing removes every entry that names it. */
export function setMuted(settings: MuteSettings, company: string, hide: boolean): string[] {
  const name = company.replace(/\s+/g, " ").trim();
  if (!name) return settings.mutedCompanies;
  const keys = new Set(keysOf(name, settings.employerAliases));
  const others = settings.mutedCompanies.filter((c) => !keysOf(c, settings.employerAliases).some((k) => keys.has(k)));
  return hide ? [...others, name].sort((a, b) => a.localeCompare(b)).slice(0, MUTED_LIMIT) : others;
}
