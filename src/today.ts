// What Today and the digest are made of, for the pages, the command line and the tools Claude can use.

import { clashes } from "./core/availability.ts";
import { boardProblem, type BoardProblem } from "./core/boardhealth.ts";
import { localDay } from "./core/day.ts";
import { buildDigest, withoutNews, type Digest } from "./core/digest.ts";
import { canFollowUp, followUpDraft } from "./core/cadence.ts";
import type { AppHistory } from "./core/insights.ts";
import { isOver, localStamp, type Interview } from "./core/interviews.ts";
import { withoutMuted } from "./core/muted.ts";
import { peopleItems, type PeopleToday } from "./core/peopletoday.ts";
import { changedPostings } from "./core/snapshot.ts";
import { parseAside, remaining, todayQueue, type TodayItem } from "./core/todayqueue.ts";
import { STAGES, type Profile } from "./core/types.ts";
import type { Config } from "./config.ts";
import type { Store } from "./db/store.ts";
import { listingKey } from "./sources/ats.ts";
import type { AppRow } from "./web/applications.ts";

/** Watched boards that keep failing or have listed nothing for weeks. */
export function boardProblems(store: Store, config: Config, now: number): BoardProblem[] {
  return config.boards.flatMap((b) => {
    const key = listingKey(b);
    return boardProblem(key, b.company ?? b.token, store.runStreak(key), now) ?? [];
  });
}

/** The digest from the store since a moment. */
export function digestFrom(store: Store, config: Config, since: string, now = Date.now(), startBy?: string): Digest {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const clock = localStamp(new Date(now));
  return buildDigest(
    {
      open: withoutMuted(store.listJobs({ minScore: config.alertScore }), config),
      tracked: store.listJobs({ includeInactive: true, stages: ["saved", "applying"] }),
      followUps: store.followUps(),
      histories: store.applicationHistories(),
      alertScore: config.alertScore,
      staleDays: config.staleDays,
      interviews: store.upcomingInterviews(localStamp(midnight), localStamp(new Date(midnight.getTime() + 8 * 86_400_000))).filter((i) => !isOver(i, clock)),
      clashes: clashes(store.allInterviews(), clock),
      weeklyGoal: config.weeklyGoal,
      offers: store.offers(),
      awaiting: store.interviewsAwaiting(localStamp(new Date(midnight.getTime() - 14 * 86_400_000)), clock).filter((i) => isOver(i, clock)),
      boards: boardProblems(store, config, now),
      changed: changedPostings(store.keptPostings()),
      peopleAt: (company) => store.contactsAt(company, config.employerAliases).length,
      today: localDay(midnight),
      startBy,
    },
    since,
    now,
  );
}

/** The digest of the last days. */
export const recentDigest = (store: Store, config: Config, profile: Profile, days: number): Digest =>
  digestFrom(store, config, new Date(Date.now() - days * 86_400_000).toISOString(), Date.now(), profile.startBy);

/** The name that signs copy-only notes. */
export const senderName = (profile: Profile): string => [profile.contact?.preferredName || profile.contact?.firstName, profile.contact?.lastName].filter(Boolean).join(" ");

/** What still needs the user, most urgent first, without what they set aside. */
export function openItems(store: Store, digest: Digest, profile: Profile, people: PeopleToday | undefined): TodayItem[] {
  const today = localDay();
  return remaining(
    todayQueue(digest, { today, extra: peopleItems(people, today), histories: store.applicationHistories(), senderName: senderName(profile) }),
    parseAside(store.meta("today_aside")),
    today,
  );
}

/** Every job the user saved or applied to, with what its next step needs. */
export function applicationRows(store: Store, config: Config, profile: Profile, histories: AppHistory[] = store.applicationHistories()): AppRow[] {
  const jobs = store.listJobs({ includeInactive: true, stages: STAGES.filter((st) => st !== "dismissed") });
  const byJob = new Map(histories.map((h) => [h.jobId, h]));
  const clock = localStamp(new Date());
  const silence = withoutNews(histories, config.staleDays);
  const quiet = new Map(silence.quiet.map((n) => [n.history.jobId, n]));
  const silent = new Set(silence.stale.map((h) => h.jobId));
  const interviews = new Map<number, Interview>();
  const met = new Set<number>();
  // The round still to come, else the last one with nothing recorded about it.
  for (const iv of store.allInterviews().sort((a, b) => a.at.localeCompare(b.at))) {
    met.add(iv.jobId);
    const have = interviews.get(iv.jobId);
    if (!iv.outcome && (!have || isOver(have, clock))) interviews.set(iv.jobId, iv);
  }
  const deadlines = new Map(store.offers().map((o) => [o.jobId, o.deadline]));
  return jobs.flatMap((job) => {
    const app = store.application(job.id);
    const h = byJob.get(job.id);
    if (!app) return [];
    return [{ job, ...app, interview: interviews.get(job.id), undated: !met.has(job.id), deadline: deadlines.get(job.id), quiet: quiet.get(job.id), silent: silent.has(job.id), draft: h && canFollowUp(h.stage) ? followUpDraft(h, senderName(profile)) : undefined }];
  });
}
