import { expect, test } from 'vitest';
import { alreadyPublished, isScrubHour } from '../src/scrub/schedule.js';
import type { ScrubStore } from '../src/scrub/store.js';

const at = (iso: string) => isScrubHour(new Date(iso));

test('winter (EST): 07:17 UTC is 02:17 and skips; 08:17 UTC is 03:17 and runs', () => {
  expect(at('2026-01-15T07:17:00Z')).toBe(false);
  expect(at('2026-01-15T08:17:00Z')).toBe(true);
});

test('summer (EDT): 07:17 UTC is 03:17 and runs; 08:17 UTC is 04:17 and is still in the window (the published-today check skips it)', () => {
  expect(at('2026-07-15T07:17:00Z')).toBe(true);
  expect(at('2026-07-15T08:17:00Z')).toBe(true);
});

test('the window is 03:00 ET to the end of the ET day', () => {
  expect(at('2026-01-15T07:59:00Z')).toBe(false); // 02:59 EST
  expect(at('2026-01-15T08:00:00Z')).toBe(true); // 03:00 EST
  expect(at('2026-01-15T08:30:00Z')).toBe(true); // 03:30 EST, the first Supabase trigger
  expect(at('2026-01-15T12:00:00Z')).toBe(true); // 07:00 EST
  expect(at('2026-01-16T04:59:00Z')).toBe(true); // 23:59 EST
  expect(at('2026-01-16T05:00:00Z')).toBe(false); // 00:00 EST, the next day
  expect(at('2026-01-16T06:55:00Z')).toBe(false); // 01:55 EST, an actual early start (2026-12-02)
});

test('a run GitHub starts hours late still publishes that day', () => {
  expect(at('2026-11-26T19:41:42Z')).toBe(true); // 14:41 EST, an actual late start
  expect(at('2026-07-15T20:41:00Z')).toBe(true); // 16:41 EDT
});

test('daylight-saving transition days (2026-03-08 spring forward, 2026-11-01 fall back)', () => {
  expect(at('2026-03-08T07:17:00Z')).toBe(true); // 03:17 EDT
  expect(at('2026-03-08T06:17:00Z')).toBe(false); // 01:17 EST (02:00 is skipped)
  expect(at('2026-11-01T08:17:00Z')).toBe(true); // 03:17 EST
  expect(at('2026-11-01T06:17:00Z')).toBe(false); // 01:17 EST, the second 01:00 hour
});

const storeWith = (dates: string[]): ScrubStore => ({
  async lastPublished(before) { const d = dates.filter((x) => x < before).sort().at(-1); return d ? { date: d, windowEnd: 0 } : null; },
  async upsertScrub() {}, async upsertCatalog() {}, async recentStories() { return []; }, async publishedKeys() { return new Set<string>(); },
});

test('alreadyPublished is true only when that exact date is published', async () => {
  expect(await alreadyPublished(storeWith(['2026-11-17', '2026-11-18']), '2026-11-18')).toBe(true);
  expect(await alreadyPublished(storeWith(['2026-11-17']), '2026-11-18')).toBe(false);
  expect(await alreadyPublished(storeWith([]), '2026-11-18')).toBe(false);
  expect(await alreadyPublished(storeWith(['2026-12-31']), '2026-12-31')).toBe(true); // year rollover
});
