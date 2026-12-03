import { expect, test } from 'vitest';
import { FakeLlm } from '../src/llm/fake.js';
import { LlmError } from '../src/llm/types.js';
import { markRepeats } from '../src/scrub/repeats.js';
import type { RecentStory } from '../src/scrub/store.js';
import type { PublishedScrub, PublishedStory } from '../src/shared/published.js';

const story = (key: string, title: string, url: string): PublishedStory => ({
  key, date: '2026-12-03', title, links: [{ url, sourceKey: 's', sourceTitle: 'S', discussionUrl: null, mediaUrl: null }], sourceKeys: ['s'],
  pack: 'ai-news', category: 'model', topic: 'ai', score: 8, summary: `${title} summary`, stats: null, pros: null, cons: null, readMinutes: 0,
  publishedAt: 0, repeat: null,
});
const scrub = (stories: PublishedStory[], relatedStoryKey: string | null = null): PublishedScrub => ({
  date: '2026-12-03', windowStart: 0, windowEnd: 1, stories,
  learn: [{ position: 0, type: 'concept', conceptKey: 'c', title: 'C', bodyMd: 'b', quiz: null, relatedStoryKey, sourceRef: 'r' }],
});
const recent: RecentStory[] = [
  { key: 'aaaaaaaaaaaaaaaa', date: '2026-12-01', title: 'Amazon releases Ergo, its first open-weights model', urls: ['https://a.example/ergo'] },
  { key: 'bbbbbbbbbbbbbbbb', date: '2026-12-02', title: 'Google announces Gemini 4 Live', urls: ['https://g.example/live'] },
];
const none = () => ({ repeats: [] });

test('a story sharing a link (after canonicalizing) with a recent one is a repeat, without asking the model', async () => {
  const llm = new FakeLlm({ repeats: none });
  const out = await markRepeats(scrub([story('1111111111111111', 'Ergo at re:Invent', 'https://a.example/ergo?utm_source=x')]), recent, llm);
  expect(out.stories[0]!.repeat).toEqual({ key: 'aaaaaaaaaaaaaaaa', date: '2026-12-01', update: false });
  expect(llm.calls.every((c) => !c.prompt.includes('Ergo at re:Invent'))).toBe(true);
});

test('the model links same-event coverage to the earlier story and says whether it is an update', async () => {
  const live = story('2222222222222222', 'Google ships Gemini 4 Live to all users', 'https://other.example/live');
  const fresh = story('3333333333333333', 'Django4Shell vulnerability', 'https://d.example/x');
  const llm = new FakeLlm({ repeats: () => ({ repeats: [{ key: live.key, repeatOf: 'bbbbbbbbbbbbbbbb', update: true }] }) });
  const out = await markRepeats(scrub([live, fresh]), recent, llm);
  expect(out.stories.map((s) => s.repeat)).toEqual([{ key: 'bbbbbbbbbbbbbbbb', date: '2026-12-02', update: true }, null]);
  expect(llm.calls).toHaveLength(1);
  expect(llm.calls[0]!.tier).toBe('fast');
  expect(llm.calls[0]!.prompt).toContain('Google announces Gemini 4 Live');
  expect(llm.calls[0]!.prompt).toContain('Django4Shell vulnerability');
});

test('model answers that name unknown stories are ignored', async () => {
  const s = story('2222222222222222', 'Something', 'https://x.example/1');
  const llm = new FakeLlm({ repeats: () => ({ repeats: [{ key: 'nope', repeatOf: 'bbbbbbbbbbbbbbbb', update: false }, { key: s.key, repeatOf: 'nope', update: false }] }) });
  const out = await markRepeats(scrub([s]), recent, llm);
  expect(out.stories[0]!.repeat).toBeNull();
});

test('a model failure keeps the link matches and marks nothing else', async () => {
  const linked = story('1111111111111111', 'Ergo again', 'https://a.example/ergo');
  const other = story('2222222222222222', 'Gemini 4 Live rolls out', 'https://other.example/live');
  const llm = new FakeLlm({ repeats: () => new LlmError('boom', 'llm', false) });
  const out = await markRepeats(scrub([linked, other]), recent, llm);
  expect(out.stories.map((s) => s.repeat?.key ?? null)).toEqual(['aaaaaaaaaaaaaaaa', null]);
});

test('a story whose key was already published gets a new key, and learn items follow it', async () => {
  const same = story('aaaaaaaaaaaaaaaa', 'Ergo', 'https://a.example/ergo');
  const out = await markRepeats(scrub([same], same.key), recent, new FakeLlm({ repeats: none }));
  const key = out.stories[0]!.key;
  expect(key).not.toBe('aaaaaaaaaaaaaaaa');
  expect(key).toMatch(/^[0-9a-f]{16}$/);
  expect(out.learn[0]!.relatedStoryKey).toBe(key);
  expect(out.stories[0]!.repeat).toEqual({ key: 'aaaaaaaaaaaaaaaa', date: '2026-12-01', update: false });
});

test('with nothing published recently, or no model, nothing goes to the model', async () => {
  const s = story('2222222222222222', 'Gemini 4 Live', 'https://other.example/live');
  const llm = new FakeLlm({ repeats: none });
  expect((await markRepeats(scrub([s]), [], llm)).stories[0]!.repeat).toBeNull();
  expect(llm.calls).toHaveLength(0);
  expect((await markRepeats(scrub([s]), recent, null)).stories[0]!.repeat).toBeNull();
});
