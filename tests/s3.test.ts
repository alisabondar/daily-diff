import { eq } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { digests, stories, storyItems } from '../src/db/schema.js';
import { FakeLlm } from '../src/llm/fake.js';
import { runS3 } from '../src/pipeline/s3-group.js';
import { ctx, seedDigest, seedItem, seedSource, testDb } from './helpers.js';

function storiesWithItems(db: ReturnType<typeof testDb>) {
  return db.select().from(stories).all().map((s) => ({
    title: s.title,
    itemIds: db.select().from(storyItems).where(eq(storyItems.storyId, s.id)).all().map((r) => r.itemId).sort((a, b) => a - b),
  }));
}

/** The id the prompt shows for the item with this title. */
function idIn(prompt: string, title: string): number {
  const line = prompt.split('\n').find((l) => l.split(' | ')[2] === title);
  if (!line) throw new Error(`no prompt line for ${title}`);
  return Number(line.split(' | ')[0]);
}

test('post-validation: unknown ids dropped, duplicates keep first, one-item stories take the item title, missing ids become single stories, empty stories dropped', async () => {
  const db = testDb();
  const d = seedDigest(db);
  const src = seedSource(db, { title: 'Blog' });
  const [a, b, c, missing] = [1, 2, 3, 4].map(() => seedItem(db, src.id));
  const fake = new FakeLlm({
    group: (p) => ({
      stories: [
        { title: 'AB release', itemIds: [idIn(p, a!.title), idIn(p, b!.title), 999] },
        { title: 'B again plus C', itemIds: [idIn(p, b!.title), idIn(p, c!.title)] },
        { title: 'Only unknown', itemIds: [888] },
      ],
    }),
  });
  await runS3(ctx(db, fake));
  expect(storiesWithItems(db)).toEqual([
    { title: 'AB release', itemIds: [a!.id, b!.id] },
    { title: c!.title, itemIds: [c!.id] },
    { title: missing!.title, itemIds: [missing!.id] },
  ]);
  const after = db.select().from(digests).where(eq(digests.id, d.id)).get()!;
  expect(after).toMatchObject({ stage: 3, inputTokens: 10, outputTokens: 5 });
  expect(fake.calls[0]!.tier).toBe('fast');
  expect(fake.calls[0]!.prompt).toContain(`${idIn(fake.calls[0]!.prompt, a!.title)} | Blog | ${a!.title} | ${a!.excerpt}`);
});

test('1,200 items produce 3 calls', async () => {
  const db = testDb();
  seedDigest(db);
  const src = seedSource(db);
  for (let i = 0; i < 1200; i++) seedItem(db, src.id);
  const fake = new FakeLlm({ group: () => ({ stories: [] }) });
  await runS3(ctx(db, fake));
  expect(fake.calls).toHaveLength(3);
  expect(db.select().from(stories).all()).toHaveLength(1200);
});

test('re-running S3 replaces the previous stories', async () => {
  const db = testDb();
  seedDigest(db);
  const src = seedSource(db);
  seedItem(db, src.id);
  const fake = new FakeLlm({ group: () => ({ stories: [] }) });
  await runS3(ctx(db, fake));
  await runS3(ctx(db, fake));
  expect(db.select().from(stories).all()).toHaveLength(1);
});

test('only items in the digest window are grouped', async () => {
  const db = testDb();
  seedDigest(db, { windowStart: 5000, windowEnd: 9000 });
  const src = seedSource(db);
  seedItem(db, src.id, { fetchedAt: 100 });
  const inside = seedItem(db, src.id, { fetchedAt: 6000 });
  const fake = new FakeLlm({ group: () => ({ stories: [] }) });
  await runS3(ctx(db, fake));
  expect(storiesWithItems(db)).toEqual([{ title: inside.title, itemIds: [inside.id] }]);
});

test('a story left with one item takes that item\'s own title, so a headline written for another item cannot attach to it', async () => {
  const db = testDb();
  seedDigest(db);
  const hf = seedSource(db, { title: 'Hugging Face Blog' });
  const medium = seedSource(db, { title: 'Medium' });
  const qwen = seedItem(db, hf.id, { title: 'Welcome Qwen 4: Cutting-edge intelligence on-device' });
  const qwenPost = seedItem(db, medium.id, { title: 'Qwen 4 is out' });
  const molmo = seedItem(db, hf.id, { title: 'Molmo 3: Bringing 3D understanding to an open VLM' });
  // The model repeats the Qwen story and writes the next id along (Molmo's) for it.
  const fake = new FakeLlm({
    group: (p) => ({
      stories: [
        { title: 'Qwen 4 released for on-device use', itemIds: [idIn(p, qwen.title), idIn(p, qwenPost.title)] },
        { title: 'Qwen 4 Hugging Face release', itemIds: [idIn(p, molmo.title)] },
      ],
    }),
  });
  await runS3(ctx(db, fake));
  expect(storiesWithItems(db)).toEqual([
    { title: 'Qwen 4 released for on-device use', itemIds: [qwen.id, qwenPost.id] },
    { title: molmo.title, itemIds: [molmo.id] },
  ]);
});

test('ids shown to the model are not consecutive, so an id one off from a real one names no item', async () => {
  const db = testDb();
  seedDigest(db);
  const hf = seedSource(db, { title: 'Hugging Face Blog' });
  const qwen = seedItem(db, hf.id, { title: 'Welcome Qwen 4' });
  const molmo = seedItem(db, hf.id, { title: 'Molmo 3' });
  const ash = seedItem(db, hf.id, { title: 'Ash robot model' });
  // The model counts on from Qwen's id instead of copying Molmo's, and does the same for the next story.
  const fake = new FakeLlm({
    group: (prompt) => ({
      stories: [
        { title: 'Qwen 4 released', itemIds: [idIn(prompt, qwen.title)] },
        { title: 'Qwen 4 on Hugging Face', itemIds: [idIn(prompt, qwen.title) + 1] },
        { title: 'Molmo 3 adds 3D grounding', itemIds: [idIn(prompt, molmo.title) + 1] },
      ],
    }),
  });
  await runS3(ctx(db, fake));
  const ids = fake.calls[0]!.prompt.split('\n').slice(1).map((l) => Number(l.split(' | ')[0]));
  expect(ids.every((id, i) => i === 0 || Math.abs(id - ids[i - 1]!) > 1)).toBe(true);
  expect(storiesWithItems(db)).toEqual([
    { title: qwen.title, itemIds: [qwen.id] },
    { title: molmo.title, itemIds: [molmo.id] },
    { title: ash.title, itemIds: [ash.id] },
  ]);
});
