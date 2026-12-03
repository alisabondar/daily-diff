import { expect, test } from 'vitest';
import type { PublishedStory } from '../src/shared/published.js';
import { FRONT_PAGE_MAX, frontPage, rankAll, rankOf, rankView, type ViewSettings } from '../src/web/data/rank.js';

let n = 0;
const story = (over: Partial<PublishedStory> = {}): PublishedStory => {
  n++;
  return {
    key: `k${String(n).padStart(3, '0')}`, date: '2026-11-18', title: `Story ${n}`, links: [], sourceKeys: ['s1'], pack: 'ai-news', category: 'tool',
    topic: 'other', score: 6, summary: null, stats: null, pros: null, cons: null, readMinutes: 1, publishedAt: 0, repeat: null, ...over,
  };
};
const settings = (over: Partial<ViewSettings> = {}): ViewSettings => ({
  packs: ['ai-news', 'engineering'], disabledSources: [], topics: [], keywords: [], highlightsCap: 6, relevanceThreshold: 5, feedback: [], ...over,
});
const keysOf = (v: ReturnType<typeof rankView>) => [...v.highlights.flatMap((s) => s.stories), ...v.more.flatMap((s) => s.stories)].map((s) => s.key);

test('stories from packs the viewer has off are filtered out', () => {
  const on = story({ pack: 'ai-news' });
  const off = story({ pack: 'security' });
  expect(keysOf(rankView([on, off], settings()))).toEqual([on.key]);
});

test('a story is hidden only when every one of its sources is disabled', () => {
  const single = story({ sourceKeys: ['bad'] });
  const mixed = story({ sourceKeys: ['bad', 'good'] });
  expect(keysOf(rankView([single, mixed], settings({ disabledSources: ['bad'] })))).toEqual([mixed.key]);
});

test('rankOf: topic boost +2, keyword +1 (case-insensitive, title or summary), less-like-this −3', () => {
  const s = story({ score: 4, topic: 'security', title: 'A Rust release', summary: 'about memory safety', sourceKeys: ['src-a'] });
  expect(rankOf(s, settings())).toBe(4);
  expect(rankOf(s, settings({ topics: ['security'] }))).toBe(6);
  expect(rankOf(s, settings({ keywords: ['rust'] }))).toBe(5);
  expect(rankOf(s, settings({ keywords: ['MEMORY'] }))).toBe(5);
  expect(rankOf(s, settings({ keywords: ['rust', 'memory'] }))).toBe(5); // one keyword bonus, not per keyword
  const fb = (topic: PublishedStory['topic'], sourceKey: string | null) => ({ key: 'x', kind: 'less_like_this' as const, createdAt: 0, topic, sourceKey });
  expect(rankOf(s, settings({ feedback: [fb('security', null)] }))).toBe(1);
  expect(rankOf(s, settings({ feedback: [fb('ai', 'src-a')] }))).toBe(1);
  expect(rankOf(s, settings({ feedback: [fb('ai', 'other-src')] }))).toBe(4);
});

test('boosts and penalties move stories across the threshold', () => {
  const lifted = story({ score: 4, topic: 'security', category: 'long-read' });
  const sunk = story({ score: 6, topic: 'industry', category: 'long-read' });
  const fb = { key: 'x', kind: 'less_like_this' as const, createdAt: 0, topic: 'industry' as const, sourceKey: null };
  expect(keysOf(rankView([lifted, sunk], settings({ topics: ['security'], feedback: [fb] })))).toEqual([lifted.key]);
});

test('highlights take the top highlightsCap above the threshold, grouped in section order, each section by rank', () => {
  const m = story({ category: 'model', score: 9 });
  const t1 = story({ category: 'tool', score: 8 });
  const t2 = story({ category: 'tool', score: 10 });
  const h = story({ category: 'headline', score: 7 });
  const v = story({ category: 'video', score: 6 });
  const low = story({ category: 'tool', score: 3 });
  const view = rankView([h, t1, low, v, m, t2], settings({ highlightsCap: 4 }));
  expect(view.highlights.map((s) => [s.section, s.stories.map((x) => x.key)])).toEqual([
    ['models', [m.key]], ['tools', [t2.key, t1.key]], ['headlines', [h.key]],
  ]);
  // the video didn't make the cap and goes to More; the low tool is below the threshold and is gone
  expect(view.more.map((s) => [s.section, s.stories.map((x) => x.key)])).toEqual([['videos', [v.key]]]);
});

test('More holds non-highlight categories at or above the threshold in §B.4 order', () => {
  const lr = story({ category: 'long-read', score: 7 });
  const lr2 = story({ category: 'long-read', score: 9 });
  const below = story({ category: 'long-read', score: 4 });
  const other = story({ category: null, score: 6 });
  const view = rankView([lr, below, lr2, other], settings());
  expect(view.highlights).toEqual([]);
  expect(view.more.map((s) => [s.section, s.stories.map((x) => x.key)])).toEqual([['long-reads', [lr2.key, lr.key]], ['other', [other.key]]]);
});

test('videos and podcasts can be highlights (the watch section)', () => {
  const pod = story({ category: 'podcast', score: 9 });
  const vid = story({ category: 'video', score: 8 });
  const view = rankView([pod, vid], settings());
  expect(view.highlights.map((s) => [s.section, s.stories.map((x) => x.key)])).toEqual([['watch', [pod.key, vid.key]]]);
  expect(view.more).toEqual([]);
});

test('ties break by higher score, then by key', () => {
  const a = story({ key: 'b', score: 6, topic: 'ai' }); // rank 8 with topic boost
  const b = story({ key: 'a', score: 8, topic: 'other' }); // rank 8
  const c = story({ key: 'c', score: 8, topic: 'other' }); // rank 8
  const view = rankView([a, c, b], settings({ topics: ['ai'] }));
  expect(view.highlights[0]!.stories.map((s) => s.key)).toEqual(['a', 'c', 'b']);
  expect(view.highlights[0]!.stories[2]!.rank).toBe(8);
});

test('empty settings (no topics or keywords) still produce a view; no packs gives nothing', () => {
  const s = story({ score: 7 });
  expect(keysOf(rankView([s], settings()))).toEqual([s.key]);
  expect(rankView([s], settings({ packs: [] }))).toEqual({ highlights: [], more: [] });
});

test('the front page holds at most FRONT_PAGE_MAX stories, keeping the highest ranked', () => {
  const many = Array.from({ length: FRONT_PAGE_MAX + 10 }, (_, i) => story({ score: 5 + (i % 5), category: i % 2 ? 'tool' : 'long-read' }));
  const shown = keysOf(rankView(many, settings()));
  expect(shown).toHaveLength(FRONT_PAGE_MAX);
  const lowestShown = Math.min(...many.filter((x) => shown.includes(x.key)).map((x) => x.score));
  const highestHidden = Math.max(...many.filter((x) => !shown.includes(x.key)).map((x) => x.score));
  expect(lowestShown).toBeGreaterThanOrEqual(highestHidden);
});

test('rankAll ignores the threshold and the cap, keeps the pack and source filters, sorted by rank', () => {
  const low = story({ score: 1 });
  const high = story({ score: 9 });
  const offPack = story({ score: 9, pack: 'security' });
  const disabled = story({ score: 9, sourceKeys: ['bad'] });
  const all = rankAll([low, high, offPack, disabled], settings({ relevanceThreshold: 8, disabledSources: ['bad'] }));
  expect(all.map((x) => x.key)).toEqual([high.key, low.key]);
  expect(all[1]!.rank).toBe(1);
});

const repeatOf = (date: string, update = false) => ({ key: 'old', date, update });

test('front page: the top 3 are the highest-ranked highlights across sections, not the first sections', () => {
  const m = story({ category: 'model', score: 7 });
  const t = story({ category: 'tool', score: 8 });
  const h = story({ category: 'headline', score: 6 });
  const v = story({ category: 'video', score: 9 });
  const lr = story({ category: 'long-read', score: 9 });
  const { top, rest } = frontPage([m, t, h, v, lr], settings(), new Set());
  expect(top.map((x) => x.key)).toEqual([v.key, t.key, m.key]);
  expect(rest.map((x) => x.key)).toEqual([h.key, lr.key]);
});

test('front page: a repeat of a day the viewer read is hidden; a viewer who missed that day sees it', () => {
  const rep = story({ category: 'model', score: 9, repeat: repeatOf('2026-12-02') });
  const fresh = story({ category: 'tool', score: 7 });
  const read = frontPage([rep, fresh], settings(), new Set(['2026-12-02']));
  expect([...read.top, ...read.rest].map((x) => x.key)).toEqual([fresh.key]);
  const missed = frontPage([rep, fresh], settings(), new Set(['2026-12-01']));
  expect(missed.top.map((x) => x.key)).toEqual([rep.key, fresh.key]);
});

test('front page: an update to a story the viewer read stays on the page but out of the top 3', () => {
  const upd = story({ category: 'model', score: 10, repeat: repeatOf('2026-12-02', true) });
  const a = story({ category: 'tool', score: 8 });
  const b = story({ category: 'headline', score: 7 });
  const c = story({ category: 'tool', score: 6 });
  const { top, rest } = frontPage([upd, a, b, c], settings(), new Set(['2026-12-02']));
  expect(top.map((x) => x.key)).toEqual([a.key, b.key, c.key]);
  expect(rest.map((x) => x.key)).toEqual([upd.key]);
});

test('front page: stories cached before repeats existed (no repeat field) still render', () => {
  const old = story({ category: 'model', score: 9 }) as Partial<PublishedStory>;
  delete old.repeat;
  const { top } = frontPage([old as PublishedStory], settings(), new Set(['2026-12-02']));
  expect(top.map((x) => x.key)).toEqual([old.key]);
});
