import { expect, test } from 'vitest';
import { archiveRows } from '../src/web/data/archive.js';
import type { PublishedStory } from '../src/shared/published.js';

const s = (key: string, date: string): PublishedStory => ({
  key, date, title: key, links: [], sourceKeys: [], pack: null, category: null, topic: 'ai', score: 5, summary: null, stats: null,
  pros: null, cons: null, readMinutes: 0, publishedAt: 0, repeat: null,
});

test('each day gets its top story, the saved stories from that day, and whether it was opened', () => {
  const rows = archiveRows(['2026-12-03', '2026-12-02'], [s('t3', '2026-12-03'), s('t2', '2026-12-02')], [s('f2', '2026-12-02')], new Set(['2026-12-03']));
  expect(rows).toEqual([
    { date: '2026-12-03', top: s('t3', '2026-12-03'), topSaved: false, saved: [], opened: true },
    { date: '2026-12-02', top: s('t2', '2026-12-02'), topSaved: false, saved: [s('f2', '2026-12-02')], opened: false },
  ]);
});

test('a saved top story is marked on the top story, not listed twice', () => {
  const [row] = archiveRows(['2026-12-03'], [s('t3', '2026-12-03')], [s('t3', '2026-12-03'), s('f', '2026-12-03')], new Set());
  expect(row!.topSaved).toBe(true);
  expect(row!.saved.map((x) => x.key)).toEqual(['f']);
});

test('a day with no top story (empty day) still has a row', () => {
  expect(archiveRows(['2026-12-01'], [], [], new Set())).toEqual([{ date: '2026-12-01', top: null, topSaved: false, saved: [], opened: false }]);
});
