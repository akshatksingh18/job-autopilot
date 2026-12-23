// Why jobs were passed on, one tap each, and what a repeated reason suggests changing.

export const PASS_REASONS = ["Too senior", "Wrong kind of work", "Location", "Pay", "Visa", "This company", "Just no"] as const;
export type PassReason = (typeof PASS_REASONS)[number];

const PREFIX = "Not for me: ";
/** The same reason this many times is worth acting on. */
const OFTEN = 3;

export const passNote = (reason: PassReason): string => `${PREFIX}${reason}`;
export const isPassReason = (v: string | null): v is PassReason => (PASS_REASONS as readonly string[]).includes(v ?? "");
export function passReasonOf(note: string | null | undefined): PassReason | undefined {
  const r = note?.startsWith(PREFIX) ? note.slice(PREFIX.length) : null;
  return isPassReason(r) ? r : undefined;
}

export interface PassTally {
  reason: PassReason;
  count: number;
  advice?: string;
  label?: string;
  href?: string;
}

const ADVICE: Partial<Record<PassReason, { advice: string; label: string; href: string }>> = {
  "Too senior": { advice: "Untick the levels you don't want, and those jobs score lower.", label: "Change levels", href: "/profile" },
  "Wrong kind of work": { advice: "Name the words that keep coming up as ones to avoid.", label: "Add words to avoid", href: "/profile" },
  Location: { advice: "Narrow the places you would work in.", label: "Change places", href: "/profile" },
  Pay: { advice: "Set the lowest pay you'd take, and jobs under it score lower.", label: "Set lowest pay", href: "/profile" },
  Visa: { advice: "Keep a search for likely sponsors, or filter with the Likely sponsors tab.", label: "Likely sponsors", href: "/?view=visa" },
  "This company": { advice: "Hide a company and its new jobs stay out of your list.", label: "Hide a company", href: "/searches#hidden" },
};

export function passTallies(reasons: Iterable<PassReason>): PassTally[] {
  const counts = new Map<PassReason, number>();
  for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => ({ reason, count, ...(count >= OFTEN ? ADVICE[reason] : undefined) }));
}
