import type { PublishedStory } from '../../shared/published.js';

export interface ArchiveRow { date: string; top: PublishedStory | null; topSaved: boolean; saved: PublishedStory[]; opened: boolean }

/** One row per published day, newest first as given: its top story, the viewer's saved stories from that day, and whether they opened it. */
export function archiveRows(dates: string[], tops: PublishedStory[], saved: PublishedStory[], readDays: ReadonlySet<string>): ArchiveRow[] {
  const topBy = new Map(tops.map((t) => [t.date, t]));
  return dates.map((date) => {
    const top = topBy.get(date) ?? null;
    const mine = saved.filter((x) => x.date === date);
    return { date, top, topSaved: !!top && mine.some((x) => x.key === top.key), saved: mine.filter((x) => x.key !== top?.key), opened: readDays.has(date) };
  });
}
