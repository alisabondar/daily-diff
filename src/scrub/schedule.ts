import type { ScrubStore } from './store.js';

const etHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

/**
 * True from 03:00 to the end of the day in America/New_York, so the digest is ready well before readers wake up.
 * GitHub's hourly cron and the Supabase pg_cron trigger both start runs from about 03:17 ET; GitHub also starts
 * runs early or hours late, so any run later that day still publishes. `alreadyPublished` makes every run after
 * the first one skip.
 */
export function isScrubHour(now: Date): boolean {
  return Number(etHour.format(now)) >= 3;
}

/** True when the scrub for `date` (YYYY-MM-DD) is already published, so a second scheduled run skips. */
export async function alreadyPublished(store: ScrubStore, date: string): Promise<boolean> {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return (await store.lastPublished(next.toISOString().slice(0, 10)))?.date === date;
}
