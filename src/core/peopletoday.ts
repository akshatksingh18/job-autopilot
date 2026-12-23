// What the people pages say needs doing, checked before it joins Today. Nothing here is stored.

import { createHash } from "node:crypto";
import { daysUntil } from "./offers.ts";
import type { TodayItem } from "./todayqueue.ts";

export interface PeopleDue {
  id: string;
  kind: string;
  title: string;
  why: string;
  /** YYYY-MM-DD, or null when it has no date. */
  due: string | null;
  /** A place on the people page, "#…". */
  href: string;
}

export interface PeopleTarget {
  company: string;
  done: number;
  of: number;
  next: string;
  href: string;
}

export interface PeopleToday {
  /** When the people pages worked this out, ISO; they do it only while open, so it can be hours old. */
  at?: string | undefined;
  week?: { done: number; goal: number } | undefined;
  due: PeopleDue[];
  targets: PeopleTarget[];
}

const MOST_DUE = 20;
const MOST_TARGETS = 200;

const TAGS: Record<string, string> = { reply: "Reply", followup: "Follow up", birthday: "Birthday", giveback: "Give back", hello: "Say hello", ask: "Ask for a referral" };
/** A person waiting for an answer comes before new jobs; the rest sits among the follow-ups. */
const RANKS: Record<string, number> = { reply: 10, birthday: 24, ask: 27, giveback: 33 };
const OTHER_RANK = 36;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(record) : []);
/** Only a place on the people page itself, never another address. */
const place = (v: unknown) => (typeof v === "string" && /^#[\w%&=.,:/+-]{0,300}$/.test(v) ? v : "");

export function parsePeopleToday(v: unknown): PeopleToday {
  const r = record(v);
  const week = record(r.week);
  return {
    at: typeof r.at === "string" && Number.isFinite(Date.parse(r.at)) ? new Date(r.at).toISOString() : undefined,
    week: typeof week.done === "number" ? { done: count(week.done), goal: count(week.goal) } : undefined,
    due: list(r.due)
      .map((d) => ({ id: text(d.id, 200), kind: text(d.kind, 30), title: text(d.title, 160), why: text(d.why, 300), due: typeof d.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.due) ? d.due : null, href: place(d.href) }))
      .filter((d) => d.id && d.title)
      .slice(0, MOST_DUE),
    targets: list(r.targets)
      .map((t) => ({ company: text(t.company, 160), done: Math.min(count(t.done), count(t.of)), of: count(t.of), next: text(t.next, 200), href: place(t.href) }))
      .filter((t) => t.company)
      .slice(0, MOST_TARGETS),
  };
}

/** The same item always gets the same key, but the key says nothing about who it is: setting one aside is stored. */
const keyOf = (d: PeopleDue) => `person:${createHash("sha256").update(`${d.id}|${d.kind}|${d.due ?? ""}`).digest("hex").slice(0, 16)}`;

export function peopleItems(p: PeopleToday | undefined, today: string, base = "/people/"): TodayItem[] {
  return (p?.due ?? []).map((d, n) => {
    const days = d.due === null ? 0 : daysUntil(d.due, today);
    const label = Object.hasOwn(TAGS, d.kind) ? TAGS[d.kind]! : "Keep in touch";
    return {
      key: keyOf(d),
      tag: days > 0 ? `${label} in ${days} day${days === 1 ? "" : "s"}` : label,
      title: d.title,
      who: "",
      text: d.why,
      go: { label: "Open in People", href: base + d.href },
      done: { label: "Hide it here", kind: "aside" as const },
      rank: (Object.hasOwn(RANKS, d.kind) ? RANKS[d.kind]! : OTHER_RANK) + Math.max(0, days) + n / 100,
    };
  });
}

export function peopleWeekText(p: PeopleToday | undefined): string | undefined {
  if (!p?.week) return undefined;
  const { done, goal } = p.week;
  const at = p.at ? new Date(p.at) : undefined;
  const asOf = at ? ` As of ${at.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}, when People was last open.` : "";
  return `${done}${goal ? ` of ${goal}` : ""} ${(goal || done) === 1 ? "message" : "messages"} this week.${asOf}`;
}
