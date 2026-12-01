import type { ScrubStore } from './store.js';

const etHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

/**
 * True from 05:00 to the end of the day in America/New_York. The workflow is scheduled at 09:17 and 10:17 UTC (05:17
 * ET in winter or summer), but GitHub often starts scheduled runs hours late, so any run later that day still
 * publishes. `alreadyPublished` makes every run after the first one skip.
 */
export function isScrubHour(now: Date): boolean {
  return Number(etHour.format(now)) >= 5;
}

/** True when the scrub for `date` (YYYY-MM-DD) is already published, so a second scheduled run skips. */
export async function alreadyPublished(store: ScrubStore, date: string): Promise<boolean> {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return (await store.lastPublished(next.toISOString().slice(0, 10)))?.date === date;
}
