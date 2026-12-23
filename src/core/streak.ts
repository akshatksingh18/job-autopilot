// Weeks in a row that reached the weekly goal.

export interface Streak {
  /** Full weeks in a row up to the last one, plus this week once it reaches the goal. */
  current: number;
  best: number;
}

/** `applied` holds applications per calendar week, this week first. */
export function goalStreak(applied: number[], goal: number): Streak {
  if (goal <= 0) return { current: 0, best: 0 };
  const met = applied.map((n) => n >= goal);
  let current = met[0] ? 1 : 0;
  for (let i = 1; i < met.length && met[i]; i++) current++;
  let best = 0;
  let run = 0;
  for (const ok of met) {
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best };
}

/** The streak in a sentence, or "" when there is nothing to say yet. */
export function streakText(s: Streak): string {
  if (!s.best) return "";
  const weeks = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
  if (!s.current) return `Your best run is ${weeks(s.best)} in a row at your goal.`;
  return `${weeks(s.current)} in a row at your goal.${s.best > s.current ? ` Your best is ${s.best}.` : s.current > 1 ? " That is your best." : ""}`;
}
