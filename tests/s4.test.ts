import { expect, test } from 'vitest';
import { Config } from '../src/config.js';
import { digests, stories, storyItems } from '../src/db/schema.js';
import { FakeLlm } from '../src/llm/fake.js';
import { runS4 } from '../src/pipeline/s4-score.js';
import { scoreSystem } from '../src/prompts/score.js';
import { ctx, seedDigest, seedItem, seedSource, testDb } from './helpers.js';

function setup() {
  const db = testDb();
  const d = seedDigest(db, { stage: 3 });
  const story = (title: string, type: 'news' | 'blog' | 'podcast' | 'video' | 'community') => {
    const src = seedSource(db, { type });
    const item = seedItem(db, src.id, { excerpt: `${title} excerpt` });
    const s = db.insert(stories).values({ digestId: d.id, title }).returning().get();
    db.insert(storyItems).values({ storyId: s.id, itemId: item.id }).run();
    return s;
  };
  return { db, story };
}

const byId = (db: ReturnType<typeof testDb>) => new Map(db.select().from(stories).all().map((s) => [s.id, s]));

test('missing stories get score 0 and a category from the source type', async () => {
  const { db, story } = setup();
  const a = story('A', 'news');
  const pod = story('Pod', 'podcast');
  const blog = story('Blog', 'blog');
  const fake = new FakeLlm({ score: () => ({ scores: [{ storyId: a.id, score: 7, category: 'tool' }] }) });
  await runS4(ctx(db, fake));
  const rows = byId(db);
  expect(rows.get(a.id)).toMatchObject({ score: 7, category: 'tool' });
  expect(rows.get(pod.id)).toMatchObject({ score: 0, category: 'podcast' });
  expect(rows.get(blog.id)).toMatchObject({ score: 0, category: 'long-read' });
  expect(db.select().from(digests).get()).toMatchObject({ stage: 4, inputTokens: 10, outputTokens: 5 });
});

test('scores are clamped to 0–10 integers and unknown ids ignored', async () => {
  const { db, story } = setup();
  const hi = story('Hi', 'news');
  const lo = story('Lo', 'news');
  const fake = new FakeLlm({
    score: () => ({ scores: [
      { storyId: hi.id, score: 14, category: 'headline' },
      { storyId: lo.id, score: -3.2, category: 'headline' },
      { storyId: 9999, score: 5, category: 'model' },
    ] }),
  });
  await runS4(ctx(db, fake));
  expect(byId(db).get(hi.id)!.score).toBe(10);
  expect(byId(db).get(lo.id)!.score).toBe(0);
});

test('the profile appears in the system prompt; prompt lists id, title, types and excerpt', async () => {
  const { db, story } = setup();
  const a = story('Agents SDK', 'blog');
  const fake = new FakeLlm({ score: () => ({ scores: [] }) });
  await runS4(ctx(db, fake, { config: Config.parse({ profile: 'I build Rust databases' }) }));
  expect(fake.calls[0]!.system).toContain('I build Rust databases');
  expect(fake.calls[0]!.tier).toBe('fast');
  expect(fake.calls[0]!.prompt).toContain(`${a.id} | Agents SDK | blog | Agents SDK excerpt`);
});

test('an empty profile asks for general importance to an AI-curious engineer', async () => {
  const { db, story } = setup();
  story('A', 'news');
  const fake = new FakeLlm({ score: () => ({ scores: [] }) });
  await runS4(ctx(db, fake));
  expect(fake.calls[0]!.system).toMatch(/software engineer interested in AI/);
});

test('stories are scored in batches of 50', async () => {
  const { db, story } = setup();
  for (let i = 0; i < 120; i++) story(`S${i}`, 'news');
  const fake = new FakeLlm({ score: () => ({ scores: [] }) });
  await runS4(ctx(db, fake));
  expect(fake.calls).toHaveLength(3);
});

test('topics are stored; an omitted topic or a missing story becomes other', async () => {
  const { db, story } = setup();
  const a = story('A', 'news');
  const b = story('B', 'news');
  const missing = story('C', 'blog');
  const fake = new FakeLlm({ score: () => ({ scores: [{ storyId: a.id, score: 7, category: 'tool', topic: 'security' }, { storyId: b.id, score: 5, category: 'headline' }] }) });
  await runS4(ctx(db, fake));
  const rows = byId(db);
  expect(rows.get(a.id)!.topic).toBe('security');
  expect(rows.get(b.id)!.topic).toBe('other');
  expect(rows.get(missing.id)!.topic).toBe('other');
});

test('the score prompt lists every topic', () => {
  for (const t of ['ai', 'dev-tools', 'security', 'infra', 'industry', 'research', 'other']) expect(scoreSystem('')).toContain(t);
});

test('categories follow the items: media stories stay media, news with a clip attached is not media, Product Hunt launches are tools', async () => {
  const db = testDb();
  const d = seedDigest(db, { stage: 3 });
  type T = 'news' | 'blog' | 'podcast' | 'video' | 'community';
  const story = (title: string, items: { type: T; url?: string; mediaUrl?: string }[]) => {
    const s = db.insert(stories).values({ digestId: d.id, title }).returning().get();
    for (const it of items) {
      const item = seedItem(db, seedSource(db, { type: it.type }).id, { ...(it.url ? { url: it.url } : {}), ...(it.mediaUrl ? { mediaUrl: it.mediaUrl } : {}) });
      db.insert(storyItems).values({ storyId: s.id, itemId: item.id }).run();
    }
    return s;
  };
  // Cases from 2026-12-01 to 12-04.
  const senate = story('Jensen Huang at the Senate', [{ type: 'news' }, { type: 'news' }, { type: 'podcast' }]);
  const lattice = story('Anthropic lattice research', [{ type: 'blog' }, { type: 'news' }, { type: 'video' }]);
  // No audio file or video link: the model's call stands ("Lenny's Podcast on…" posts look like any article).
  const medium = story('Podcast on functional programming and AI agents', [{ type: 'blog' }]);
  const clip = story('Two Minute Papers on DeepMind', [{ type: 'video' }, { type: 'community' }]);
  const episode = story('Hard Fork episode', [{ type: 'podcast' }]);
  const launch = story('Muse Charm', [{ type: 'news', url: 'https://www.producthunt.com/products/muse-charm' }]);
  const release = story('Gemma 4 video', [{ type: 'video' }]);
  // Blog-type sources that publish episodes: the enclosure is audio, so these are podcasts. An image enclosure isn't.
  const episode2 = story('Why LLMs may learn the scientific method', [{ type: 'blog', mediaUrl: 'https://api.substack.com/feed/podcast/1/ep.mp3' }]);
  const newsletter = story('The Pulse', [{ type: 'blog', mediaUrl: 'https://substackcdn.com/image/fetch/cover.png' }]);
  const short = story('OpenAI dot Short', [{ type: 'news', url: 'https://www.youtube.com/shorts/abc' }]);
  const said = new Map([[senate.id, 'podcast'], [lattice.id, 'video'], [medium.id, 'podcast'], [clip.id, 'headline'], [episode.id, 'headline'], [launch.id, 'headline'], [release.id, 'model'],
    [episode2.id, 'long-read'], [newsletter.id, 'podcast'], [short.id, 'headline']]);
  const fake = new FakeLlm({ score: () => ({ scores: [...said].map(([storyId, category]) => ({ storyId, score: 5, category })) }) });
  await runS4(ctx(db, fake));
  const rows = byId(db);
  expect([senate, lattice, medium, clip, episode, launch, release, episode2, newsletter, short].map((s) => rows.get(s.id)!.category))
    .toEqual(['headline', 'long-read', 'podcast', 'video', 'podcast', 'tool', 'model', 'podcast', 'podcast', 'video']);
});
